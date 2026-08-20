//! Inherit listening sockets from systemd (`LISTEN_FDS`).

use std::net::TcpListener;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd, RawFd};

const SD_LISTEN_FDS_START: RawFd = 3;

/// If launched via systemd socket activation, take FD 3 as a TCP listener.
pub fn take_systemd_tcp_listener() -> Result<Option<TcpListener>, String> {
    let Ok(raw) = std::env::var("LISTEN_FDS") else {
        return Ok(None);
    };
    let n: u32 = raw
        .parse()
        .map_err(|e| format!("LISTEN_FDS inválido: {e}"))?;
    if n == 0 {
        return Ok(None);
    }
    if let Ok(pid_raw) = std::env::var("LISTEN_PID") {
        let pid: u32 = pid_raw
            .parse()
            .map_err(|e| format!("LISTEN_PID inválido: {e}"))?;
        if pid != std::process::id() {
            return Ok(None);
        }
    }

    // SAFETY: systemd guarantees these FDs are open listening sockets for this process.
    let listener = unsafe { TcpListener::from_raw_fd(SD_LISTEN_FDS_START) };
    for i in 1..n {
        let fd = SD_LISTEN_FDS_START + i as RawFd;
        drop(unsafe { OwnedFd::from_raw_fd(fd) });
    }

    // Children (ffmpeg, etc.) must not inherit the listen socket.
    set_cloexec(listener.as_raw_fd())?;

    std::env::remove_var("LISTEN_FDS");
    std::env::remove_var("LISTEN_PID");
    std::env::remove_var("LISTEN_FDNAMES");

    Ok(Some(listener))
}

fn set_cloexec(fd: RawFd) -> Result<(), String> {
    let flags = unsafe { libc::fcntl(fd, libc::F_GETFD) };
    if flags < 0 {
        return Err(format!("F_GETFD: {}", std::io::Error::last_os_error()));
    }
    let rc = unsafe { libc::fcntl(fd, libc::F_SETFD, flags | libc::FD_CLOEXEC) };
    if rc < 0 {
        return Err(format!(
            "F_SETFD CLOEXEC: {}",
            std::io::Error::last_os_error()
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_env_means_none() {
        std::env::remove_var("LISTEN_FDS");
        std::env::remove_var("LISTEN_PID");
        assert!(take_systemd_tcp_listener().unwrap().is_none());
    }
}
