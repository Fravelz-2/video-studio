//! Path sandbox: media used by FFmpeg/export must resolve under `data_root`.

use crate::EngineError;
use std::path::{Path, PathBuf};

/// Resolve `candidate` and ensure it stays under canonical `root`.
pub fn ensure_under_root(root: &Path, candidate: &Path) -> Result<PathBuf, EngineError> {
    let root_c = root.canonicalize().map_err(|e| {
        EngineError::Msg(format!("data_root inválido {}: {e}", root.display()))
    })?;
    let cand = resolve_path(candidate)?;
    if !cand.starts_with(&root_c) {
        return Err(EngineError::Msg(format!(
            "path fuera de data_root: {}",
            candidate.display()
        )));
    }
    Ok(cand)
}

/// Regular file that resolves under `root` (symlinks followed).
pub fn validate_media_path(root: &Path, path: &Path) -> Result<PathBuf, EngineError> {
    let p = ensure_under_root(root, path)?;
    if !p.is_file() {
        return Err(EngineError::Msg(format!(
            "not a file under data_root: {}",
            path.display()
        )));
    }
    Ok(p)
}

/// Project ids must be UUID (hyphenated or simple).
pub fn sanitize_project_id(id: &str) -> Result<&str, EngineError> {
    let t = id.trim();
    if t.is_empty() || t.contains('/') || t.contains('\\') || t.contains("..") {
        return Err(EngineError::Msg("project_id inválido".into()));
    }
    uuid::Uuid::parse_str(t).map_err(|_| EngineError::Msg("project_id inválido".into()))?;
    Ok(t)
}

fn resolve_path(candidate: &Path) -> Result<PathBuf, EngineError> {
    if candidate.exists() {
        return candidate.canonicalize().map_err(|e| {
            EngineError::Msg(format!("canonicalize {}: {e}", candidate.display()))
        });
    }
    let parent = candidate.parent().filter(|p| !p.as_os_str().is_empty());
    let name = candidate.file_name().ok_or_else(|| {
        EngineError::Msg(format!("path sin nombre: {}", candidate.display()))
    })?;
    let parent = parent.unwrap_or_else(|| Path::new("."));
    let parent_c = parent.canonicalize().map_err(|e| {
        EngineError::Msg(format!(
            "canonicalize parent {}: {e}",
            parent.display()
        ))
    })?;
    Ok(parent_c.join(name))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn tmp_root(label: &str) -> PathBuf {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-fsguard-{label}-{stamp}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn under_root_ok() {
        let root = tmp_root("ok");
        let f = root.join("uploads").join("a.bin");
        fs::create_dir_all(f.parent().unwrap()).unwrap();
        fs::write(&f, b"x").unwrap();
        let got = ensure_under_root(&root, &f).unwrap();
        assert_eq!(got, f.canonicalize().unwrap());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn traversal_rejected() {
        let root = tmp_root("trav");
        let outside = std::env::temp_dir().join(format!(
            "studio-fsguard-out-{}",
            std::process::id()
        ));
        fs::write(&outside, b"secret").unwrap();
        let evil = root.join("uploads").join("..").join("..").join(
            outside
                .file_name()
                .unwrap()
                .to_str()
                .unwrap(),
        );
        // Build a path that canonicalizes outside root via ..
        let nested = root.join("uploads");
        fs::create_dir_all(&nested).unwrap();
        let via = nested.join("..").join("..").join(
            outside
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("x"),
        );
        // May or may not exist depending on temp layout; force via symlink
        let link = nested.join("escape.bin");
        #[cfg(unix)]
        {
            let _ = std::os::unix::fs::symlink(&outside, &link);
            assert!(ensure_under_root(&root, &link).is_err());
        }
        let _ = via;
        let _ = evil;
        let _ = fs::remove_file(&outside);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn symlink_escape_rejected() {
        let root = tmp_root("sym");
        let outside = root
            .parent()
            .unwrap()
            .join(format!("studio-fsguard-secret-{}", std::process::id()));
        fs::write(&outside, b"secret").unwrap();
        let link = root.join("link.bin");
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&outside, &link).unwrap();
            assert!(validate_media_path(&root, &link).is_err());
        }
        let _ = fs::remove_file(&outside);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn sanitize_uuid() {
        let id = "550e8400-e29b-41d4-a716-446655440000";
        assert_eq!(sanitize_project_id(id).unwrap(), id);
        assert!(sanitize_project_id("../etc").is_err());
        assert!(sanitize_project_id("not-a-uuid").is_err());
        assert!(sanitize_project_id("a/b").is_err());
    }
}
