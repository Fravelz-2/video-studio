//! Local MCP (stdio). Talks to the studio engine in-process. Does not listen on a port.

use std::io::{BufRead, Write};
use std::path::PathBuf;
use studio_engine::Engine;
use studio_mcp::Studio;

fn main() {
    let engine = match Engine::open_default() {
        Ok(engine) => engine,
        Err(e) => {
            eprintln!("video-studio-mcp: {e}");
            std::process::exit(1);
        }
    };
    let leader = engine.try_become_worker_leader();
    if leader.is_none() {
        eprintln!("worker.lock ocupado: los jobs FFmpeg los corre la app o el daemon");
    }
    let studio = Studio {
        engine,
        agent_dir: agent_dir(),
        worker_leader: leader.is_some(),
    };
    let _hold_worker_lock = leader;

    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout().lock();
    for line in stdin.lock().lines() {
        let line = match line {
            Ok(line) => line,
            Err(e) => {
                eprintln!("stdin: {e}");
                break;
            }
        };
        if let Some(out) = studio_mcp::handle_line(&studio, &line) {
            if writeln!(stdout, "{out}").is_err() {
                break;
            }
            let _ = stdout.flush();
        }
    }
}

fn agent_dir() -> PathBuf {
    if let Ok(path) = std::env::var("VIDEO_STUDIO_AGENT_DIR") {
        if !path.is_empty() {
            return PathBuf::from(path);
        }
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../agent")
}
