//! Tracked FFmpeg/ffprobe children so cancel can kill the process group.

use crate::EngineError;
use std::os::unix::process::CommandExt;
use std::process::{Command, Output, Stdio};
use std::sync::Mutex;

static LIVE_PIDS: Mutex<Vec<u32>> = Mutex::new(Vec::new());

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kill_tracked_is_noop_when_idle() {
        kill_tracked();
    }
}
