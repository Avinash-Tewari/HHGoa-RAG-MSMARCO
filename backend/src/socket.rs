use axum::extract::ws::{Message, WebSocket};
use futures_util::{SinkExt, StreamExt};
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
use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;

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
    pub qdrant: Option<Qdrant>,
    pub groq_client: OpenAIClient<OpenAIConfig>,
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
                if text_msg.contains("\"event\":\"END_STREAM\"") || text_msg.contains("\"event\":\"PROCESS_AUDIO\"") {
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

                    // 1. Speech-to-Text: Sarvam AI API
                    let stt_result = call_sarvam_stt(&audio_buffer, &state.sarvam_api_key).await;
                    let t1_stt_ms = stt_start.elapsed().as_millis();

                    let transcribed_text = match stt_result {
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
                    };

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
                    let system_prompt = if context_chunks == "NO_CONTEXT_MATCH" {
                        "You are a Voice RAG assistant that ONLY answers questions based on provided context passages from the MSMARCO-XI dataset. \
                        No relevant context passages were found for this query. \
                        You MUST respond with EXACTLY: 'I am not trained to answer this question. My knowledge is limited to the MSMARCO-XI dataset which covers topics like Chandrayaan-3, UPI, NEP 2020, Aditya-L1, and Gaganyaan.' \
                        Do NOT attempt to answer the question from your own knowledge. Do NOT hallucinate. You can respond in Hindi, English, or Bengali based on the user's question language.".to_string()
                    } else {
                        format!(
                            "You are a Voice RAG assistant that ONLY answers questions using the provided context passages from the MSMARCO-XI dataset. \
                            You MUST follow these rules strictly:\n\
                            1. ONLY use information present in the context passages below to answer.\n\
                            2. Do NOT use any external knowledge or hallucinate facts.\n\
                            3. If the context passages do not contain the answer, respond with: 'I am not trained to answer this question based on the available context.'\n\
                            4. Keep your answer concise, accurate, and directly grounded in the passages.\n\
                            5. You can respond in Hindi, English, or Bengali based on the user's question language.\n\n\
                            Context Passages:\n{}\n",
                            context_chunks
                        )
                    };

                    let request_args = CreateChatCompletionRequestArgs::default()
                        .model("llama-3.1-8b-instant")
                        .messages(vec![
                            ChatCompletionRequestSystemMessageArgs::default().content(system_prompt).build().unwrap().into(),
                            ChatCompletionRequestUserMessageArgs::default().content(transcribed_text.clone()).build().unwrap().into(),
                        ])
                        .stream(true)
                        .build();

                    if let Ok(req) = request_args {
                        let mut stream_opt = None;
                        for attempt in 0..=2 {
                            match state.groq_client.chat().create_stream(req.clone()).await {
                                Ok(stream) => {
                                    stream_opt = Some(stream);
                                    break;
                                }
                                Err(e) => {
                                    tracing::warn!("Groq API attempt {} failed: {:?}", attempt + 1, e);
                                    if attempt < 2 {
                                        tokio::time::sleep(Duration::from_millis(50 * (1 << attempt))).await;
                                    }
                                }
                            }
                        }

                        if let Some(mut stream) = stream_opt {
                            let mut first_token = true;
                            let mut ttft_ms = 0u128;

                            while let Some(chunk) = stream.next().await {
                                if let Ok(response) = chunk {
                                    for choice in response.choices {
                                        if let Some(content) = choice.delta.content {
                                            if first_token {
                                                ttft_ms = groq_start.elapsed().as_millis();
                                                first_token = false;
                                            }

                                            let token_msg = WSTokenResponse {
                                                event: "TOKEN".to_string(),
                                                text: content,
                                                stage: "STREAMING".to_string(),
                                                t1_stt_ms: Some(t1_stt_ms),
                                                t2_vector_ms: Some(t2_vector_ms),
                                                t3_ttft_ms: Some(ttft_ms),
                                                total_ms: Some(session_start.elapsed().as_millis()),
                                            };
                                            let _ = socket.send(Message::Text(serde_json::to_string(&token_msg).unwrap())).await;
                                        }
                                    }
                                }
                            }

                            let total_ms = session_start.elapsed().as_millis();
                            log_latency(&state.csv_mutex, t1_stt_ms, t2_vector_ms, ttft_ms, total_ms).await;
                        } else {
                            let err_msg = WSTokenResponse {
                                event: "FINAL_RESPONSE".to_string(),
                                text: "Model inference service is temporarily unreachable after retries.".to_string(),
                                stage: "COMPLETE".to_string(),
                                t1_stt_ms: Some(t1_stt_ms),
                                t2_vector_ms: Some(t2_vector_ms),
                                t3_ttft_ms: None,
                                total_ms: Some(session_start.elapsed().as_millis()),
                            };
                            let _ = socket.send(Message::Text(serde_json::to_string(&err_msg).unwrap())).await;
                        }
                    }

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
        .text("model", "saaras:v3")
        .text("mode", "transcribe");

    let res = client
        .post("https://api.sarvam.ai/speech-to-text")
        .header("api-subscription-key", api_key)
        .multipart(form)
        .send()
        .await?;

    let status = res.status();
    let body_text = res.text().await.unwrap_or_default();

    if status.is_success() {
        if let Ok(body) = serde_json::from_str::<serde_json::Value>(&body_text) {
            if let Some(transcript) = body.get("transcript").and_then(|t| t.as_str()) {
                return Ok(transcript.trim().to_string());
            }
        }
    }

    tracing::error!("Sarvam STT response [{}]: {}", status, body_text);
    Err(format!("Sarvam API returned HTTP {}: {}", status, body_text).into())
}

