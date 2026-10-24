//! Copy a finished file into `canales/<canal>/projects/<slug>/exports/`.

use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone)]
pub struct Channel {
    pub slug: String,
    pub brand: String,
    pub path: PathBuf,
    pub note: Option<String>,
}

pub fn load_channels(agent_dir: &Path) -> Result<Vec<Channel>, String> {
    let raw = fs::read_to_string(agent_dir.join("channels.json"))
        .map_err(|e| format!("channels.json: {e}"))?;
    let v: Value = serde_json::from_str(&raw).map_err(|e| format!("channels.json: {e}"))?;
    let Some(items) = v.get("channels").and_then(Value::as_array) else {
        return Err("channels.json: missing channels".into());
    };
    let mut out = Vec::with_capacity(items.len());
    for item in items {
        let slug = req_str(item, "slug")?;
        let brand = req_str(item, "brand")?;
        let path = req_str(item, "path")?;
        if !valid_slug(slug) {
            return Err(format!("invalid channel slug {slug}"));
        }
        out.push(Channel {
            slug: slug.to_string(),
            brand: brand.to_string(),
            path: PathBuf::from(path),
            note: item.get("note").and_then(Value::as_str).map(str::to_string),
        });
    }
    Ok(out)
}

pub fn deliver(
    agent_dir: &Path,
    channel: &str,
    slug: &str,
    media: &Path,
) -> Result<PathBuf, String> {
    if !valid_slug(channel) {
        return Err(format!("invalid channel {channel}"));
    }
    if !valid_slug(slug) {
        return Err(format!("invalid project slug {slug}"));
    }
    if !media.is_file() {
        return Err(format!("missing {}", media.display()));
    }
    let file_name = media
        .file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty() && !s.contains('/') && !s.contains('\\'))
        .ok_or_else(|| "media file name is empty".to_string())?;
    let channels = load_channels(agent_dir)?;
    let ch = channels
        .into_iter()
        .find(|c| c.slug == channel)
        .ok_or_else(|| format!("unknown channel {channel}"))?;
    if !ch.path.is_dir() {
        return Err(format!("channel folder missing: {}", ch.path.display()));
    }
    let channel_root = ch
        .path
        .canonicalize()
        .map_err(|e| format!("channel path: {e}"))?;
    let project = ensure_project(&channel_root, slug)?;
    let dest = project.join("exports").join(file_name);
    let dest_canon_parent = dest
        .parent()
        .ok_or_else(|| "exports path".to_string())?
        .canonicalize()
        .map_err(|e| format!("exports: {e}"))?;
    if !dest_canon_parent.starts_with(&channel_root) {
        return Err("refusing to write outside the channel".into());
    }
    fs::copy(media, &dest).map_err(|e| format!("copy: {e}"))?;
    patch_notes(&project.join("notes.md"), file_name)?;
    Ok(dest)
}

fn req_str<'a>(item: &'a Value, key: &str) -> Result<&'a str, String> {
    item.get(key)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| format!("channels.json: missing {key}"))
}

pub fn valid_slug(slug: &str) -> bool {
    let mut chars = slug.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    if !first.is_ascii_lowercase() && !first.is_ascii_digit() {
        return false;
    }
    slug.chars()
        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !slug.ends_with('-')
        && !slug.contains("--")
}

fn ensure_project(channel_path: &Path, slug: &str) -> Result<PathBuf, String> {
    let dest = channel_path.join("projects").join(slug);
    if dest.exists() {
        for name in ["raw", "edit", "exports"] {
            fs::create_dir_all(dest.join(name)).map_err(|e| format!("mkdir: {e}"))?;
        }
        return Ok(dest);
    }
    let template = channel_path.join("projects").join("_template");
    if template.is_dir() {
        copy_dir(&template, &dest)?;
    } else {
        for name in ["raw", "edit", "exports"] {
            fs::create_dir_all(dest.join(name)).map_err(|e| format!("mkdir: {e}"))?;
        }
        fs::write(
            dest.join("notes.md"),
            "# Notas del proyecto\n\n- Estado: borrador\n",
        )
        .map_err(|e| format!("notes: {e}"))?;
    }
    Ok(dest)
}

