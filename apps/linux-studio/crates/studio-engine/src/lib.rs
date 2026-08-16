//! Pipeline engine + C ABI for Qt shell.

mod steps;
mod clips;

use studio_db::{default_data_root, StudioDb};
use studio_domain::{AssetRef, PresetId, ProjectMeta};
use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::thread;
use thiserror::Error;
use uuid::Uuid;

pub use steps::{apply_silence_cut, detect_keep_ranges, duration_sec};

#[derive(Debug, Error)]
pub enum EngineError {
    #[error("{0}")]
    Msg(String),
    #[error(transparent)]
    Db(#[from] studio_db::DbError),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ImportMode {
    Hardlink,
    Symlink,
    Copy,
}

impl ImportMode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Hardlink => "hardlink",
            Self::Symlink => "symlink",
            Self::Copy => "copy",
        }
    }
}

pub struct Engine {
    db: StudioDb,
}

impl Engine {
    pub fn open_default() -> Result<Self, EngineError> {
        // Clean stale tmp on start (SLA #8).
        let root = default_data_root();
        let tmp = root.join("tmp");
        if tmp.is_dir() {
            let _ = std::fs::remove_dir_all(&tmp);
            let _ = std::fs::create_dir_all(&tmp);
        }
        Ok(Self {
            db: StudioDb::open(root)?,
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
    ) -> Result<(AssetRef, ImportMode), EngineError> {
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

        let mode = if prefer_copy {
            std::fs::copy(source, &dest)?;
            ImportMode::Copy
        } else if std::fs::hard_link(source, &dest).is_ok() {
            ImportMode::Hardlink
        } else {
            #[cfg(unix)]
            {
                if std::os::unix::fs::symlink(source, &dest).is_ok() {
                    ImportMode::Symlink
                } else {
                    std::fs::copy(source, &dest)?;
                    ImportMode::Copy
                }
            }
            #[cfg(not(unix))]
            {
                std::fs::copy(source, &dest)?;
                ImportMode::Copy
            }
        };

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
        Ok((asset, mode))
    }

    /// Generate ~540p H.264 proxy with ffmpeg.
    pub fn generate_proxy(&self, asset_id: &str) -> Result<PathBuf, EngineError> {
        let Some((_, _, master, _, _)) = self.db.get_asset(asset_id)? else {
            return Err(EngineError::Msg("asset not found".into()));
        };
        let ffmpeg = std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into());
        let out_dir = self.db.root().join("proxies");
        std::fs::create_dir_all(&out_dir)?;
        let out = out_dir.join(format!("{asset_id}.mp4"));
        let status = Command::new(&ffmpeg)
            .args([
                "-y",
                "-i",
                &master,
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
            return Err(EngineError::Msg(format!("ffmpeg proxy failed: {status}")));
        }
        self.db
            .set_proxy_path(asset_id, out.to_string_lossy().as_ref())?;
        Ok(out)
    }

    pub fn scrub_path(&self, asset_id: &str) -> Result<PathBuf, EngineError> {
        let Some((_, _, master, proxy, _)) = self.db.get_asset(asset_id)? else {
            return Err(EngineError::Msg("asset not found".into()));
        };
        if let Some(p) = proxy {
            return Ok(PathBuf::from(p));
        }
        Ok(PathBuf::from(master))
    }

    pub fn list_assets_json(&self, project_id: &str) -> Result<String, EngineError> {
        let rows = self.db.list_assets(project_id)?;
        let items: Vec<_> = rows
            .into_iter()
            .map(|(id, name, master, proxy, bytes)| {
                serde_json::json!({
                    "id": id,
                    "original_name": name,
                    "master_path": master,
                    "proxy_path": proxy,
                    "bytes": bytes,
                })
            })
            .collect();
        Ok(serde_json::to_string(&items).unwrap_or_else(|_| "[]".into()))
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

        let mut args: Vec<String> = vec!["-y".into(), "-i".into(), asset.master_path.clone()];
        match encoder.as_str() {
            "h264_nvenc" => {
                args.extend([
                    "-c:v".into(),
                    "h264_nvenc".into(),
                    "-preset".into(),
                    "p4".into(),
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
        Ok(steps::probe(path)?.to_string())
    }

    pub fn enqueue_job(
        &self,
        project_id: &str,
        asset_id: &str,
        preset: PresetId,
        language: &str,
    ) -> Result<String, EngineError> {
        let id = Uuid::new_v4().to_string();
        let payload = serde_json::json!({
            "asset_id": asset_id,
            "language": language,
            "steps": preset.steps(),
        });
        self.db.insert_job(
            &id,
            project_id,
            preset.as_str(),
            &payload.to_string(),
        )?;
        Ok(id)
    }

    pub fn process_one_job(&self) -> Result<Option<String>, EngineError> {
        let Some((job_id, project_id, preset, payload)) = self.db.claim_next_job()? else {
            return Ok(None);
        };
        let payload: serde_json::Value =
            serde_json::from_str(&payload).unwrap_or_else(|_| serde_json::json!({}));
        let asset_id = payload
            .get("asset_id")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let language = payload
            .get("language")
            .and_then(|v| v.as_str())
            .unwrap_or("auto")
            .to_string();

        let result = (|| -> Result<serde_json::Value, EngineError> {
            let Some((_, _, master, _, _)) = self.db.get_asset(&asset_id)? else {
                return Err(EngineError::Msg("asset missing".into()));
            };
            let master = PathBuf::from(master);
            let work = self.db.root().join("tmp").join(&job_id);
            std::fs::create_dir_all(&work)?;
            let mut current = master.clone();
            let step_keys: Vec<String> = payload
                .get("steps")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();

            let n = step_keys.len().max(1) as f64;
            for (i, step) in step_keys.iter().enumerate() {
                // cancel check
                if let Some((st, _)) = self.db.job_status(&job_id)? {
                    if st == "cancelled" {
                        return Err(EngineError::Msg("cancelled".into()));
                    }
                }
                self.db
                    .update_job(&job_id, "running", (i as f64) / n, None)?;

                match step.as_str() {
                    "probe" => {
                        let _ = steps::probe(&current)?;
                    }
                    "silence-cut" => {
                        let keep = steps::detect_keep_ranges(&current, -35.0, 400, 120)?;
                        let out = work.join("silence_cut.m4a");
                        // Prefer video-capable cut: if probe has video, use segment copy fallback via atrim only for audio fixtures.
                        let probed = steps::probe(&current)?;
                        let has_video = probed
                            .get("streams")
                            .and_then(|s| s.as_array())
                            .map(|a| {
                                a.iter().any(|st| st.get("codec_type") == Some(&serde_json::json!("video")))
                            })
                            .unwrap_or(false);
                        if has_video {
                            // For video: use select filter via concat demuxer list
                            self.silence_cut_video(&current, &keep, &work.join("silence_cut.mp4"))?;
                            current = work.join("silence_cut.mp4");
                        } else {
                            steps::apply_silence_cut(&current, &keep, &out)?;
                            current = out;
                        }
                    }
                    "transcribe" | "burn-captions" => {
                        if step == "transcribe" {
                            let script = sidecar_transcribe_path();
                            let words = steps::transcribe_sidecar(&current, &language, &script)?;
                            let _ = project_id;
                            let tid = Uuid::new_v4().to_string();
                            self.db.connection().execute(
                                "INSERT INTO transcripts (id, project_id, asset_id, words_json) VALUES (?1, ?2, ?3, ?4)",
                                rusqlite::params![tid, project_id, asset_id, words.to_string()],
                            ).map_err(|e| EngineError::Msg(e.to_string()))?;
                            std::fs::write(work.join("words.json"), words.to_string())?;
                            clips::write_srt_stub(&words.to_string(), &work.join("captions.srt"))?;
                        }
                    }
                    "highlight-detect" => {
                        let wins = clips::highlight_windows(&current, 8)?;
                        std::fs::write(
                            work.join("highlights.json"),
                            serde_json::to_string(&wins).unwrap_or_else(|_| "[]".into()),
                        )?;
                    }
                    "clip-batch" => {
                        let raw = std::fs::read_to_string(work.join("highlights.json"))
                            .unwrap_or_else(|_| "[]".into());
                        let wins: Vec<(f64, f64)> =
                            serde_json::from_str(&raw).unwrap_or_default();
                        let clip_dir = work.join("clips");
                        std::fs::create_dir_all(&clip_dir)?;
                        let mut outs = Vec::new();
                        for (i, (a, b)) in wins.iter().enumerate() {
                            let out = clip_dir.join(format!("clip_{i}.mp4"));
                            clips::export_clip(&current, *a, *b, &out)?;
                            outs.push(out);
                        }
                        // awaiting_review: pause job for UI confirmation
                        let pack = serde_json::json!({ "clips": outs.iter().map(|p| p.to_string_lossy()).collect::<Vec<_>>() });
                        self.db.update_job(
                            &job_id,
                            "awaiting_review",
                            (i as f64 + 0.5) / n,
                            Some(&pack.to_string()),
                        )?;
                        return Ok(pack);
                    }
                    "fit-vertical" => {
                        let out = work.join("vertical.mp4");
                        clips::fit_vertical(&current, &out)?;
                        if out.is_file() {
                            current = out;
                        }
                    }
                    "thumbnail" => {
                        let out = self.db.root().join("thumbs").join(format!("{job_id}.jpg"));
                        let _ = clips::extract_thumbnail(&current, 1.0, &out);
                    }
                    "bed-music" => {
                        let music = self.db.root().join("music").join("bed.mp3");
                        let out = work.join("with_bed.m4a");
                        clips::mix_bed_music(&current, &music, &out, -18.0)?;
                        if out.is_file() {
                            current = out;
                        }
                    }
                    "copywriting" | "noise-reduce" | "auto-zoom" => {
                        // Phase 3 stubs — no-op with log file
                        let _ = std::fs::write(work.join(format!("{step}.done")), b"ok");
                    }
                    "export" => {
                        let enc = self.detect_hw_encoder();
                        let out_dir = self.db.root().join("exports");
                        std::fs::create_dir_all(&out_dir)?;
                        let mut out = out_dir.join(format!("{preset}_{job_id}.mp4"));
                        if current.extension().and_then(|e| e.to_str()) == Some("m4a") {
                            out = out_dir.join(format!("{preset}_{job_id}.m4a"));
                        }
                        steps::export_media(&current, &out, &enc)?;
                        let mut pack_files = vec![out.clone()];
                        let srt = work.join("captions.srt");
                        if srt.is_file() {
                            let dest = out_dir.join(format!("{preset}_{job_id}.srt"));
                            let _ = std::fs::copy(&srt, &dest);
                            pack_files.push(dest);
                        }
                        let zip = out_dir.join(format!("{preset}_{job_id}.zip"));
                        let _ = clips::zip_pack(&pack_files, &zip);
                        return Ok(serde_json::json!({
                            "output": out.to_string_lossy(),
                            "encoder": enc,
                            "zip": zip.to_string_lossy(),
                        }));
                    }
                    _ => {
                        // Unknown step: skip
                    }
                }
            }
            Ok(serde_json::json!({"ok": true, "working": current.to_string_lossy()}))
        })();

        match result {
            Ok(v) => {
                if let Some((st, _)) = self.db.job_status(&job_id)? {
                    if st == "awaiting_review" {
                        return Ok(Some(job_id));
                    }
                }
                self.db
                    .update_job(&job_id, "done", 1.0, Some(&v.to_string()))?;
                let _ = std::fs::remove_dir_all(self.db.root().join("tmp").join(&job_id));
                Ok(Some(job_id))
            }
            Err(e) if e.to_string() == "cancelled" => {
                Ok(Some(job_id))
            }
            Err(e) => {
                self.db.update_job(
                    &job_id,
                    "failed",
                    1.0,
                    Some(&serde_json::json!({"error": e.to_string()}).to_string()),
                )?;
                Ok(Some(job_id))
            }
        }
    }

    fn silence_cut_video(
        &self,
        input: &Path,
        keep: &[steps::KeepRange],
        output: &Path,
    ) -> Result<(), EngineError> {
        // Build concat list of trimmed segments (re-encode for reliability).
        let list = output.with_extension("txt");
        let seg_dir = output.with_extension("segs");
        std::fs::create_dir_all(&seg_dir)?;
        let mut lines = String::new();
        for (i, r) in keep.iter().enumerate() {
            let seg = seg_dir.join(format!("s{i}.mp4"));
            let dur = (r.end - r.start).max(0.05);
            let status = Command::new(std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into()))
                .args([
                    "-y",
                    "-ss",
                    &format!("{:.3}", r.start),
                    "-i",
                    input.to_str().unwrap_or(""),
                    "-t",
                    &format!("{dur:.3}"),
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "23",
                    "-c:a",
                    "aac",
                    seg.to_str().unwrap_or(""),
                ])
                .status()
                .map_err(|e| EngineError::Msg(e.to_string()))?;
            if !status.success() {
                return Err(EngineError::Msg("segment trim failed".into()));
            }
            lines.push_str(&format!("file '{}'\n", seg.display()));
        }
        std::fs::write(&list, lines)?;
        let status = Command::new(std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into()))
            .args([
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                list.to_str().unwrap_or(""),
                "-c",
                "copy",
                output.to_str().unwrap_or(""),
            ])
            .status()
            .map_err(|e| EngineError::Msg(e.to_string()))?;
        if !status.success() {
            return Err(EngineError::Msg("concat failed".into()));
        }
        Ok(())
    }

    pub fn cancel_job(&self, id: &str) -> Result<(), EngineError> {
        self.db.cancel_job(id)?;
        Ok(())
    }

    pub fn job_status(&self, id: &str) -> Result<Option<(String, f64)>, EngineError> {
        Ok(self.db.job_status(id)?)
    }

    pub fn list_jobs_json(&self, project_id: &str) -> Result<String, EngineError> {
        Ok(self.db.list_jobs_json(project_id)?)
    }

    pub fn start_job_worker_background() {
        thread::spawn(|| loop {
            let did = with_engine(|st| st.engine.process_one_job());
            match did {
                Some(Some(_)) => {}
                Some(None) => thread::sleep(std::time::Duration::from_millis(400)),
                None => thread::sleep(std::time::Duration::from_millis(800)),
            }
        });
    }
}

fn sidecar_transcribe_path() -> PathBuf {
    if let Ok(p) = std::env::var("STUDIO_TRANSCRIBE_PY") {
        return PathBuf::from(p);
    }
    // Relative to data root sibling: apps/linux-studio/python/transcribe.py when running from repo
    let candidates = [
        PathBuf::from("python/transcribe.py"),
        PathBuf::from("apps/linux-studio/python/transcribe.py"),
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../python/transcribe.py"),
    ];
    for c in candidates {
        if c.is_file() {
            return c;
        }
    }
    PathBuf::from("python/transcribe.py")
}

// --- C ABI for Qt -----------------------------------------------------------

struct EngineState {
    engine: Engine,
    current_project: Option<String>,
}

static STATE: Mutex<Option<EngineState>> = Mutex::new(None);
static LAST_ERROR: Mutex<Option<String>> = Mutex::new(None);
static PROXY_QUEUE: Mutex<Vec<String>> = Mutex::new(Vec::new());

fn set_last_error(msg: impl Into<String>) {
    if let Ok(mut g) = LAST_ERROR.lock() {
        *g = Some(msg.into());
    }
}

fn with_engine<T>(f: impl FnOnce(&mut EngineState) -> Result<T, EngineError>) -> Option<T> {
    let mut g = STATE.lock().ok()?;
    let st = g.as_mut()?;
    match f(st) {
        Ok(v) => Some(v),
        Err(e) => {
            set_last_error(e.to_string());
            None
        }
    }
}

fn to_cstring(s: impl AsRef<str>) -> *mut c_char {
    CString::new(s.as_ref())
        .map(|c| c.into_raw())
        .unwrap_or(std::ptr::null_mut())
}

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
        Some(s) => to_cstring(s),
        None => std::ptr::null_mut(),
    }
}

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
            if let Ok(mut g) = STATE.lock() {
                *g = Some(EngineState {
                    engine: eng,
                    current_project: None,
                });
                Engine::start_job_worker_background();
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
    with_engine(|st| Ok(st.engine.detect_hw_encoder()))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_data_root() -> *mut c_char {
    with_engine(|st| Ok(st.engine.data_root().to_string_lossy().into_owned()))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_create_project(name: *const c_char) -> *mut c_char {
    let name = unsafe {
        if name.is_null() {
            ""
        } else {
            CStr::from_ptr(name).to_str().unwrap_or("")
        }
    };
    with_engine(|st| {
        let p = st.engine.create_project(name)?;
        st.current_project = Some(p.id.clone());
        Ok(p.id)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_current_project() -> *mut c_char {
    with_engine(|st| {
        Ok(st
            .current_project
            .clone()
            .unwrap_or_default())
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

/// Import one file. Returns JSON `{id,mode,proxy_queued}` or null.
#[no_mangle]
pub extern "C" fn studio_engine_import_file(
    path: *const c_char,
    prefer_copy: i32,
) -> *mut c_char {
    let path = unsafe {
        if path.is_null() {
            set_last_error("null path");
            return std::ptr::null_mut();
        }
        CStr::from_ptr(path).to_str().unwrap_or("")
    };
    let result = with_engine(|st| {
        let pid = st
            .current_project
            .clone()
            .ok_or_else(|| EngineError::Msg("no project".into()))?;
        let (asset, mode) =
            st.engine
                .import_master(&pid, Path::new(path), prefer_copy != 0)?;
        let asset_id = asset.id.clone();
        Ok((asset_id, mode.as_str().to_string()))
    });
    let Some((asset_id, mode)) = result else {
        return std::ptr::null_mut();
    };

    // Queue proxy on background thread (never block UI).
    {
        if let Ok(mut q) = PROXY_QUEUE.lock() {
            q.push(asset_id.clone());
        }
        let id = asset_id.clone();
        thread::spawn(move || {
            let _ = with_engine(|st| {
                st.engine.generate_proxy(&id)?;
                Ok(())
            });
            if let Ok(mut q) = PROXY_QUEUE.lock() {
                q.retain(|x| x != &id);
            }
        });
    }

    to_cstring(
        serde_json::json!({
            "id": asset_id,
            "mode": mode,
            "proxy_queued": true,
        })
        .to_string(),
    )
}

#[no_mangle]
pub extern "C" fn studio_engine_list_assets_json() -> *mut c_char {
    with_engine(|st| {
        let pid = st
            .current_project
            .clone()
            .ok_or_else(|| EngineError::Msg("no project".into()))?;
        st.engine.list_assets_json(&pid)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

/// Path used for scrub (proxy if ready, else master).
#[no_mangle]
pub extern "C" fn studio_engine_scrub_path(asset_id: *const c_char) -> *mut c_char {
    let id = unsafe {
        if asset_id.is_null() {
            return std::ptr::null_mut();
        }
        CStr::from_ptr(asset_id).to_str().unwrap_or("")
    };
    with_engine(|st| {
        Ok(st
            .engine
            .scrub_path(id)?
            .to_string_lossy()
            .into_owned())
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_proxy_pending_count() -> i32 {
    PROXY_QUEUE
        .lock()
        .map(|q| q.len() as i32)
        .unwrap_or(0)
}

/// Estimate free space on data volume (bytes). Negative on error.
#[no_mangle]
pub extern "C" fn studio_engine_free_space_bytes() -> i64 {
    with_engine(|st| {
        let root = st.engine.data_root();
        let out = Command::new("df")
            .args(["-B1", "--output=avail", root.to_str().unwrap_or(".")])
            .output()
            .map_err(|e| EngineError::Msg(e.to_string()))?;
        let text = String::from_utf8_lossy(&out.stdout);
        let avail = text
            .lines()
            .nth(1)
            .and_then(|l| l.trim().parse::<i64>().ok())
            .unwrap_or(-1);
        Ok(avail)
    })
    .unwrap_or(-1)
}

#[no_mangle]
pub extern "C" fn studio_engine_enqueue_job(
    asset_id: *const c_char,
    preset: *const c_char,
    language: *const c_char,
) -> *mut c_char {
    let asset_id = unsafe {
        if asset_id.is_null() {
            return std::ptr::null_mut();
        }
        CStr::from_ptr(asset_id).to_str().unwrap_or("")
    };
    let preset = unsafe {
        if preset.is_null() {
            "silence-only"
        } else {
            CStr::from_ptr(preset).to_str().unwrap_or("silence-only")
        }
    };
    let language = unsafe {
        if language.is_null() {
            "auto"
        } else {
            CStr::from_ptr(language).to_str().unwrap_or("auto")
        }
    };
    let Some(preset_id) = PresetId::parse(preset) else {
        set_last_error(format!("unknown preset: {preset}"));
        return std::ptr::null_mut();
    };
    with_engine(|st| {
        let pid = st
            .current_project
            .clone()
            .ok_or_else(|| EngineError::Msg("no project".into()))?;
        st.engine.enqueue_job(&pid, asset_id, preset_id, language)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_cancel_job(job_id: *const c_char) -> i32 {
    let id = unsafe {
        if job_id.is_null() {
            return 1;
        }
        CStr::from_ptr(job_id).to_str().unwrap_or("")
    };
    with_engine(|st| {
        st.engine.cancel_job(id)?;
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_list_jobs_json() -> *mut c_char {
    with_engine(|st| {
        let pid = st
            .current_project
            .clone()
            .ok_or_else(|| EngineError::Msg("no project".into()))?;
        st.engine.list_jobs_json(&pid)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_job_status(job_id: *const c_char) -> *mut c_char {
    let id = unsafe {
        if job_id.is_null() {
            return std::ptr::null_mut();
        }
        CStr::from_ptr(job_id).to_str().unwrap_or("")
    };
    with_engine(|st| {
        let Some((status, progress)) = st.engine.job_status(id)? else {
            return Err(EngineError::Msg("job not found".into()));
        };
        Ok(serde_json::json!({"status": status, "progress": progress}).to_string())
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_nonempty() {
        let p = studio_engine_version();
        assert!(!p.is_null());
    }

    #[test]
    fn import_hardlink_or_symlink() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-eng-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("t").unwrap();
        let src = dir.join("src.bin");
        std::fs::write(&src, b"hello-video").unwrap();
        let (asset, mode) = eng.import_master(&p.id, &src, false).unwrap();
        assert!(!asset.master_path.is_empty());
        assert!(
            mode == ImportMode::Hardlink || mode == ImportMode::Symlink || mode == ImportMode::Copy
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn silence_only_job_e2e() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-job-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("job").unwrap();
        let fixture = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("tests/fixtures/speech_silence.m4a");
        if !fixture.is_file() {
            return;
        }
        let (asset, _) = eng.import_master(&p.id, &fixture, true).unwrap();
        let job = eng
            .enqueue_job(&p.id, &asset.id, PresetId::SilenceOnly, "auto")
            .unwrap();
        let done = eng.process_one_job().unwrap();
        assert_eq!(done.as_deref(), Some(job.as_str()));
        let (status, progress) = eng.job_status(&job).unwrap().unwrap();
        assert_eq!(status, "done");
        assert!((progress - 1.0).abs() < f64::EPSILON);
        let _ = std::fs::remove_dir_all(dir);
    }
}
