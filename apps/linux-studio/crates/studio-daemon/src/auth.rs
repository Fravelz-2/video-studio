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
        ensure_token_mode_0600(&path)?;
        return Ok(t);
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let token =
        uuid::Uuid::new_v4().simple().to_string() + &uuid::Uuid::new_v4().simple().to_string();
    fs::write(&path, format!("{token}\n")).map_err(|e| e.to_string())?;
    ensure_token_mode_0600(&path)?;
    eprintln!("token API escrito en {}", path.display());
    Ok(token)
}

fn ensure_token_mode_0600(path: &std::path::Path) -> Result<(), String> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
    }
    let _ = path;
    Ok(())
}

/// Constant-time equality for bearer tokens (same length required).
pub fn bearer_matches(header: &str, expected_token: &str) -> bool {
    let expected = format!("Bearer {expected_token}");
    ct_eq(header.as_bytes(), expected.as_bytes())
}

fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub fn parse_bind(raw: &str) -> Result<SocketAddr, String> {
    let addr: SocketAddr = raw
        .parse()
        .map_err(|e| format!("VIDEO_STUDIO_API_BIND inválido: {e}"))?;
    assert_loopback_addr(addr)?;
    Ok(addr)
}

pub fn assert_loopback_addr(addr: SocketAddr) -> Result<(), String> {
    if !addr.ip().is_loopback() {
        return Err("la API solo acepta bind loopback (127.0.0.1 / ::1)".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::{IpAddr, Ipv4Addr, SocketAddr};

    #[test]
    fn parse_bind_rejects_non_loopback() {
        assert!(parse_bind("0.0.0.0:9473").is_err());
        assert!(parse_bind("127.0.0.1:9473").is_ok());
    }

    #[test]
    fn assert_loopback_ok() {
        let a = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 9473);
        assert!(assert_loopback_addr(a).is_ok());
        let b = SocketAddr::new(IpAddr::V4(Ipv4Addr::UNSPECIFIED), 9473);
        assert!(assert_loopback_addr(b).is_err());
    }

    #[test]
    fn bearer_ct_eq() {
        assert!(bearer_matches("Bearer secret", "secret"));
        assert!(!bearer_matches("Bearer wrong", "secret"));
        assert!(!bearer_matches("Bearer secre", "secret"));
    }
}
