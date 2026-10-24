//! Briefs and channel notes that used to live in video-agent.

use std::fs;
use std::path::{Path, PathBuf};

const MAX_BYTES: u64 = 256 * 1024;

pub fn list_texts(agent_dir: &Path) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    collect(&agent_dir.join("channels"), agent_dir, &mut out)?;
    collect(&agent_dir.join("briefs"), agent_dir, &mut out)?;
    out.sort();
    Ok(out)
}

pub fn read_text(agent_dir: &Path, rel: &str) -> Result<String, String> {
    let path = safe_child(agent_dir, rel)?;
    let meta = fs::metadata(&path).map_err(|e| format!("{rel}: {e}"))?;
    if !meta.is_file() {
        return Err(format!("{rel} is not a file"));
    }
    if meta.len() > MAX_BYTES {
        return Err(format!("{rel} is larger than {MAX_BYTES} bytes"));
    }
    fs::read_to_string(&path).map_err(|e| format!("{rel}: {e}"))
}

fn collect(dir: &Path, root: &Path, out: &mut Vec<String>) -> Result<(), String> {
    if !dir.is_dir() {
        return Ok(());
    }
    let mut stack = vec![dir.to_path_buf()];
    while let Some(current) = stack.pop() {
        for ent in fs::read_dir(&current).map_err(|e| format!("read_dir: {e}"))? {
            let ent = ent.map_err(|e| format!("read_dir: {e}"))?;
            let path = ent.path();
            if path.is_dir() {
                stack.push(path);
                continue;
            }
            if !is_text(&path) {
                continue;
            }
            if let Ok(rel) = path.strip_prefix(root) {
                out.push(rel.to_string_lossy().replace('\\', "/"));
            }
        }
    }
    Ok(())
}

fn is_text(path: &Path) -> bool {
    matches!(
        path.extension().and_then(|e| e.to_str()),
        Some("md" | "yaml" | "yml" | "json" | "ass" | "txt")
    )
}

fn safe_child(root: &Path, rel: &str) -> Result<PathBuf, String> {
    if rel.is_empty()
        || rel.starts_with('/')
        || rel
            .split(['/', '\\'])
            .any(|p| p.is_empty() || p == "." || p == "..")
    {
        return Err("invalid relative path".into());
    }
    let root = root.canonicalize().map_err(|e| format!("agent dir: {e}"))?;
    let joined = root.join(rel);
    let canon = joined.canonicalize().map_err(|e| format!("{rel}: {e}"))?;
    if !canon.starts_with(&root) {
        return Err("invalid relative path".into());
    }
    Ok(canon)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_and_reads_brief_not_parent() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("studio-mcp-cat-{stamp}"));
        fs::create_dir_all(root.join("briefs")).unwrap();
        fs::write(root.join("briefs").join("hola.md"), "hola\n").unwrap();
        let listed = list_texts(&root).unwrap();
        assert_eq!(listed, vec!["briefs/hola.md".to_string()]);
        assert_eq!(read_text(&root, "briefs/hola.md").unwrap(), "hola\n");
        assert!(read_text(&root, "../hola.md").is_err());
        let _ = fs::remove_dir_all(root);
    }
}
