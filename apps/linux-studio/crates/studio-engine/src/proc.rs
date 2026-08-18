//! Tracked FFmpeg/ffprobe children so cancel can kill the process group.

use crate::EngineError;
use std::os::unix::process::CommandExt;
use std::process::{Command, Output, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

static LIVE_PIDS: Mutex<Vec<u32>> = Mutex::new(Vec::new());
static EXPORT_CANCEL: AtomicBool = AtomicBool::new(false);

pub fn ffmpeg() -> Command {
    command(std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into()))
}

pub fn ffprobe() -> Command {
    command(std::env::var("FFPROBE_PATH").unwrap_or_else(|_| "ffprobe".into()))
}

pub fn command(bin: impl AsRef<str>) -> Command {
    let mut cmd = Command::new(bin.as_ref());
    cmd.process_group(0);
    cmd
}

pub fn run(mut cmd: Command) -> Result<Output, EngineError> {
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());
    let child = cmd
        .spawn()
        .map_err(|e| EngineError::Msg(format!("spawn: {e}")))?;
    let pid = child.id();
    if let Ok(mut g) = LIVE_PIDS.lock() {
        g.push(pid);
    }
    let out = child
        .wait_with_output()
        .map_err(|e| EngineError::Msg(format!("wait: {e}")))?;
    if let Ok(mut g) = LIVE_PIDS.lock() {
        g.retain(|p| *p != pid);
    }
    Ok(out)
}

pub fn run_status(cmd: Command) -> Result<std::process::ExitStatus, EngineError> {
    Ok(run(cmd)?.status)
}

/// SIGTERM the process group of every live child (single worker ⇒ current FFmpeg).
pub fn kill_tracked() {
    let pids: Vec<u32> = LIVE_PIDS.lock().map(|g| g.clone()).unwrap_or_default();
    for pid in pids {
        let _ = Command::new("kill")
            .args(["-TERM", &format!("-{pid}")])
            .status();
    }
}

pub fn request_cancel() {
    EXPORT_CANCEL.store(true, Ordering::SeqCst);
    kill_tracked();
}

pub fn clear_cancel() {
    EXPORT_CANCEL.store(false, Ordering::SeqCst);
}

pub fn is_cancelled() -> bool {
    EXPORT_CANCEL.load(Ordering::SeqCst)
}

pub fn cancelled_error() -> EngineError {
    EngineError::Msg("exportación cancelada".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kill_tracked_is_noop_when_idle() {
        kill_tracked();
        clear_cancel();
        assert!(!is_cancelled());
        request_cancel();
        assert!(is_cancelled());
        clear_cancel();
        assert!(!is_cancelled());
    }

    #[test]
    fn ffmpeg_helper_program_is_ffmpeg_or_env() {
        let cmd = ffmpeg();
        let prog = cmd.get_program().to_string_lossy();
        if let Ok(p) = std::env::var("FFMPEG_PATH") {
            assert_eq!(prog, p);
        } else {
            assert_eq!(prog, "ffmpeg");
        }
    }
}
