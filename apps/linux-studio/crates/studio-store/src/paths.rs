use std::path::{Path, PathBuf};

/// Store `abs` relative to `project_dir` when it is inside that tree.
pub fn relativize_media_path(project_dir: &Path, abs: &Path) -> String {
    let abs_c = abs.canonicalize().unwrap_or_else(|_| abs.to_path_buf());
    let dir_c = project_dir
        .canonicalize()
        .unwrap_or_else(|_| project_dir.to_path_buf());
    match abs_c.strip_prefix(&dir_c) {
        Ok(rel) if !rel.as_os_str().is_empty() => rel.to_string_lossy().into_owned(),
        _ => abs_c.to_string_lossy().into_owned(),
    }
}

/// Prefer a relative path that still exists next to the project; else the stored path.
pub fn resolve_media_path(project_dir: &Path, stored: &str) -> PathBuf {
    let stored_path = PathBuf::from(stored);
    if stored_path.is_absolute() {
        if stored_path.exists() {
            return stored_path;
        }
        if let Some(name) = stored_path.file_name() {
            let sibling = project_dir.join(name);
            if sibling.exists() {
                return sibling;
            }
        }
        return stored_path;
    }
    let rel = project_dir.join(&stored_path);
    if rel.exists() {
        return rel;
    }
    stored_path
}

pub fn media_missing(project_dir: Option<&Path>, stored: &str) -> bool {
    if stored.is_empty() {
        return true;
    }
    if let Some(dir) = project_dir {
        return !resolve_media_path(dir, stored).is_file();
    }
    !Path::new(stored).is_file()
}

pub fn ensure_vstudio_path(path: &Path) -> PathBuf {
    if path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("vstudio"))
        .unwrap_or(false)
    {
        return path.to_path_buf();
    }
    let mut p = path.to_path_buf();
    p.set_extension("vstudio");
    p
}

pub fn sanitize_file_stem(name: &str) -> String {
    let t = name.trim();
    let mut out = String::new();
    for ch in t.chars() {
        if ch.is_alphanumeric() || ch == '-' || ch == '_' || ch == ' ' {
            out.push(if ch == ' ' { '-' } else { ch });
        }
    }
    while out.contains("--") {
        out = out.replace("--", "-");
    }
    let out = out.trim_matches('-').to_string();
    if out.is_empty() {
        "proyecto".into()
    } else {
        out
    }
}

pub fn unique_vstudio_path(dir: &Path, stem: &str) -> PathBuf {
    let base = sanitize_file_stem(stem);
    let mut path = dir.join(format!("{base}.vstudio"));
    if !path.exists() {
        return path;
    }
    for i in 2..1000 {
        path = dir.join(format!("{base}-{i}.vstudio"));
        if !path.exists() {
            return path;
        }
    }
    dir.join(format!("{base}-{}.vstudio", uuid::Uuid::new_v4().simple()))
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), std::io::Error> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension("vstudio.tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(&tmp, path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn relative_when_under_project_dir() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("vs-rel-{stamp}"));
        std::fs::create_dir_all(&dir).unwrap();
        let media = dir.join("clip.mp4");
        std::fs::write(&media, b"x").unwrap();
        let stored = relativize_media_path(&dir, &media);
        assert_eq!(stored, "clip.mp4");
        let resolved = resolve_media_path(&dir, &stored);
        assert_eq!(
            resolved.canonicalize().unwrap(),
            media.canonicalize().unwrap()
        );
        assert!(!media_missing(Some(&dir), &stored));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn absolute_when_outside_tree() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("vs-abs-{stamp}"));
        std::fs::create_dir_all(&dir).unwrap();
        let other = std::env::temp_dir().join(format!("vs-other-{stamp}.bin"));
        std::fs::write(&other, b"y").unwrap();
        let stored = relativize_media_path(&dir, &other);
        assert!(Path::new(&stored).is_absolute(), "{stored}");
        assert!(!media_missing(Some(&dir), &stored));
        let _ = std::fs::remove_file(&other);
        assert!(media_missing(Some(&dir), &stored));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn ensure_extension() {
        assert_eq!(
            ensure_vstudio_path(Path::new("/tmp/a.vstudio")),
            PathBuf::from("/tmp/a.vstudio")
        );
        assert_eq!(
            ensure_vstudio_path(Path::new("/tmp/a")),
            PathBuf::from("/tmp/a.vstudio")
        );
    }
}
