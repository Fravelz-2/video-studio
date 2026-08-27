//! Tracked FFmpeg/ffprobe children so cancel can kill the process group.

use crate::EngineError;
use std::cell::RefCell;
use std::io::Read;
use std::os::unix::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command, ExitStatus, Output, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Which work owns a spawned child: job ffmpeg vs export ffmpeg.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ProcScope {
    Untagged,
    Job(String),
    Export,
}

struct LivePid {
    pid: u32,
    scope: ProcScope,
}

thread_local! {
    static CURRENT_SCOPE: RefCell<ProcScope> = const { RefCell::new(ProcScope::Untagged) };
}

/// Restores the previous process-scope when dropped.
pub struct ScopeGuard {
    prev: ProcScope,
}

impl ScopeGuard {
    pub fn push(scope: ProcScope) -> Self {
        let prev = CURRENT_SCOPE.with(|c| c.replace(scope));
        Self { prev }
    }
}

impl Drop for ScopeGuard {
    fn drop(&mut self) {
        let prev = self.prev.clone();
        CURRENT_SCOPE.with(|c| {
            *c.borrow_mut() = prev;
        });
    }
}

fn current_scope() -> ProcScope {
    CURRENT_SCOPE.with(|c| c.borrow().clone())
}

static LIVE_PIDS: Mutex<Vec<LivePid>> = Mutex::new(Vec::new());
static EXPORT_CANCEL: AtomicBool = AtomicBool::new(false);
static PGID_FILE: Mutex<Option<PathBuf>> = Mutex::new(None);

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

/// Run a probe subprocess with a hard timeout (kills the process group on expiry).
pub fn command_output_with_timeout(mut cmd: Command, timeout: Duration) -> Option<Output> {
    cmd.stdin(Stdio::null());
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());
    let mut child = cmd.spawn().ok()?;
    let pid = child.id();
    let deadline = Instant::now() + timeout;
    loop {
        match child.try_wait() {
            Ok(Some(_)) => return child.wait_with_output().ok(),
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = Command::new("kill")
                        .args(["-TERM", &format!("-{pid}")])
                        .status();
                    let _ = child.wait();
                    return None;
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            Err(_) => {
                let _ = Command::new("kill")
                    .args(["-TERM", &format!("-{pid}")])
                    .status();
                return None;
            }
        }
    }
}

pub fn command_success_with_timeout(cmd: Command, timeout: Duration) -> bool {
    command_output_with_timeout(cmd, timeout)
        .map(|o| o.status.success())
        .unwrap_or(false)
}

pub fn set_pgid_file(path: PathBuf) {
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(mut g) = PGID_FILE.lock() {
        *g = Some(path);
    }
}

fn pgid_file() -> Option<PathBuf> {
    PGID_FILE.lock().ok().and_then(|g| g.clone())
}

fn persist_live_pid(pid: u32) {
    if let Some(path) = pgid_file() {
        let _ = std::fs::write(path, pid.to_string());
    }
}

fn clear_live_pid(pid: u32) {
    let Some(path) = pgid_file() else {
        return;
    };
    if let Ok(s) = std::fs::read_to_string(&path) {
        if s.trim() == pid.to_string() {
            let _ = std::fs::remove_file(path);
        }
    }
}

fn kill_pgid_file() {
    let Some(path) = pgid_file() else {
        return;
    };
    let Ok(s) = std::fs::read_to_string(&path) else {
        return;
    };
    let Ok(pid) = s.trim().parse::<i32>() else {
        return;
    };
    if pid > 1 {
        unsafe {
            libc::kill(-pid, libc::SIGTERM);
        }
    }
}

/// Máximo de stderr que se adjunta a un error: suficiente para el motivo real
/// de FFmpeg, sin volcar el banner entero en un QMessageBox.
const STDERR_TAIL_LIMIT: usize = 400;

/// Últimas líneas con contenido del stderr de un subproceso. Sin esto los
/// errores llegaban a la UI como "ffprobe failed", sin decir por qué.
pub fn stderr_tail(stderr: &[u8]) -> String {
    let text = String::from_utf8_lossy(stderr);
    let mut tail = String::new();
    for line in text.lines().rev() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        if tail.len() + line.len() + 1 > STDERR_TAIL_LIMIT {
            break;
        }
        if tail.is_empty() {
            tail = line.to_string();
        } else {
            tail = format!("{line} | {tail}");
        }
    }
    tail
}

/// Error de subproceso con el motivo real pegado, si hay stderr.
pub fn failure_error(context: &str, out: &Output) -> EngineError {
    let tail = stderr_tail(&out.stderr);
    if tail.is_empty() {
        EngineError::Msg(format!("{context} ({})", out.status))
    } else {
        EngineError::Msg(format!("{context}: {tail}"))
    }
}

/// Ejecuta y falla con el stderr incluido si el proceso no sale con éxito.
pub fn run_checked(
    cmd: Command,
    context: &str,
    timeout: Option<Duration>,
) -> Result<Output, EngineError> {
    let out = run_timed(cmd, timeout)?;
    if !out.status.success() {
        return Err(failure_error(context, &out));
    }
    Ok(out)
}

pub fn run(cmd: Command) -> Result<Output, EngineError> {
    run_timed(cmd, None)
}

