//! Local HTTP API for n8n (loopback + Bearer token).

mod auth;
mod http;

use studio_engine::Engine;
use std::net::SocketAddr;

#[tokio::main]
async fn main() {
    if let Err(e) = run().await {
        eprintln!("video-studio-daemon: {e}");
        std::process::exit(1);
    }
}

async fn run() -> Result<(), String> {
    let token = auth::load_or_create_token()?;
    let bind_raw = std::env::var("VIDEO_STUDIO_API_BIND")
        .unwrap_or_else(|_| "127.0.0.1:9473".into());
    let bind: SocketAddr = auth::parse_bind(&bind_raw)?;
    let engine = Engine::open_default().map_err(|e| e.to_string())?;
    let leader = engine.try_become_worker_leader();
    if leader.is_none() {
        eprintln!("worker.lock ocupado: jobs FFmpeg los corre el otro proceso");
    }
    let app = http::router(http::AppState::new(engine, token));
    let listener = tokio::net::TcpListener::bind(bind)
        .await
        .map_err(|e| format!("bind {bind}: {e}"))?;
    eprintln!("Video Studio API en http://{bind}/v1");
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .map_err(|e| e.to_string())?;
    drop(leader);
    Ok(())
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
}
