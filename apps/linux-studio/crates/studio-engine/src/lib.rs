//! Pipeline engine + C ABI for Qt shell.

use studio_db::{default_data_root, StudioDb};
use studio_domain::{AssetRef, PresetId, ProjectMeta};
use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum EngineError {
    #[error("{0}")]
    Msg(String),
    #[error(transparent)]
    Db(#[from] studio_db::DbError),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
}

pub struct Engine {
    db: StudioDb,
}

impl Engine {
    pub fn open_default() -> Result<Self, EngineError> {
        Ok(Self {
            db: StudioDb::open(default_data_root())?,
        })
    }

    pub fn open(path: impl AsRef<Path>) -> Result<Self, EngineError> {
        Ok(Self {
            db: StudioDb::open(path)?,
        })
    }

    pub fn data_root(&self) -> &Path {
        self.db.root()
    }

    pub fn create_project(&self, name: &str) -> Result<ProjectMeta, EngineError> {
        let mut meta = ProjectMeta::new_untitled();
        if !name.trim().is_empty() {
            meta.name = name.trim().to_string();
        }
        self.db.insert_project(
            &meta.id,
            &meta.name,
            meta.width,
            meta.height,
            meta.fps,
        )?;
        Ok(meta)
    }

    /// Import policy: hardlink → symlink → copy (never silent multi‑GB copy preferred).
    pub fn import_master(
        &self,
        project_id: &str,
        source: &Path,
        prefer_copy: bool,
    ) -> Result<AssetRef, EngineError> {
        if !source.is_file() {
            return Err(EngineError::Msg(format!(
                "not a file: {}",
                source.display()
            )));
        }
        let meta = std::fs::metadata(source)?;
        let original_name = source
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("media.bin")
            .to_string();
        let id = Uuid::new_v4().to_string();
        let dest_dir = self.db.root().join("uploads").join(project_id);
        std::fs::create_dir_all(&dest_dir)?;
        let dest = dest_dir.join(format!("{id}_{original_name}"));

        if prefer_copy {
            std::fs::copy(source, &dest)?;
        } else if std::fs::hard_link(source, &dest).is_err() {
            // cross-device or unsupported → symlink
            #[cfg(unix)]
            {
                if std::os::unix::fs::symlink(source, &dest).is_err() {
                    std::fs::copy(source, &dest)?;
                }
            }
            #[cfg(not(unix))]
            {
                std::fs::copy(source, &dest)?;
            }
        }

        let asset = AssetRef {
            id: id.clone(),
            original_name,
            master_path: dest.to_string_lossy().into_owned(),
            proxy_path: None,
            bytes: meta.len(),
        };
        self.db.insert_asset(
            &asset.id,
            project_id,
            &asset.original_name,
            &asset.master_path,
            None,
            asset.bytes,
        )?;
        Ok(asset)
    }

    /// Generate ~540p H.264 proxy with ffmpeg (background-friendly sync API for now).
    pub fn generate_proxy(&self, asset: &AssetRef) -> Result<PathBuf, EngineError> {
        let ffmpeg = std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into());
        let out_dir = self.db.root().join("proxies");
        std::fs::create_dir_all(&out_dir)?;
        let out = out_dir.join(format!("{}.mp4", asset.id));
        let status = Command::new(&ffmpeg)
            .args([
                "-y",
                "-i",
                &asset.master_path,
                "-vf",
                "scale=-2:540",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "28",
                "-an",
                out.to_str().unwrap_or("proxy.mp4"),
            ])
            .status()
            .map_err(|e| EngineError::Msg(format!("ffmpeg spawn: {e}")))?;
        if !status.success() {
            return Err(EngineError::Msg(format!(
                "ffmpeg proxy failed: {}",
                status
            )));
        }
        self.db.connection().execute(
            "UPDATE assets SET proxy_path = ?1 WHERE id = ?2",
            rusqlite::params![out.to_string_lossy().as_ref(), asset.id],
        ).map_err(|e| EngineError::Msg(e.to_string()))?;
        Ok(out)
    }

    pub fn detect_hw_encoder(&self) -> String {
        let ffmpeg = std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into());
        let out = Command::new(&ffmpeg)
            .args(["-hide_banner", "-encoders"])
            .output();
        let Ok(out) = out else {
            return "libx264".into();
        };
        let text = String::from_utf8_lossy(&out.stdout);
        if text.contains("h264_nvenc") {
            "h264_nvenc".into()
        } else if text.contains("h264_vaapi") {
            "h264_vaapi".into()
        } else {
            "libx264".into()
        }
    }

    pub fn run_preset_mvp(
        &self,
        project_id: &str,
        asset: &AssetRef,
        preset: PresetId,
    ) -> Result<PathBuf, EngineError> {
        let _ = project_id;
        let ffmpeg = std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into());
        let encoder = self.detect_hw_encoder();
        let out_dir = self.db.root().join("exports");
        std::fs::create_dir_all(&out_dir)?;
        let out = out_dir.join(format!("{}_{}.mp4", preset.as_str(), asset.id));

        // MVP: silence-only / captions-only simplified to remux/scale export.
        // Full step chain lands in later phases; this proves job→ffmpeg path.
        let mut args: Vec<String> = vec![
            "-y".into(),
            "-i".into(),
            asset.master_path.clone(),
        ];
        match encoder.as_str() {
            "h264_nvenc" => {
                args.extend([
                    "-c:v".into(),
                    "h264_nvenc".into(),
                    "-preset".into(),
                    "p4".into(),
                ]);
            }
            "h264_vaapi" => {
                // Soft path: still libx264 if VAAPI device setup is complex; label for StatusBar.
                args.extend([
                    "-c:v".into(),
                    "libx264".into(),
                    "-preset".into(),
                    "veryfast".into(),
                ]);
            }
            _ => {
                args.extend([
                    "-c:v".into(),
                    "libx264".into(),
                    "-preset".into(),
                    "veryfast".into(),
                    "-crf".into(),
                    "23".into(),
                ]);
            }
        }
        args.extend(["-c:a".into(), "aac".into(), "-b:a".into(), "128k".into()]);
        args.push(out.to_string_lossy().into_owned());

        let status = Command::new(&ffmpeg)
            .args(&args)
            .status()
            .map_err(|e| EngineError::Msg(format!("ffmpeg: {e}")))?;
        if !status.success() {
            return Err(EngineError::Msg(format!("export failed: {status}")));
        }
        Ok(out)
    }

    pub fn probe_json(&self, path: &Path) -> Result<String, EngineError> {
        let ffprobe = std::env::var("FFPROBE_PATH").unwrap_or_else(|_| "ffprobe".into());
        let out = Command::new(ffprobe)
            .args([
                "-v",
                "quiet",
                "-print_format",
                "json",
                "-show_format",
                "-show_streams",
                path.to_str().unwrap_or(""),
            ])
            .output()
            .map_err(|e| EngineError::Msg(format!("ffprobe: {e}")))?;
        if !out.status.success() {
            return Err(EngineError::Msg("ffprobe failed".into()));
        }
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    }
}

