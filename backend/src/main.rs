mod socket;

use axum::{routing::get, Router};
use std::env;
use std::net::SocketAddr;
use std::sync::Arc;
use tokio::sync::Mutex;
use async_openai::{config::OpenAIConfig, Client as OpenAIClient};
use qdrant_client::Qdrant;
use socket::{handle_socket, AppState};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt::init();

    let groq_api_key = env::var("GROQ_API_KEY").unwrap_or_else(|_| {
        tracing::warn!("GROQ_API_KEY not set. Using dummy key for initialization.");
        "dummy_groq_key".to_string()
    });
    let sarvam_api_key = env::var("SARVAM_API_KEY").unwrap_or_else(|_| {
        tracing::warn!("SARVAM_API_KEY not set. Using dummy key for initialization.");
        "dummy_sarvam_key".to_string()
    });
    let qdrant_url = env::var("QDRANT_URL").unwrap_or_else(|_| "http://localhost:6334".to_string());

    let groq_api_base = env::var("GROQ_API_BASE")
        .unwrap_or_else(|_| "https://api.groq.com/openai/v1".to_string())
        .trim_end_matches('/')
        .to_string();

    let groq_config = OpenAIConfig::new()
        .with_api_key(groq_api_key)
        .with_api_base(groq_api_base);

    let groq_client = OpenAIClient::with_config(groq_config);

    let gemini_api_key = env::var("GEMINI_API_KEY").unwrap_or_default();
    let gemini_config = OpenAIConfig::new()
        .with_api_key(if gemini_api_key.is_empty() { "dummy_gemini_key".to_string() } else { gemini_api_key.clone() })
        .with_api_base("https://generativelanguage.googleapis.com/v1beta/openai");

    let gemini_client = OpenAIClient::with_config(gemini_config);
    let qdrant = Qdrant::from_url(&qdrant_url).build().ok();

    let state = Arc::new(AppState {
        qdrant,
        groq_client,
        gemini_client,
        gemini_api_key,
        sarvam_api_key,
        csv_mutex: Arc::new(Mutex::new(())),
    });

    let app = Router::new()
        .route(
            "/api/v1/voice-rag",
            get(move |ws: axum::extract::WebSocketUpgrade| {
                let state = state.clone();
                async move { ws.on_upgrade(move |socket| handle_socket(socket, state)) }
            }),
        )
        .layer(tower_http::cors::CorsLayer::permissive());

    let port: u16 = env::var("RUST_PORT")
        .or_else(|_| env::var("PORT"))
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);

    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!("Low-latency Voice RAG Rust server running on ws://{}", addr);

    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}
