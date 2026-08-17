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

    let groq_api_key = env::var("GROQ_API_KEY").expect("GROQ_API_KEY environment variable required");
    let sarvam_api_key = env::var("SARVAM_API_KEY").expect("SARVAM_API_KEY environment variable required");
    let qdrant_url = env::var("QDRANT_URL").unwrap_or_else(|_| "http://localhost:6334".to_string());

    let groq_config = OpenAIConfig::new()
        .with_api_key(groq_api_key)
        .with_api_base("https://api.groq.com/openai/v1");

    let groq_client = OpenAIClient::with_config(groq_config);

    let qdrant = Qdrant::from_url(&qdrant_url).build().ok();

    let state = Arc::new(AppState {
        qdrant,
        groq_client,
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

    let addr = SocketAddr::from(([0, 0, 0, 0], 8080));
    tracing::info!("Low-latency Voice RAG Rust server running on ws://{}", addr);

    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}