fn copy_dir(src: &Path, dest: &Path) -> Result<(), String> {
    fs::create_dir_all(dest).map_err(|e| format!("mkdir: {e}"))?;
    for ent in fs::read_dir(src).map_err(|e| format!("read_dir: {e}"))? {
        let ent = ent.map_err(|e| format!("read_dir: {e}"))?;
        let to = dest.join(ent.file_name());
        if ent.path().is_dir() {
            copy_dir(&ent.path(), &to)?;
        } else {
            fs::copy(ent.path(), &to).map_err(|e| format!("copy: {e}"))?;
        }
    }
    Ok(())
}

fn patch_notes(notes: &Path, media_name: &str) -> Result<(), String> {
    let mut text = if notes.is_file() {
        fs::read_to_string(notes).map_err(|e| format!("notes: {e}"))?
    } else {
        "# proyecto\n\n- Estado: borrador\n".to_string()
    };
    if text.contains("Estado:") {
        let mut lines = Vec::new();
        for line in text.split_inclusive('\n') {
            let trimmed = line.trim();
            if trimmed.starts_with("- Estado:") || trimmed.starts_with("Estado:") {
                lines.push("- Estado: **exportado** (corte agente)\n".to_string());
            } else {
                lines.push(line.to_string());
            }
        }
        text = lines.concat();
        if !text.ends_with('\n') {
            text.push('\n');
        }
    } else {
        text.push_str("\n- Estado: **exportado** (corte agente)\n");
    }
    let marker = format!("exports/{media_name}");
    if !text.contains(&marker) {
        text.push_str(&format!("\n- Export agente: `{marker}`\n"));
    }
    fs::write(notes, text).map_err(|e| format!("notes: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deliver_copies_into_channel_exports() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("studio-mcp-deliver-{stamp}"));
        let channel = root.join("canales").join("demo");
        fs::create_dir_all(channel.join("projects").join("_template").join("exports")).unwrap();
        fs::write(
            channel.join("projects").join("_template").join("notes.md"),
            "- Estado: borrador\n",
        )
        .unwrap();
        let agent = root.join("agent");
        fs::create_dir_all(&agent).unwrap();
        let catalog = serde_json::json!({
            "channels": [{
                "slug": "demo",
                "brand": "Demo",
                "path": channel,
            }]
        });
        fs::write(agent.join("channels.json"), catalog.to_string()).unwrap();
        let src = root.join("corte.mp4");
        fs::write(&src, b"mp4").unwrap();
        let dest = deliver(&agent, "demo", "mi-short", &src).unwrap();
        assert_eq!(
            dest,
            channel
                .join("projects")
                .join("mi-short")
                .join("exports")
                .join("corte.mp4")
        );
        assert_eq!(fs::read(&dest).unwrap(), b"mp4");
        let notes =
            fs::read_to_string(channel.join("projects").join("mi-short").join("notes.md")).unwrap();
        assert!(notes.contains("exportado"));
        assert!(notes.contains("exports/corte.mp4"));
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn rejects_unknown_channel_and_dotdot_slug() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("studio-mcp-deliver-bad-{stamp}"));
        let agent = root.join("agent");
        fs::create_dir_all(&agent).unwrap();
        fs::write(agent.join("channels.json"), r#"{"channels":[]}"#).unwrap();
        let src = root.join("a.mp4");
        fs::write(&src, b"x").unwrap();
        assert!(deliver(&agent, "nope", "ok", &src).is_err());
        assert!(deliver(&agent, "demo", "../x", &src).is_err());
        let _ = fs::remove_dir_all(root);
    }
}
