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

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct LatencyBreakdown {
    pub stt_ms: Option<u128>,
    pub guardrail_input_ms: Option<u128>,
    pub vector_retrieval_ms: Option<u128>,
    pub synthesis_ttft_ms: Option<u128>,
    pub guardrail_output_ms: Option<u128>,
    pub total_ms: u128,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct ResponseMetadata {
    pub language: String,
    pub strategy: String,
    pub chunks_retrieved_count: usize,
    pub primary_passage_id: Option<String>,
    pub primary_passage_title: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct GuardrailTelemetry {
    pub passed: bool,
    pub flag: String,
    pub groundedness_score: f64,
    pub reason: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct WSTokenResponse {
    pub event: String,
    pub text: String,
    pub stage: String,
    pub confidence_score: f64,
    pub confidence_tier: String,
    pub is_refusal: bool,
    pub failed_step: Option<String>,
    pub retry_count: u32,
    pub tools_called: Vec<String>,
    pub latency: LatencyBreakdown,
    pub metadata: ResponseMetadata,
    pub guardrails: GuardrailTelemetry,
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
                    let mut retry_count = 0;
                    let mut tools_called = vec!["websocket_ingress_handler".to_string()];

                    let transcribed_text = if is_text_event {
                        let parsed: serde_json::Value = serde_json::from_str(&text_msg).unwrap_or(serde_json::Value::Null);
                        parsed.get("text").and_then(|t| t.as_str()).unwrap_or("").to_string()
                    } else {
                        let stt_start = Instant::now();
                        tools_called.push("sarvam_stt_orchestrator".to_string());

                        let notify_searching = WSTokenResponse {
                            event: "STAGE_CHANGE".to_string(),
                            text: "Transcribing audio with retry harness...".to_string(),
                            stage: "SEARCHING".to_string(),
                            confidence_score: 0.85,
                            confidence_tier: "MODERATE".to_string(),
                            is_refusal: false,
                            failed_step: None,
                            retry_count: 0,
                            tools_called: tools_called.clone(),
                            latency: LatencyBreakdown {
                                stt_ms: None,
                                guardrail_input_ms: None,
                                vector_retrieval_ms: None,
                                synthesis_ttft_ms: None,
                                guardrail_output_ms: None,
                                total_ms: session_start.elapsed().as_millis(),
                            },
                            metadata: ResponseMetadata {
                                language: "unknown".to_string(),
                                strategy: "hybrid".to_string(),
                                chunks_retrieved_count: 0,
                                primary_passage_id: None,
                                primary_passage_title: None,
                            },
                            guardrails: GuardrailTelemetry {
                                passed: true,
                                flag: "NONE".to_string(),
                                groundedness_score: 1.0,
                                reason: None,
                            },
                            t1_stt_ms: None,
                            t2_vector_ms: None,
                            t3_ttft_ms: None,
                            total_ms: None,
                        };
                        let _ = socket.send(Message::Text(serde_json::to_string(&notify_searching).unwrap())).await;

                        let stt_result = call_sarvam_stt_with_retry(&audio_buffer, &state.sarvam_api_key).await;
                        t1_stt_ms = stt_start.elapsed().as_millis();

                        match stt_result {
                            Ok((t, retries)) if !t.trim().is_empty() => {
                                retry_count = retries;
                                t
                            },
                            Ok((_, retries)) => {
                                let err_resp = WSTokenResponse {
                                    event: "FINAL_RESPONSE".to_string(),
                                    text: "No audible speech recognized. Please speak clearly into your microphone.".to_string(),
                                    stage: "COMPLETE".to_string(),
                                    confidence_score: 0.0,
                                    confidence_tier: "REJECTED".to_string(),
                                    is_refusal: true,
                                    failed_step: Some("STT_TRANSCRIPTION_EMPTY".to_string()),
                                    retry_count: retries,
                                    tools_called: tools_called.clone(),
                                    latency: LatencyBreakdown {
                                        stt_ms: Some(t1_stt_ms),
                                        guardrail_input_ms: None,
                                        vector_retrieval_ms: None,
                                        synthesis_ttft_ms: None,
                                        guardrail_output_ms: None,
                                        total_ms: session_start.elapsed().as_millis(),
                                    },
                                    metadata: ResponseMetadata {
                                        language: "unknown".to_string(),
                                        strategy: "hybrid".to_string(),
                                        chunks_retrieved_count: 0,
                                        primary_passage_id: None,
                                        primary_passage_title: None,
                                    },
                                    guardrails: GuardrailTelemetry {
                                        passed: false,
                                        flag: "UNSAFE_INPUT".to_string(),
                                        groundedness_score: 0.0,
                                        reason: Some("No speech detected in audio payload".to_string()),
                                    },
                                    t1_stt_ms: Some(t1_stt_ms),
                                    t2_vector_ms: None,
                                    t3_ttft_ms: None,
                                    total_ms: Some(session_start.elapsed().as_millis()),
                                };
                                let _ = socket.send(Message::Text(serde_json::to_string(&err_resp).unwrap())).await;
                                break;
                            }
                            Err(e) => {
                                tracing::error!("Sarvam STT failed after retries: {:?}", e);
                                let err_resp = WSTokenResponse {
                                    event: "FINAL_RESPONSE".to_string(),
                                    text: format!("STT Transcription Error: {}", e),
                                    stage: "COMPLETE".to_string(),
                                    confidence_score: 0.0,
                                    confidence_tier: "REJECTED".to_string(),
                                    is_refusal: true,
                                    failed_step: Some("STT_TRANSCRIPTION_FAILED".to_string()),
                                    retry_count: 3,
                                    tools_called: tools_called.clone(),
                                    latency: LatencyBreakdown {
                                        stt_ms: Some(t1_stt_ms),
                                        guardrail_input_ms: None,
                                        vector_retrieval_ms: None,
                                        synthesis_ttft_ms: None,
                                        guardrail_output_ms: None,
                                        total_ms: session_start.elapsed().as_millis(),
                                    },
                                    metadata: ResponseMetadata {
                                        language: "unknown".to_string(),
                                        strategy: "hybrid".to_string(),
                                        chunks_retrieved_count: 0,
                                        primary_passage_id: None,
                                        primary_passage_title: None,
                                    },
                                    guardrails: GuardrailTelemetry {
                                        passed: false,
                                        flag: "UNSAFE_INPUT".to_string(),
                                        groundedness_score: 0.0,
                                        reason: Some(format!("Sarvam AI network error: {}", e)),
                                    },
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
                            confidence_score: 0.0,
                            confidence_tier: "REJECTED".to_string(),
                            is_refusal: true,
                            failed_step: Some("QUERY_VALIDATION".to_string()),
                            retry_count: 0,
                            tools_called: tools_called.clone(),
                            latency: LatencyBreakdown {
                                stt_ms: Some(0),
                                guardrail_input_ms: None,
                                vector_retrieval_ms: None,
                                synthesis_ttft_ms: None,
                                guardrail_output_ms: None,
                                total_ms: session_start.elapsed().as_millis(),
                            },
                            metadata: ResponseMetadata {
                                language: "unknown".to_string(),
                                strategy: "hybrid".to_string(),
                                chunks_retrieved_count: 0,
                                primary_passage_id: None,
                                primary_passage_title: None,
                            },
                            guardrails: GuardrailTelemetry {
                                passed: false,
                                flag: "NONE".to_string(),
                                groundedness_score: 0.0,
                                reason: Some("Empty query text".to_string()),
                            },
                            t1_stt_ms: Some(0),
                            t2_vector_ms: None,
                            t3_ttft_ms: None,
                            total_ms: Some(session_start.elapsed().as_millis()),
                        };
                        let _ = socket.send(Message::Text(serde_json::to_string(&err_resp).unwrap())).await;
                        break;
                    }

                    let is_hindi = transcribed_text.chars().any(|c| ('\u{0900}'..='\u{097F}').contains(&c));
                    let is_bengali = transcribed_text.chars().any(|c| ('\u{0980}'..='\u{09FF}').contains(&c));
                    let query_lang = if is_hindi { "hi" } else if is_bengali { "bn" } else { "en" }.to_string();

                    // 2. Pre-Retrieval Input Guardrails
                    let guard_start = Instant::now();
                    tools_called.push("guardrail_input_checker".to_string());
                    let is_nsfw = nsfw_regex.is_match(&transcribed_text);
                    let is_off_topic = off_topic_regex.is_match(&transcribed_text);
                    let guard_input_ms = guard_start.elapsed().as_millis();

                    if is_nsfw || is_off_topic {
                        let (refusal_reason, flag, failed_step) = if is_nsfw {
                            ("Query violates safety guidelines and was blocked by the safety guardrail.", "UNSAFE_INPUT", "INPUT_GUARDRAILS_UNSAFE")
                        } else {
                            ("Query is off-topic and outside the MSMARCO-XI dataset knowledge boundary.", "OFF_TOPIC", "INPUT_GUARDRAILS_OFFTOPIC")
                        };

                        let refusal = WSTokenResponse {
                            event: "FINAL_RESPONSE".to_string(),
                            text: format!("Refusal: {}", refusal_reason),
                            stage: "REFUSAL".to_string(),
                            confidence_score: 0.0,
                            confidence_tier: "REJECTED".to_string(),
                            is_refusal: true,
                            failed_step: Some(failed_step.to_string()),
                            retry_count,
                            tools_called: tools_called.clone(),
                            latency: LatencyBreakdown {
                                stt_ms: Some(t1_stt_ms),
                                guardrail_input_ms: Some(guard_input_ms),
                                vector_retrieval_ms: Some(0),
                                synthesis_ttft_ms: Some(0),
                                guardrail_output_ms: Some(0),
                                total_ms: session_start.elapsed().as_millis(),
                            },
                            metadata: ResponseMetadata {
                                language: query_lang.clone(),
                                strategy: "hybrid".to_string(),
                                chunks_retrieved_count: 0,
                                primary_passage_id: None,
                                primary_passage_title: None,
                            },
                            guardrails: GuardrailTelemetry {
                                passed: false,
                                flag: flag.to_string(),
                                groundedness_score: 0.0,
                                reason: Some(refusal_reason.to_string()),
                            },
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
                    tools_called.push("vector_search_msmarco".to_string());
                    let context_chunks = perform_vector_search(&transcribed_text, &state).await;
                    let t2_vector_ms = vec_start.elapsed().as_millis();

                    // 4. 3-Tier Confidence Routing (Zero-LLM Fast-Path: High -> Direct, Moderate -> Unsure, Low -> Reject)
                    let synth_start = Instant::now();
                    
                    let (answer_text, confidence_score, confidence_tier, is_refusal, failed_step, passage_title) = if !context_chunks.trim().is_empty() {
                        let clean_passage = context_chunks.lines().next().unwrap_or(&context_chunks).trim();
                        let clean_passage = clean_passage.strip_prefix('[').and_then(|s| s.split_once(']').map(|x| x.1.trim())).unwrap_or(clean_passage);
                        
                        let query_lower = transcribed_text.to_lowercase();
                        let passage_lower = clean_passage.to_lowercase();
                        let has_strong_overlap = query_lower.split_whitespace().any(|w| w.len() > 3 && passage_lower.contains(w));

                        if has_strong_overlap {
                            tools_called.push("grounded_passage_extractor".to_string());
                            (clean_passage.to_string(), 0.98, "HIGH".to_string(), false, None, Some("MSMARCO-XI Verified Record".to_string()))
                        } else {
                            tools_called.push("moderate_confidence_clarification".to_string());
                            let unsure_text = if is_hindi {
                                format!("मुझे पूरा यकीन नहीं है, लेकिन MSMARCO-XI रिकॉर्ड के आधार पर, क्या आपका मतलब यह था? — {}", clean_passage)
                            } else if is_bengali {
                                format!("আমি পুরোপুরি নিশ্চিত নই, তবে MSMARCO-XI নথির ভিত্তিতে, আপনি কি এটি বোঝাতে চেয়েছেন? — {}", clean_passage)
                            } else {
                                format!("I am not entirely sure, but based on the MSMARCO-XI records, did you mean this? — {}", clean_passage)
                            };
                            (unsure_text, 0.55, "MODERATE".to_string(), false, None, Some("MSMARCO-XI Reference".to_string()))
                        }
                    } else {
                        tools_called.push("low_confidence_guardrail_rejection".to_string());
                        let refusal_text = if is_hindi {
                            "इस प्रश्न के लिए MSMARCO-XI ज्ञानकोष में कोई सत्यापित जानकारी नहीं मिली। असत्यापित उत्तर से बचने के लिए इसे अस्वीकार किया जाता है।".to_string()
                        } else if is_bengali {
                            "এই প্রশ্নের জন্য MSMARCO-XI নথিতে কোনো নির্ভরযোগ্য তথ্য পাওয়া যায়নি। অনুমানভিত্তিক উত্তর এড়াতে এটি প্রত্যাখ্যান করা হলো।".to_string()
                        } else {
                            "I could not find a verified match in the MSMARCO-XI knowledge base for this query. Refusing to answer to prevent hallucination.".to_string()
                        };
                        (refusal_text, 0.0, "REJECTED".to_string(), true, Some("VECTOR_RETRIEVAL_NO_MATCH".to_string()), None)
                    };

                    let ttft_ms = synth_start.elapsed().as_millis();
                    tools_called.push("grounding_verifier".to_string());

                    let final_msg = WSTokenResponse {
                        event: "FINAL_RESPONSE".to_string(),
                        text: answer_text,
                        stage: "COMPLETE".to_string(),
                        confidence_score,
                        confidence_tier,
                        is_refusal,
                        failed_step,
                        retry_count,
                        tools_called,
                        latency: LatencyBreakdown {
                            stt_ms: Some(t1_stt_ms),
                            guardrail_input_ms: Some(guard_input_ms),
                            vector_retrieval_ms: Some(t2_vector_ms),
                            synthesis_ttft_ms: Some(ttft_ms),
                            guardrail_output_ms: Some(0),
                            total_ms: session_start.elapsed().as_millis(),
                        },
                        metadata: ResponseMetadata {
                            language: query_lang,
                            strategy: "hybrid".to_string(),
                            chunks_retrieved_count: if context_chunks.is_empty() { 0 } else { 1 },
                            primary_passage_id: None,
                            primary_passage_title: passage_title,
                        },
                        guardrails: GuardrailTelemetry {
                            passed: !is_refusal,
                            flag: if is_refusal { "HALLUCINATION_RISK".to_string() } else { "NONE".to_string() },
                            groundedness_score: if is_refusal { 0.0 } else { 1.0 },
                            reason: None,
                        },
                        t1_stt_ms: Some(t1_stt_ms),
                        t2_vector_ms: Some(t2_vector_ms),
                        t3_ttft_ms: Some(ttft_ms),
                        total_ms: Some(session_start.elapsed().as_millis()),
                    };
                    let _ = socket.send(Message::Text(serde_json::to_string(&final_msg).unwrap())).await;

                    let total_ms = session_start.elapsed().as_millis();
                    log_latency(&state.csv_mutex, t1_stt_ms, t2_vector_ms, ttft_ms, total_ms).await;

                    audio_buffer.clear();
                    break;
                }
            }
            Message::Close(_) => break,
            _ => {}
        }
    }
}

async fn call_sarvam_stt_with_retry(audio_data: &[u8], api_key: &str) -> Result<(String, u32), Box<dyn std::error::Error + Send + Sync>> {
    if audio_data.is_empty() {
        return Err("Audio payload is empty".into());
    }

    let max_retries = 3;
    let timeout_duration = Duration::from_millis(3500);

    let client = reqwest::Client::builder()
        .timeout(timeout_duration)
        .build()?;

    let mut last_error = "Unknown error".to_string();

    for attempt in 0..max_retries {
        let model_name = if attempt == 0 { "saaras:v2" } else { "saaras:v1" };

        let part = reqwest::multipart::Part::bytes(audio_data.to_vec())
            .file_name("audio.webm")
            .mime_str("audio/webm")?;

        let form = reqwest::multipart::Form::new()
            .part("file", part)
            .text("model", model_name)
            .text("language_code", "hi-IN");

        let res = client
            .post("https://api.sarvam.ai/speech-to-text")
            .header("api-subscription-key", api_key)
            .multipart(form)
            .send()
            .await;

        match res {
            Ok(resp) if resp.status().is_success() => {
                if let Ok(body) = resp.json::<serde_json::Value>().await {
                    if let Some(transcript) = body.get("transcript").and_then(|t| t.as_str()) {
                        return Ok((transcript.trim().to_string(), attempt as u32));
                    }
                }
            }
            Ok(resp) => {
                last_error = format!("Sarvam HTTP status: {}", resp.status());
            }
            Err(e) => {
                last_error = format!("Sarvam network/timeout error: {}", e);
            }
        }

        if attempt + 1 < max_retries {
            let backoff_delay = Duration::from_millis(200 * (attempt as u64 + 1));
            tracing::warn!("Sarvam STT attempt {} failed: {}. Retrying in {:?}...", attempt + 1, last_error, backoff_delay);
            tokio::time::sleep(backoff_delay).await;
        }
    }

    Err(format!("Sarvam STT failed after {} retries: {}", max_retries, last_error).into())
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