/// Like [`run`], but kills the process group if it exceeds `timeout`.
pub fn run_timed(cmd: Command, timeout: Option<Duration>) -> Result<Output, EngineError> {
    let mut cmd = cmd;
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());
    let mut child = cmd
        .spawn()
        .map_err(|e| EngineError::Msg(format!("spawn: {e}")))?;
    let pid = child.id();
    let scope = current_scope();
    if let Ok(mut g) = LIVE_PIDS.lock() {
        g.push(LivePid { pid, scope });
    }
    persist_live_pid(pid);

    let stdout_pipe = child.stdout.take();
    let stderr_pipe = child.stderr.take();
    let stdout_handle = std::thread::spawn(move || read_stdout(stdout_pipe));
    let stderr_handle = std::thread::spawn(move || read_stderr(stderr_pipe));
    let deadline = timeout.map(|t| Instant::now() + t);
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if deadline.is_some_and(|d| Instant::now() >= d) {
                    let _ = Command::new("kill")
                        .args(["-TERM", &format!("-{pid}")])
                        .status();
                    let _ = child.wait();
                    let _ = stdout_handle.join();
                    let _ = stderr_handle.join();
                    forget_live_pid(pid);
                    return Err(EngineError::Msg(format!(
                        "subprocess timed out after {}s (pid {pid})",
                        timeout.unwrap().as_secs()
                    )));
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            Err(e) => {
                let _ = Command::new("kill")
                    .args(["-TERM", &format!("-{pid}")])
                    .status();
                let _ = child.wait();
                let _ = stdout_handle.join();
                let _ = stderr_handle.join();
                forget_live_pid(pid);
                return Err(EngineError::Msg(format!("wait: {e}")));
            }
        }
    };

    let stdout = stdout_handle.join().unwrap_or_default();
    let stderr = stderr_handle.join().unwrap_or_default();
    forget_live_pid(pid);
    Ok(Output {
        status,
        stdout,
        stderr,
    })
}

fn read_stdout(pipe: Option<std::process::ChildStdout>) -> Vec<u8> {
    let mut buf = Vec::new();
    if let Some(mut p) = pipe {
        let _ = p.read_to_end(&mut buf);
    }
    buf
}

fn read_stderr(pipe: Option<std::process::ChildStderr>) -> Vec<u8> {
    let mut buf = Vec::new();
    if let Some(mut p) = pipe {
        let _ = p.read_to_end(&mut buf);
    }
    buf
}

pub fn run_status(cmd: Command) -> Result<ExitStatus, EngineError> {
    Ok(run(cmd)?.status)
}

fn forget_live_pid(pid: u32) {
    if let Ok(mut g) = LIVE_PIDS.lock() {
        g.retain(|p| p.pid != pid);
    }
    clear_live_pid(pid);
}

fn kill_pids(pids: &[u32]) {
    for pid in pids {
        let _ = Command::new("kill")
            .args(["-TERM", &format!("-{pid}")])
            .status();
        clear_live_pid(*pid);
    }
}

fn kill_matching(pred: impl Fn(&ProcScope) -> bool) {
    let pids: Vec<u32> = LIVE_PIDS
        .lock()
        .map(|g| g.iter().filter(|p| pred(&p.scope)).map(|p| p.pid).collect())
        .unwrap_or_default();
    kill_pids(&pids);
}

/// SIGTERM every live child (this process + pgid file). Tests / emergency.
pub fn kill_tracked() {
    let pids: Vec<u32> = LIVE_PIDS
        .lock()
        .map(|g| g.iter().map(|p| p.pid).collect())
        .unwrap_or_default();
    kill_pids(&pids);
    kill_pgid_file();
}

/// Kill only children spawned while processing `job_id`.
pub fn kill_job(job_id: &str) {
    kill_matching(|s| matches!(s, ProcScope::Job(id) if id == job_id));
}

pub fn request_cancel() {
    EXPORT_CANCEL.store(true, Ordering::SeqCst);
    kill_matching(|s| matches!(s, ProcScope::Export));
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

    #[test]
    fn pgid_file_roundtrip() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-pgid-{stamp}"));
        let path = dir.join("live-ffmpeg.pgid");
        set_pgid_file(path.clone());
        persist_live_pid(4242);
        assert_eq!(std::fs::read_to_string(&path).unwrap().trim(), "4242");
        clear_live_pid(1);
        assert!(path.is_file());
        clear_live_pid(4242);
        assert!(!path.is_file());
        let _ = std::fs::remove_dir_all(dir);
        let _ = PGID_FILE.lock().map(|mut g| *g = None);
    }

    #[test]
    fn kill_job_does_not_set_export_cancel() {
        clear_cancel();
        kill_job("missing-job");
        assert!(!is_cancelled());
        request_cancel();
        assert!(is_cancelled());
        clear_cancel();
    }

    #[test]
    fn scope_guard_restores_previous() {
        assert_eq!(current_scope(), ProcScope::Untagged);
        {
            let _g = ScopeGuard::push(ProcScope::Export);
            assert_eq!(current_scope(), ProcScope::Export);
            {
                let _j = ScopeGuard::push(ProcScope::Job("abc".into()));
                assert_eq!(current_scope(), ProcScope::Job("abc".into()));
            }
            assert_eq!(current_scope(), ProcScope::Export);
        }
        assert_eq!(current_scope(), ProcScope::Untagged);
    }
}
