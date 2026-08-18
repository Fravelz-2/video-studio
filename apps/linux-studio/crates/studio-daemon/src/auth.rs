//! Token file and loopback bind.

use std::fs;
use std::net::SocketAddr;
use std::path::PathBuf;

pub fn config_dir() -> PathBuf {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config"))
        })
        .unwrap_or_else(|| PathBuf::from(".config"));
    base.join("video-studio")
}

pub fn token_path() -> PathBuf {
    if let Ok(p) = std::env::var("VIDEO_STUDIO_API_TOKEN_FILE") {
        if !p.is_empty() {
            return PathBuf::from(p);
        }
    }
    config_dir().join("api-token")
}

pub fn load_or_create_token() -> Result<String, String> {
    if let Ok(t) = std::env::var("VIDEO_STUDIO_API_TOKEN") {
        let t = t.trim().to_string();
        if !t.is_empty() {
            return Ok(t);
        }
    }
    let path = token_path();
    if path.is_file() {
        let t = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        let t = t.trim().to_string();
        if t.is_empty() {
            return Err(format!("token vacío: {}", path.display()));
        }
        return Ok(t);
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let token = uuid::Uuid::new_v4().simple().to_string() + &uuid::Uuid::new_v4().simple().to_string();
    fs::write(&path, format!("{token}\n")).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }
    eprintln!("token API escrito en {}", path.display());
    Ok(token)
}

pub fn parse_bind(raw: &str) -> Result<SocketAddr, String> {
    let addr: SocketAddr = raw
        .parse()
        .map_err(|e| format!("VIDEO_STUDIO_API_BIND inválido: {e}"))?;
    if !addr.ip().is_loopback() {
        return Err("la API solo acepta bind loopback (127.0.0.1 / ::1)".into());
    }
    Ok(addr)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_bind_rejects_non_loopback() {
        assert!(parse_bind("0.0.0.0:9473").is_err());
        assert!(parse_bind("127.0.0.1:9473").is_ok());
    }
}
