//! Exclusive flock so only one process runs FFmpeg job/proxy workers.

use std::fs::{File, OpenOptions};
use std::os::unix::io::AsRawFd;
use std::path::Path;

const LOCK_EX: i32 = 2;
const LOCK_NB: i32 = 4;
const LOCK_UN: i32 = 8;

pub struct WorkerLock {
    file: File,
}

impl Drop for WorkerLock {
    fn drop(&mut self) {
        unsafe {
            libc::flock(self.file.as_raw_fd(), LOCK_UN);
        }
    }
}

fn lock_path(data_root: &Path) -> std::path::PathBuf {
    data_root.join("worker.lock")
}

/// Non-blocking exclusive lock. `None` if another process already holds it.
pub fn try_acquire_worker_lock(data_root: &Path) -> Option<WorkerLock> {
    let _ = std::fs::create_dir_all(data_root);
    let file = OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .truncate(false)
        .open(lock_path(data_root))
        .ok()?;
    let rc = unsafe { libc::flock(file.as_raw_fd(), LOCK_EX | LOCK_NB) };
    if rc == 0 {
        Some(WorkerLock { file })
    } else {
        None
    }
}

/// True if a *different* process holds `worker.lock`.
/// Briefly acquires and releases if free — do not call while already holding the lock.
pub fn worker_lock_held_by_other(data_root: &Path) -> bool {
    match try_acquire_worker_lock(data_root) {
        Some(lock) => {
            drop(lock);
            false
        }
        None => true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn second_acquire_fails_while_held() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-lock-{stamp}"));
        let first = try_acquire_worker_lock(&dir).expect("first lock");
        assert!(try_acquire_worker_lock(&dir).is_none());
        assert!(worker_lock_held_by_other(&dir));
        drop(first);
        assert!(!worker_lock_held_by_other(&dir));
        let _ = std::fs::remove_dir_all(dir);
    }
}
