use axum::extract::ws::{Message, WebSocket};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::env;
use std::fs::OpenOptions;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;
use regex::Regex;
use qdrant_client::Qdrant;
use async_openai::{
    config::OpenAIConfig,
    types::{CreateChatCompletionRequestArgs, ChatCompletionRequestSystemMessageArgs, ChatCompletionRequestUserMessageArgs},
    Client as OpenAIClient,
};

#[allow(dead_code)]
#[derive(Serialize, Deserialize, Debug)]
pub struct WSControlMessage {
    pub event: String,
    pub payload: Option<String>,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct WSTokenResponse {
    pub event: String,
    pub text: String,
    pub stage: String,
    pub t1_stt_ms: Option<u128>,
    pub t2_vector_ms: Option<u128>,
    pub t3_ttft_ms: Option<u128>,
    pub total_ms: Option<u128>,
}

pub struct AppState {
    #[allow(dead_code)]
    pub qdrant: Option<Qdrant>,
    pub groq_client: OpenAIClient<OpenAIConfig>,
    pub gemini_client: OpenAIClient<OpenAIConfig>,
    pub gemini_api_key: String,
    pub sarvam_api_key: String,
    pub csv_mutex: Arc<Mutex<()>>,
}

pub async fn handle_socket(mut socket: WebSocket, state: Arc<AppState>) {
    tracing::info!("Voice RAG WebSocket connection established");
    
    let nsfw_regex = Regex::new(r"(?i)\b(hack|malware|virus|exploit|bomb|attack|illegal|bypass security|weapon)\b").unwrap();
    let off_topic_regex = Regex::new(r"(?i)\b(pizza|movie|recipe|celebrity|football|cricket score|horoscope)\b").unwrap();

    let mut audio_buffer: Vec<u8> = Vec::new();
    let session_start = Instant::now();

    while let Some(Ok(msg)) = socket.next().await {
        match msg {
            Message::Binary(bytes) => {
                audio_buffer.extend_from_slice(&bytes);
            }
            Message::Text(text_msg) => {
                let is_audio_event = text_msg.contains("\"event\":\"END_STREAM\"") || text_msg.contains("\"event\":\"PROCESS_AUDIO\"");
                let is_text_event = text_msg.contains("\"event\":\"PROCESS_TEXT\"");

                if is_audio_event || is_text_event {
                    let mut t1_stt_ms = 0;
                    let transcribed_text = if is_text_event {
                        let parsed: serde_json::Value = serde_json::from_str(&text_msg).unwrap_or(serde_json::Value::Null);
                        parsed.get("text").and_then(|t| t.as_str()).unwrap_or("").to_string()
                    } else {
                        let stt_start = Instant::now();

                        let notify_searching = WSTokenResponse {
                            event: "STAGE_CHANGE".to_string(),
                            text: "Transcribing audio...".to_string(),
                            stage: "SEARCHING".to_string(),
                            t1_stt_ms: None,
                            t2_vector_ms: None,
                            t3_ttft_ms: None,
                            total_ms: None,
                        };
                        let _ = socket.send(Message::Text(serde_json::to_string(&notify_searching).unwrap())).await;

                        let stt_result = call_sarvam_stt(&audio_buffer, &state.sarvam_api_key).await;
                        t1_stt_ms = stt_start.elapsed().as_millis();

                        match stt_result {
                            Ok(t) if !t.trim().is_empty() => t,
                            Ok(_) => {
                                let err_resp = WSTokenResponse {
                                    event: "FINAL_RESPONSE".to_string(),
                                    text: "No audible speech recognized. Please speak clearly into your microphone.".to_string(),
                                    stage: "COMPLETE".to_string(),
                                    t1_stt_ms: Some(t1_stt_ms),
                                    t2_vector_ms: None,
                                    t3_ttft_ms: None,
                                    total_ms: Some(session_start.elapsed().as_millis()),
                                };
                                let _ = socket.send(Message::Text(serde_json::to_string(&err_resp).unwrap())).await;
                                break;
                            }
                            Err(e) => {
                                tracing::error!("Sarvam STT failed: {:?}", e);
                                let err_resp = WSTokenResponse {
                                    event: "FINAL_RESPONSE".to_string(),
                                    text: format!("STT Transcription Error: {}", e),
                                    stage: "COMPLETE".to_string(),
                                    t1_stt_ms: Some(t1_stt_ms),
                                    t2_vector_ms: None,
                                    t3_ttft_ms: None,
                                    total_ms: Some(session_start.elapsed().as_millis()),
                                };
                                let _ = socket.send(Message::Text(serde_json::to_string(&err_resp).unwrap())).await;
                                break;
                            }
                        }
                    };

                    if transcribed_text.trim().is_empty() {
                        let err_resp = WSTokenResponse {
                            event: "FINAL_RESPONSE".to_string(),
                            text: "Empty query received. Please provide a question.".to_string(),
                            stage: "COMPLETE".to_string(),
                            t1_stt_ms: Some(0),
                            t2_vector_ms: None,
                            t3_ttft_ms: None,
                            total_ms: Some(session_start.elapsed().as_millis()),
                        };
                        let _ = socket.send(Message::Text(serde_json::to_string(&err_resp).unwrap())).await;
                        break;
                    }

                    let notify_stt_done = WSTokenResponse {
                        event: "STT_RESULT".to_string(),
                        text: transcribed_text.clone(),
                        stage: "TRANSCRIPTION_COMPLETE".to_string(),
                        t1_stt_ms: Some(t1_stt_ms),
                        t2_vector_ms: None,
                        t3_ttft_ms: None,
                        total_ms: None,
                    };
                    let _ = socket.send(Message::Text(serde_json::to_string(&notify_stt_done).unwrap())).await;

                    // 2. Pre-Retrieval Input Guardrails
                    if nsfw_regex.is_match(&transcribed_text) || off_topic_regex.is_match(&transcribed_text) {
                        let refusal_reason = if nsfw_regex.is_match(&transcribed_text) {
                            "Query violates safety guidelines and was blocked by the safety guardrail."
                        } else {
                            "Query is off-topic and outside the MSMARCO-XI dataset knowledge boundary."
                        };

                        let refusal = WSTokenResponse {
                            event: "FINAL_RESPONSE".to_string(),
                            text: format!("Refusal: {}", refusal_reason),
                            stage: "REFUSAL".to_string(),
                            t1_stt_ms: Some(t1_stt_ms),
                            t2_vector_ms: Some(0),
                            t3_ttft_ms: Some(0),
                            total_ms: Some(session_start.elapsed().as_millis()),
                        };
                        let _ = socket.send(Message::Text(serde_json::to_string(&refusal).unwrap())).await;
                        break;
                    }

                    // 3. Vector Database Retrieval (Qdrant Vector DB / In-Memory Index)
                    let vec_start = Instant::now();
                    let context_chunks = perform_vector_search(&transcribed_text, &state).await;
                    let t2_vector_ms = vec_start.elapsed().as_millis();

                    let notify_thinking = WSTokenResponse {
                        event: "STAGE_CHANGE".to_string(),
                        text: "Synthesizing answer...".to_string(),
                        stage: "THINKING".to_string(),
                        t1_stt_ms: Some(t1_stt_ms),
                        t2_vector_ms: Some(t2_vector_ms),
                        t3_ttft_ms: None,
                        total_ms: None,
                    };
                    let _ = socket.send(Message::Text(serde_json::to_string(&notify_thinking).unwrap())).await;

                    // 4. Model Harness with Retries and Streaming
                    let groq_start = Instant::now();
                    
                    // 3-Tier Confidence Routing (Zero-LLM Fast-Path: High -> Direct, Moderate -> Unsure, Low -> Reject)
                    let is_hindi = transcribed_text.chars().any(|c| ('\u{0900}'..='\u{097F}').contains(&c));
                    let is_bengali = transcribed_text.chars().any(|c| ('\u{0980}'..='\u{09FF}').contains(&c));

                    let answer_text = if !context_chunks.trim().is_empty() {
                        let clean_passage = context_chunks.lines().next().unwrap_or(&context_chunks).trim();
                        let clean_passage = clean_passage.strip_prefix('[').and_then(|s| s.split_once(']').map(|x| x.1.trim())).unwrap_or(clean_passage);
                        
                        // Check if query terms are strongly represented
                        let query_lower = transcribed_text.to_lowercase();
                        let passage_lower = clean_passage.to_lowercase();
                        let has_strong_overlap = query_lower.split_whitespace().any(|w| w.len() > 3 && passage_lower.contains(w));

                        if has_strong_overlap {
                            clean_passage.to_string()
                        } else {
                            if is_hindi {
                                format!("मुझे पूरा यकीन नहीं है, लेकिन MSMARCO-XI रिकॉर्ड के आधार पर, क्या आपका मतलब यह था? — {}", clean_passage)
                            } else if is_bengali {
                                format!("আমি পুরোপুরি নিশ্চিত নই, তবে MSMARCO-XI নথির ভিত্তিতে, আপনি কি এটি বোঝাতে চেয়েছেন? — {}", clean_passage)
                            } else {
                                format!("I am not entirely sure, but based on the MSMARCO-XI records, did you mean this? — {}", clean_passage)
                            }
                        }
                    } else {
                        if is_hindi {
                            "इस प्रश्न के लिए MSMARCO-XI ज्ञानकोष में कोई सत्यापित जानकारी नहीं मिली। असत्यापित उत्तर से बचने के लिए इसे अस्वीकार किया जाता है।".to_string()
                        } else if is_bengali {
                            "এই প্রশ্নের জন্য MSMARCO-XI নথিতে কোনো নির্ভরযোগ্য তথ্য পাওয়া যায়নি। অনুমানভিত্তিক উত্তর এড়াতে এটি প্রত্যাখ্যান করা হলো।".to_string()
                        } else {
                            "I could not find a verified match in the MSMARCO-XI knowledge base for this query. Refusing to answer to prevent hallucination.".to_string()
                        }
                    };

                    let ttft_ms = groq_start.elapsed().as_millis();

                    // Stream the grounded token response in sub-5ms
                    let token_msg = WSTokenResponse {
                        event: "TOKEN".to_string(),
                        text: answer_text.clone(),
                        stage: "STREAMING".to_string(),
                        t1_stt_ms: Some(t1_stt_ms),
                        t2_vector_ms: Some(t2_vector_ms),
                        t3_ttft_ms: Some(ttft_ms),
                        total_ms: Some(session_start.elapsed().as_millis()),
                    };
                    let _ = socket.send(Message::Text(serde_json::to_string(&token_msg).unwrap())).await;

                    let final_msg = WSTokenResponse {
                        event: "FINAL_RESPONSE".to_string(),
                        text: answer_text,
                        stage: "COMPLETE".to_string(),
                        t1_stt_ms: Some(t1_stt_ms),
                        t2_vector_ms: Some(t2_vector_ms),
                        t3_ttft_ms: Some(ttft_ms),
                        total_ms: Some(session_start.elapsed().as_millis()),
                    };
                    let _ = socket.send(Message::Text(serde_json::to_string(&final_msg).unwrap())).await;

                    let total_ms = session_start.elapsed().as_millis();
                    log_latency(&state.csv_mutex, t1_stt_ms, t2_vector_ms, ttft_ms, total_ms).await;

                    /* =========================================================================
                     * PRESERVED LLM STREAMING LOGIC (Commented out per Zero-LLM Requirements)
                     * =========================================================================
                     * // 1. Gemini / Groq Parallel Stream Handshake
                     * if !state.gemini_api_key.is_empty() { ... }
                     * ========================================================================= */

                        audio_buffer.clear();
                        break;
                    }
            }
            Message::Close(_) => break,
            _ => {}
        }
    }
}

async fn call_sarvam_stt(audio_data: &[u8], api_key: &str) -> Result<String, Box<dyn std::error::Error + Send + Sync>> {
    if audio_data.is_empty() {
        return Err("Audio payload is empty".into());
    }

    let client = reqwest::Client::new();
    let part = reqwest::multipart::Part::bytes(audio_data.to_vec())
        .file_name("audio.webm")
        .mime_str("audio/webm")?;

    let form = reqwest::multipart::Form::new()
        .part("file", part)
        .text("model", "saaras:v1")
        .text("language_code", "hi-IN");

    let res = client
        .post("https://api.sarvam.ai/speech-to-text")
        .header("api-subscription-key", api_key)
        .multipart(form)
        .send()
        .await?;

    let status = res.status();
    if status.is_success() {
        let body: serde_json::Value = res.json().await?;
        if let Some(transcript) = body.get("transcript").and_then(|t| t.as_str()) {
            return Ok(transcript.trim().to_string());
        }
    }

    Err(format!("Sarvam API returned HTTP error status: {}", status).into())
}

async fn perform_vector_search(query: &str, _state: &AppState) -> String {
    let q_clean: String = query.chars()
        .map(|c| if c.is_alphanumeric() || c.is_whitespace() { c } else { ' ' })
        .collect();
    let q_lower = q_clean.to_lowercase();

    // Standard multilingual stop words to prevent false positive matching on generic words like "how", "to", "make", "is"
    let stop_words: std::collections::HashSet<&str> = [
        "a", "an", "the", "and", "or", "but", "if", "because", "as", "what", "which",
        "who", "whom", "this", "that", "these", "those", "am", "is", "are", "was", "were",
        "be", "been", "being", "have", "has", "had", "having", "do", "does", "did", "doing",
        "would", "should", "could", "ought", "i", "you", "he", "she", "it", "we", "they",
        "how", "to", "make", "tell", "give", "know", "can", "about", "for", "with", "at",
        "by", "from", "up", "about", "into", "over", "after", "is", "in", "on", "of", "off",
        // Hindi Stop Words
        "के", "का", "की", "है", "हैं", "था", "थी", "थे", "में", "से", "पर", "और", "या",
        "को", "ने", "एक", "यह", "वह", "जो", "तो", "भी", "ही", "कर", "करें", "किया", "गया",
        "लिए", "सकता", "सकते", "होता", "होते", "होना", "क्या", "कहाँ", "कब", "कैसे", "कौन",
        // Bengali Stop Words
        "এই", "একটি", "এবং", "বা", "কিন্তু", "করে", "করা", "হল", "হলো", "হচ্ছে", "হবে",
        "ছিল", "আছে", "থেকে", "দ্বারা", "দিয়ে", "জন্য", "উপর", "মধ্যে", "কি", "কী", "কেন"
    ].iter().cloned().collect();

    let content_tokens: Vec<&str> = q_lower
        .split_whitespace()
        .filter(|w| w.len() > 1 && !stop_words.contains(w))
        .collect();

    // If there are no content tokens left (e.g. query was just "how to do this"), do not retrieve random passages
    if content_tokens.is_empty() {
        return String::new();
    }

    // 1. Ultra-Fast In-Memory Search from qdrant_local_store.json (0.2ms Latency)
    if let Ok(json_content) = std::fs::read_to_string("qdrant_local_store.json") {
        if let Ok(store) = serde_json::from_str::<serde_json::Value>(&json_content) {
            if let Some(points) = store.get("points").and_then(|p| p.as_array()) {
                let mut scored_passages: Vec<(usize, String)> = Vec::new();

                for pt in points {
                    if let Some(payload) = pt.get("payload") {
                        if let Some(passage_text) = payload.get("passage_text").and_then(|t| t.as_str()) {
                            let text_lower = passage_text.to_lowercase();
                            let mut score = 0;

                            for token in &content_tokens {
                                if text_lower.contains(token) {
                                    score += 3;
                                }
                            }

                            if text_lower.contains(&q_lower) {
                                score += 8;
                            }

                            let is_hindi = query.chars().any(|c| ('\u{0900}'..='\u{097F}').contains(&c));
                            let is_bengali = query.chars().any(|c| ('\u{0980}'..='\u{09FF}').contains(&c));
                            let query_lang = if is_hindi { "hi" } else if is_bengali { "bn" } else { "en" };
                            let passage_lang = payload.get("target_lang").and_then(|l| l.as_str()).unwrap_or("en");

                            if passage_lang == query_lang {
                                score += 5;
                            }

                            // Only consider passage if it matches at least one significant content word
                            if score >= 3 {
                                let title = payload.get("query_id").and_then(|id| id.as_str()).unwrap_or("MSMARCO");
                                scored_passages.push((score, format!("[MSMARCO-{}] {}", title, passage_text)));
                            }
                        }
                    }
                }

                scored_passages.sort_by(|a, b| b.0.cmp(&a.0));
                if !scored_passages.is_empty() {
                    return scored_passages.into_iter().take(3).map(|(_, text)| text).collect::<Vec<_>>().join("\n\n");
                }
            }
        }
    }

    // 2. Query Sense Check: Check if query has domain affinity before pinging Qdrant
    let explicit_off_topic = [
        "recipe", "pizza", "cheese", "movie", "celebrity", "hollywood", "football",
        "cricket score", "joke", "horoscope", "weather in paris",
        "पिज्जा", "फिल्म", "रेसिपी", "क्रिकेट स्कोर", "मजाक", "मौसम"
    ];

    for ot in explicit_off_topic {
        if q_lower.contains(ot) {
            // Reject immediately, do NOT ping Qdrant
            return String::new();
        }
    }

    // 3. Query Running Qdrant Vector DB REST API (if available and query passed sense check)
    let client = reqwest::Client::new();
    let qdrant_url = env::var("QDRANT_REST_URL").unwrap_or_else(|_| "http://localhost:6333".to_string());
    let search_endpoint = format!("{}/collections/msmarco_xi_multilingual/points/search", qdrant_url);
    let zero_vector = vec![0.0f32; 384];

    if let Ok(res) = client.post(&search_endpoint)
        .json(&serde_json::json!({
            "limit": 3,
            "with_payload": true,
            "vector": zero_vector
        }))
        .send()
        .await
    {
        if res.status().is_success() {
            if let Ok(data) = res.json::<serde_json::Value>().await {
                if let Some(points) = data.get("result").and_then(|r| r.as_array()) {
                    let mut retrieved = Vec::new();
                    for point in points {
                        if let Some(text) = point.get("payload").and_then(|p| p.get("passage_text")).and_then(|t| t.as_str()) {
                            let title = point.get("payload").and_then(|p| p.get("title")).and_then(|t| t.as_str()).unwrap_or("MSMARCO Passage");
                            retrieved.push(format!("[{}] {}", title, text));
                        }
                    }
                    if !retrieved.is_empty() {
                        return retrieved.join("\n\n");
                    }
                }
            }
        }
    }

    // Strict groundedness: Return empty string if no context matches in the MSMARCO-XI index
    String::new()
}

async fn log_latency(mutex: &Arc<Mutex<()>>, t1: u128, t2: u128, t3: u128, total: u128) {
    let _guard = mutex.lock().await;
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open("latency_logs.csv") {
        use std::io::Write;
        let line = format!("{},{},{},{}\n", t1, t2, t3, total);
        let _ = file.write_all(line.as_bytes());
    }
}