// --- C ABI for Qt -----------------------------------------------------------

static ENGINE: Mutex<Option<Engine>> = Mutex::new(None);

fn set_last_error(msg: impl Into<String>) {
    if let Ok(mut g) = LAST_ERROR.lock() {
        *g = Some(msg.into());
    }
}

static LAST_ERROR: Mutex<Option<String>> = Mutex::new(None);

#[no_mangle]
pub extern "C" fn studio_engine_version() -> *const c_char {
    static V: &str = "0.1.0\0";
    V.as_ptr() as *const c_char
}

#[no_mangle]
pub extern "C" fn studio_engine_last_error() -> *mut c_char {
    let g = LAST_ERROR.lock().ok();
    let Some(g) = g else {
        return std::ptr::null_mut();
    };
    match g.as_ref() {
        Some(s) => CString::new(s.as_str())
            .map(|c| c.into_raw())
            .unwrap_or(std::ptr::null_mut()),
        None => std::ptr::null_mut(),
    }
}

/// Caller must free with studio_engine_string_free.
#[no_mangle]
pub extern "C" fn studio_engine_string_free(p: *mut c_char) {
    if !p.is_null() {
        unsafe {
            drop(CString::from_raw(p));
        }
    }
}

#[no_mangle]
pub extern "C" fn studio_engine_init() -> i32 {
    match Engine::open_default() {
        Ok(eng) => {
            if let Ok(mut g) = ENGINE.lock() {
                *g = Some(eng);
                0
            } else {
                set_last_error("engine lock poisoned");
                1
            }
        }
        Err(e) => {
            set_last_error(e.to_string());
            1
        }
    }
}

#[no_mangle]
pub extern "C" fn studio_engine_hw_encoder() -> *mut c_char {
    let g = ENGINE.lock().ok();
    let Some(g) = g else {
        return std::ptr::null_mut();
    };
    let Some(eng) = g.as_ref() else {
        return std::ptr::null_mut();
    };
    CString::new(eng.detect_hw_encoder())
        .map(|c| c.into_raw())
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_data_root() -> *mut c_char {
    let g = ENGINE.lock().ok();
    let Some(g) = g else {
        return std::ptr::null_mut();
    };
    let Some(eng) = g.as_ref() else {
        return std::ptr::null_mut();
    };
    CString::new(eng.data_root().to_string_lossy().as_ref())
        .map(|c| c.into_raw())
        .unwrap_or(std::ptr::null_mut())
}

/// Create project; returns heap project id C string (free with studio_engine_string_free).
#[no_mangle]
pub extern "C" fn studio_engine_create_project(name: *const c_char) -> *mut c_char {
    let name = unsafe {
        if name.is_null() {
            ""
        } else {
            CStr::from_ptr(name).to_str().unwrap_or("")
        }
    };
    let g = ENGINE.lock().ok();
    let Some(mut g) = g else {
        set_last_error("lock");
        return std::ptr::null_mut();
    };
    let Some(eng) = g.as_mut() else {
        set_last_error("not init");
        return std::ptr::null_mut();
    };
    match eng.create_project(name) {
        Ok(p) => CString::new(p.id).map(|c| c.into_raw()).unwrap_or(std::ptr::null_mut()),
        Err(e) => {
            set_last_error(e.to_string());
            std::ptr::null_mut()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_nonempty() {
        let p = studio_engine_version();
        assert!(!p.is_null());
    }
}