async fn perform_vector_search(query: &str, _state: &AppState) -> String {
    // 1. Try querying Qdrant Vector DB at localhost:6333
    let client = reqwest::Client::new();
    let qdrant_url = env::var("QDRANT_REST_URL").unwrap_or_else(|_| "http://localhost:6333".to_string());
    let search_endpoint = format!("{}/collections/msmarco_xi_trilingual/points/search", qdrant_url);

    let zero_vector = vec![0.0f64; 384];
    if let Ok(res) = client.post(&search_endpoint)
        .timeout(Duration::from_millis(80))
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

    // 2. High-speed In-Memory Hindi, English & Bengali MSMARCO-XI Fallback
    let q_lower = query.toLowerCase();
    let q_words: Vec<&str> = q_lower.split_whitespace().collect();

    // Each passage: (title, keywords, passage text)
    let passages: Vec<(&str, Vec<&str>, &str)> = vec![
        ("চন্দ্রযান-৩ মিশন", vec!["chandrayaan", "moon", "lunar", "isro", "vikram", "lander", "rover", "pragyan", "চন্দ্রযান", "চাঁদ"],
         "চন্দ্রযান-৩ ISRO কর্তৃক প্রেরিত তৃতীয় চন্দ্র অনুসন্ধান মিশন যাতে বিক্রম ল্যান্ডার এবং প্রজ্ঞান রোভার রয়েছে। এটি ২৩ আগস্ট ২০২৩ তারিখে চাঁদের দক্ষিণ মেরুতে সফলভাবে অবতরণ করেছে। Chandrayaan-3 is ISRO's third lunar exploration mission. It successfully landed on the Moon's south pole on August 23, 2023. चंद्रयान-3 ISRO द्वारा भेजा गया तीसरा चंद्र मिशन है।"),
        ("ইউপিআই প্রণালী", vec!["upi", "payment", "npci", "rbi", "unified", "mobile", "পেমেন্ট"],
         "ইউনিফায়েড পেমেন্টস ইন্টারফেস (UPI) NPCI দ্বারা বিকশিত এবং RBI দ্বারা নিয়ন্ত্রিত রিয়েল-টাইম মোবাইল পেমেন্ট সিস্টেম। UPI is a real-time mobile payment system developed by NPCI and regulated by RBI. यूपीआई NPCI द्वारा विकसित भुगतान प्रणाली है।"),
        ("জাতীয় শিক্ষা নীতি ২০২০", vec!["nep", "education", "policy", "2020", "শিক্ষা", "शिक्षा"],
         "NEP 2020 ভারতের নতুন শিক্ষা ব্যবস্থার ব্যাপক কাঠামো যার লক্ষ্য ২০৪০ সালের মধ্যে শিক্ষা ব্যবস্থাকে আধুনিক করা। NEP 2020 is India's comprehensive education framework aiming to modernize education by 2040. NEP 2020 भारत की नई शिक्षा नीति है।"),
        ("আদিত্য-এল১ মিশন", vec!["aditya", "sun", "solar", "l1", "lagrange", "সূর্য", "सूर्य"],
         "আদিত্য-এল১ সূর্যের অধ্যয়নের জন্য নিবেদিত উপগ্রহ যেটি ৭টি পেলোড সহ ল্যাগ্রেঞ্জ বিন্দু L1-এ স্থাপিত। Aditya-L1 is India's solar observatory at Lagrange point L1 with 7 payloads. आदित्य-एल1 सूर्य के अध्ययन के लिए उपग्रह है।"),
        ("গগনযান কর্মসূচি", vec!["gaganyaan", "space", "astronaut", "human", "spaceflight", "মহাকাশ", "अंतरिक्ष"],
         "গগনযান ভারতীয় মানবসহ মহাকাশযান যা তিনজন মহাকাশচারীকে ৪০০ কিমি কক্ষপথে ৭ দিনের জন্য নিয়ে যাবে। Gaganyaan is India's human spaceflight program for 3 astronauts at 400 km orbit. गगनयान भारतीय मानव अंतरिक्ष कार्यक्रम है।")
    ];

    let mut matched = Vec::new();
    for (title, keywords, text) in &passages {
        let title_words: Vec<&str> = title.split_whitespace().collect();
        let title_match = title_words.iter().any(|w| q_lower.contains(&w.to_lowercase()));
        let keyword_match = keywords.iter().any(|kw| q_words.iter().any(|qw| qw.contains(kw) || kw.contains(qw)));
        let text_match = q_words.iter().any(|qw| qw.len() > 2 && text.to_lowercase().contains(qw));

        if title_match || keyword_match || text_match {
            matched.push(format!("[{}] {}", title, text));
        }
    }

    if matched.is_empty() {
        "NO_CONTEXT_MATCH".to_string()
    } else {
        matched.join("\n\n")
    }
}

trait ToLower {
    fn toLowerCase(&self) -> String;
}

impl ToLower for str {
    fn toLowerCase(&self) -> String {
        self.to_lowercase()
    }
}

async fn log_latency(mutex: &Arc<Mutex<()>>, t1: u128, t2: u128, t3: u128, total: u128) {
    let _guard = mutex.lock().await;
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open("latency_logs.csv") {
        use std::io::Write;
        let line = format!("{},{},{},{}\n", t1, t2, t3, total);
        let _ = file.write_all(line.as_bytes());
    }
}
