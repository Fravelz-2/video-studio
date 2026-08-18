//! Discover Python sidecars (Whisper / OpenCV). Scripts live in `apps/linux-studio/python/`.

use std::path::PathBuf;

pub fn python_bin() -> PathBuf {
    if let Ok(p) = std::env::var("PYTHON_BIN") {
        return PathBuf::from(p);
    }
    if let Ok(home) = std::env::var("HOME") {
        let venv = PathBuf::from(home).join(".local/share/video-studio/venv/bin/python3");
        if venv.is_file() {
            return venv;
        }
    }
    PathBuf::from("python3")
}

pub fn script_path(env_key: &str, filename: &str) -> PathBuf {
    if let Ok(p) = std::env::var(env_key) {
        return PathBuf::from(p);
    }
    if let Ok(home) = std::env::var("HOME") {
        let user = PathBuf::from(home)
            .join(".local/share/video-studio/python")
            .join(filename);
        if user.is_file() {
            return user;
        }
    }
    let candidates = [
        PathBuf::from("python").join(filename),
        PathBuf::from("apps/linux-studio/python").join(filename),
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../python")
            .join(filename),
        PathBuf::from("/usr/local/share/video-studio/python").join(filename),
        PathBuf::from("/usr/share/video-studio/python").join(filename),
    ];
    for c in candidates {
        if c.is_file() {
            return c;
        }
    }
    PathBuf::from("python").join(filename)
}

pub fn transcribe_script() -> PathBuf {
    script_path("STUDIO_TRANSCRIBE_PY", "transcribe.py")
}

pub fn face_script() -> PathBuf {
    script_path("STUDIO_FACE_PY", "detect_face.py")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn script_path_keeps_filename() {
        let p = script_path("STUDIO_TRANSCRIBE_PY_UNSET_FOR_TEST", "transcribe.py");
        assert!(p.ends_with("transcribe.py"));
    }
}
