//! Local HTTP API for n8n (loopback + Bearer token).

mod auth;
mod http;
mod listen;

use std::net::SocketAddr;
use std::sync::atomic::Ordering;
use std::time::Duration;
use studio_engine::Engine;
use tokio::sync::watch;

#[tokio::main]
async fn main() {
    if let Err(e) = run().await {
        eprintln!("video-studio-daemon: {e}");
        std::process::exit(1);
    }
}

async fn run() -> Result<(), String> {
    let token = auth::load_or_create_token()?;
    let engine = Engine::open_default().map_err(|e| e.to_string())?;
    let leader = engine.try_become_worker_leader();
    if leader.is_none() {
        eprintln!("worker.lock ocupado: jobs FFmpeg los corre el otro proceso");
    }

    let state = http::AppState::new(engine, token);
    let app = http::router(state.clone());

    let (listener, from_systemd) = bind_listener().await?;
    let local = listener
        .local_addr()
        .map_err(|e| format!("local_addr: {e}"))?;
    eprintln!("Video Studio API en http://{local}/v1");
    if from_systemd {
        eprintln!("socket activation: idle exit activo");
    }

    let idle_secs = idle_secs_for(from_systemd)?;
    let (idle_tx, idle_rx) = watch::channel(false);
    if let Some(secs) = idle_secs {
        spawn_idle_watcher(state.clone(), secs, idle_tx);
        eprintln!("idle exit tras {secs}s sin tráfico (sin jobs activos)");
    }

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal(idle_rx))
        .await
        .map_err(|e| e.to_string())?;
    let _ = state.engine.checkpoint_wal();
    drop(leader);
    Ok(())
}

async fn bind_listener() -> Result<(tokio::net::TcpListener, bool), String> {
    if let Some(std_listener) = listen::take_systemd_tcp_listener()? {
        let local = std_listener
            .local_addr()
            .map_err(|e| format!("local_addr: {e}"))?;
        auth::assert_loopback_addr(local)?;
        std_listener
            .set_nonblocking(true)
            .map_err(|e| format!("set_nonblocking: {e}"))?;
        let listener = tokio::net::TcpListener::from_std(std_listener)
            .map_err(|e| format!("from_std: {e}"))?;
        return Ok((listener, true));
    }

    let bind_raw =
        std::env::var("VIDEO_STUDIO_API_BIND").unwrap_or_else(|_| "127.0.0.1:9473".into());
    let bind: SocketAddr = auth::parse_bind(&bind_raw)?;
    let listener = tokio::net::TcpListener::bind(bind)
        .await
        .map_err(|e| format!("bind {bind}: {e}"))?;
    Ok((listener, false))
}

fn idle_secs_for(from_systemd: bool) -> Result<Option<u64>, String> {
    match std::env::var("VIDEO_STUDIO_DAEMON_IDLE_SECS") {
        Ok(raw) => {
            let n: u64 = raw
                .parse()
                .map_err(|e| format!("VIDEO_STUDIO_DAEMON_IDLE_SECS: {e}"))?;
            if n == 0 {
                Ok(None)
            } else {
                Ok(Some(n))
            }
        }
        Err(_) if from_systemd => Ok(Some(900)),
        Err(_) => Ok(None),
    }
}

fn spawn_idle_watcher(state: http::AppState, idle_secs: u64, idle_tx: watch::Sender<bool>) {
    tokio::spawn(async move {
        let idle = Duration::from_secs(idle_secs);
        let tick = Duration::from_secs(15);
        loop {
            tokio::time::sleep(tick).await;
            if state.has_busy_work() {
                state.touch_activity();
                continue;
            }
            let last = state.last_activity_unix.load(Ordering::Relaxed);
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            if now.saturating_sub(last) >= idle.as_secs() {
                eprintln!("idle {idle_secs}s: saliendo (socket quedará escuchando)");
                let engine = state.engine.clone();
                let _ = tokio::task::spawn_blocking(move || engine.checkpoint_wal()).await;
                let _ = idle_tx.send(true);
                break;
            }
        }
    });
}

async fn shutdown_signal(mut idle_rx: watch::Receiver<bool>) {
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        _ = idle_rx.wait_for(|v| *v) => {}
    }
}
