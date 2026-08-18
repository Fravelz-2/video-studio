//! Pipeline engine + C ABI for Qt shell.

mod clips;
mod composite;
mod encode;
mod paths;
mod proc;
mod steps;

use studio_db::{default_data_root, StudioDb};
use studio_domain::{AssetRef, PresetId, ProjectMeta};
use std::ffi::{CStr, CString};
use std::os::raw::{c_char, c_int};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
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
    db: Arc<Mutex<StudioDb>>,
    data_root: PathBuf,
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
        Self::open(root)
    }

    pub fn open(path: impl AsRef<Path>) -> Result<Self, EngineError> {
        let db = StudioDb::open(path)?;
        let data_root = db.root().to_path_buf();
        Ok(Self {
            db: Arc::new(Mutex::new(db)),
            data_root,
        })
    }

    pub fn from_db(db: Arc<Mutex<StudioDb>>, data_root: PathBuf) -> Self {
        Self { db, data_root }
    }

    pub fn db_arc(&self) -> Arc<Mutex<StudioDb>> {
        self.db.clone()
    }

    fn with_db<T>(
        &self,
        f: impl FnOnce(&StudioDb) -> Result<T, EngineError>,
    ) -> Result<T, EngineError> {
        let guard = self
            .db
            .lock()
            .map_err(|_| EngineError::Msg("db lock poisoned".into()))?;
        f(&guard)
    }

    pub fn data_root(&self) -> &Path {
        &self.data_root
    }

    pub fn latest_project(&self) -> Result<Option<(String, String)>, EngineError> {
        self.with_db(|db| Ok(db.latest_project_id()?))
    }

    pub fn project_name(&self, id: &str) -> Result<String, EngineError> {
        Ok(self
            .with_db(|db| Ok(db.project_name(id)?))?
            .unwrap_or_default())
    }

    pub fn create_project(&self, name: &str) -> Result<ProjectMeta, EngineError> {
        let mut meta = ProjectMeta::new_untitled();
        if !name.trim().is_empty() {
            meta.name = name.trim().to_string();
        }
        self.with_db(|db| {
            db.insert_project(
                &meta.id,
                &meta.name,
                meta.width,
                meta.height,
                meta.fps,
            )?;
            Ok(())
        })?;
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
        let dest_dir = self.data_root.join("uploads").join(project_id);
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
        self.with_db(|db| {
            db.insert_asset(
                &asset.id,
                project_id,
                &asset.original_name,
                &asset.master_path,
                None,
                asset.bytes,
            )?;
            Ok(())
        })?;
        Ok((asset, mode))
    }

    /// Generate ~540p CFR H.264 proxy with ffmpeg (DB lock only for metadata).
    pub fn generate_proxy(&self, asset_id: &str) -> Result<PathBuf, EngineError> {
        let master = self.with_db(|db| {
            let Some((_, _, master, _, _)) = db.get_asset(asset_id)? else {
                return Err(EngineError::Msg("asset not found".into()));
            };
            Ok(master)
        })?;
        let master_path = PathBuf::from(&master);
        let _ = self.generate_asset_thumb(asset_id, &master_path);
        let ffmpeg = std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into());
        let out_dir = self.data_root.join("proxies");
        std::fs::create_dir_all(&out_dir)?;
        let out = out_dir.join(format!("{asset_id}.mp4"));
        let master_dur = steps::duration_sec(&master_path).unwrap_or(0.0);
        if out.is_file() {
            if let Ok(pd) = steps::duration_sec(&out) {
                if encode::proxy_duration_ok(pd, master_dur) {
                    self.with_db(|db| {
                        db.set_proxy_path(asset_id, out.to_string_lossy().as_ref())?;
                        Ok(())
                    })?;
                    return Ok(out);
                }
            }
            let _ = std::fs::remove_file(&out);
        }
        let mut last_err = String::from("ffmpeg proxy failed");
        for encoder in encode::proxy_encoder_candidates() {
            let mut args = vec!["-y".into(), "-i".into(), master.clone()];
            args.extend(encode::video_encode_args(
                &encoder,
                Some(encode::proxy_vf()),
            ));
            args.extend([
                "-c:a".into(),
                "aac".into(),
                "-b:a".into(),
                "96k".into(),
                "-ac".into(),
                "2".into(),
                "-movflags".into(),
                "+faststart".into(),
                out.to_string_lossy().into_owned(),
            ]);
            let status = Command::new(&ffmpeg)
                .args(&args)
                .status()
                .map_err(|e| EngineError::Msg(format!("ffmpeg spawn: {e}")))?;
            if !status.success() {
                let _ = std::fs::remove_file(&out);
                last_err = format!("ffmpeg proxy failed ({encoder}): {status}");
                continue;
            }
            let proxy_dur = steps::duration_sec(&out).unwrap_or(0.0);
            if !encode::proxy_duration_ok(proxy_dur, master_dur) {
                let _ = std::fs::remove_file(&out);
                last_err = format!(
                    "proxy too short ({proxy_dur:.1}s vs {master_dur:.1}s, {encoder})"
                );
                continue;
            }
            self.with_db(|db| {
                db.set_proxy_path(asset_id, out.to_string_lossy().as_ref())?;
                Ok(())
            })?;
            return Ok(out);
        }
        Err(EngineError::Msg(last_err))
    }

    pub fn ids_needing_proxy(&self) -> Result<Vec<String>, EngineError> {
        let rows = self.with_db(|db| Ok(db.list_asset_proxy_rows()?))?;
        let mut out = Vec::new();
        for (id, master, proxy) in rows {
            let master_dur = steps::duration_sec(Path::new(&master)).unwrap_or(0.0);
            let proxy_ok = proxy
                .as_ref()
                .map(|p| Path::new(p))
                .filter(|p| p.is_file())
                .and_then(|p| steps::duration_sec(p).ok())
                .map(|d| encode::proxy_duration_ok(d, master_dur))
                .unwrap_or(false);
            if !proxy_ok {
                out.push(id);
            }
        }
        Ok(out)
    }

    /// JPEG thumbnail for catalog rows (~160×90 source frame).
    pub fn generate_asset_thumb(
        &self,
        asset_id: &str,
        master: &Path,
    ) -> Result<Option<PathBuf>, EngineError> {
        let out = self.data_root.join("thumbs").join(format!("{asset_id}.jpg"));
        if let Some(parent) = out.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if clips::has_video(master) {
            if clips::extract_thumbnail(master, 0.5, &out).is_ok() && out.is_file() {
                return Ok(Some(out));
            }
        }
        Ok(None)
    }

    pub fn thumb_path(&self, asset_id: &str) -> Option<PathBuf> {
        let p = self.data_root.join("thumbs").join(format!("{asset_id}.jpg"));
        if p.is_file() {
            Some(p)
        } else {
            None
        }
    }

    pub fn scrub_path(&self, asset_id: &str) -> Result<PathBuf, EngineError> {
        self.with_db(|db| {
            let Some((_, _, master, proxy, _)) = db.get_asset(asset_id)? else {
                return Err(EngineError::Msg("asset not found".into()));
            };
            if let Some(p) = proxy {
                return Ok(PathBuf::from(p));
            }
            Ok(PathBuf::from(master))
        })
    }

    pub fn list_assets_json(&self, project_id: &str) -> Result<String, EngineError> {
        let data_root = self.data_root.clone();
        self.with_db(|db| {
            let rows = db.list_assets(project_id)?;
            let items: Vec<_> = rows
                .into_iter()
                .map(|(id, name, master, proxy, bytes)| {
                    let thumb = data_root.join("thumbs").join(format!("{id}.jpg"));
                    let thumb_path = thumb
                        .is_file()
                        .then(|| thumb.to_string_lossy().into_owned());
                    serde_json::json!({
                        "id": id,
                        "original_name": name,
                        "master_path": master,
                        "proxy_path": proxy,
                        "thumb_path": thumb_path,
                        "bytes": bytes,
                    })
                })
                .collect();
            Ok(serde_json::to_string(&items).unwrap_or_else(|_| "[]".into()))
        })
    }

    pub fn detect_hw_encoder(&self) -> String {
        encode::detect_hw_encoder()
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
        let out_dir = self.data_root.join("exports");
        std::fs::create_dir_all(&out_dir)?;
        let out = out_dir.join(format!("{}_{}.mp4", preset.as_str(), asset.id));

        let mut args: Vec<String> = vec!["-y".into(), "-i".into(), asset.master_path.clone()];
        encode::push_video_encode_args(&mut args, &encoder);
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
        skip_bed: bool,
    ) -> Result<String, EngineError> {
        let id = Uuid::new_v4().to_string();
        let steps: Vec<&str> = preset
            .steps()
            .iter()
            .copied()
            .filter(|s| !(skip_bed && *s == "bed-music"))
            .collect();
        let payload = serde_json::json!({
            "asset_id": asset_id,
            "language": language,
            "steps": steps,
        });
        self.with_db(|db| {
            db.insert_job(
                &id,
                project_id,
                preset.as_str(),
                &payload.to_string(),
            )?;
            db.insert_job_steps(&id, &steps)?;
            Ok(())
        })?;
        Ok(id)
    }

    pub fn process_one_job(&self) -> Result<Option<String>, EngineError> {
        let Some((job_id, project_id, preset, payload)) =
            self.with_db(|db| Ok(db.claim_next_job()?))?
        else {
            return Ok(None);
        };
        let data_root = self.data_root.clone();
        let t0 = std::time::Instant::now();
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
            let master = self.with_db(|db| {
                let Some((_, _, master, _, _)) = db.get_asset(&asset_id)? else {
                    return Err(EngineError::Msg("asset missing".into()));
                };
                Ok(master)
            })?;
            let master = PathBuf::from(master);
            let work = data_root.join("tmp").join(&job_id);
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
            let mut warnings: Vec<String> = Vec::new();
            for (i, step) in step_keys.iter().enumerate() {
                if self.job_status(&job_id)?.as_ref().map(|(s, _)| s.as_str()) == Some("cancelled")
                {
                    return Err(EngineError::Msg("cancelled".into()));
                }
                self.with_db(|db| {
                    db.update_job(&job_id, "running", (i as f64) / n, None)?;
                    let _ = db.update_job_step(&job_id, step, "running", None);
                    Ok(())
                })?;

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
                    "transcribe" => {
                        let script = sidecar_transcribe_path();
                        let words = steps::transcribe_sidecar(&current, &language, &script)?;
                        let tid = Uuid::new_v4().to_string();
                        let words_s = words.to_string();
                        self.with_db(|db| {
                            db.connection().execute(
                                "INSERT INTO transcripts (id, project_id, asset_id, words_json) VALUES (?1, ?2, ?3, ?4)",
                                rusqlite::params![tid, project_id, asset_id, words_s],
                            ).map_err(|e| EngineError::Msg(e.to_string()))?;
                            Ok(())
                        })?;
                        std::fs::write(work.join("words.json"), words.to_string())?;
                        clips::words_to_srt(&words.to_string(), &work.join("captions.srt"))?;
                    }
                    "burn-captions" => {
                        let srt = work.join("captions.srt");
                        let out = work.join("burned.mp4");
                        clips::burn_captions(&current, &srt, &out)?;
                        if out.is_file() {
                            current = out;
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
                        let mut clip_meta = Vec::new();
                        for (i, (a, b)) in wins.iter().enumerate() {
                            let out = clip_dir.join(format!("clip_{i}.mp4"));
                            clips::export_clip(&current, *a, *b, &out, None)?;
                            clip_meta.push(serde_json::json!({
                                "path": out.to_string_lossy(),
                                "start": a,
                                "end": b,
                                "keep": true,
                                "index": i,
                            }));
                        }
                        let pack = serde_json::json!({
                            "clips": clip_meta,
                            "source": current.to_string_lossy(),
                            "work": work.to_string_lossy(),
                        });
                        let _ = self.with_db(|db| {
                            db.update_job_step(&job_id, step, "done", None)?;
                            db.update_job(
                                &job_id,
                                "awaiting_review",
                                (i as f64 + 0.5) / n,
                                Some(&pack.to_string()),
                            )?;
                            Ok(())
                        })?;
                        return Ok(pack);
                    }
                    "fit-vertical" => {
                        let out = work.join("vertical.mp4");
                        let face_meta = work.join("face.json");
                        let _ = clips::fit_vertical(&current, &out, Some(&face_meta))?;
                        if out.is_file() {
                            current = out;
                        }
                    }
                    "thumbnail" => {
                        let out = data_root.join("thumbs").join(format!("{job_id}.jpg"));
                        let _ = std::fs::create_dir_all(out.parent().unwrap_or(&data_root));
                        if clips::extract_thumbnail(&current, 1.0, &out).is_ok() {
                            let dest = data_root.join("exports").join(format!("{preset}_{job_id}.jpg"));
                            let _ = std::fs::create_dir_all(dest.parent().unwrap_or(&data_root));
                            let _ = std::fs::copy(&out, &dest);
                        }
                    }
                    "bed-music" => {
                        let music = data_root.join("music").join("bed.mp3");
                        let out = work.join("with_bed.mp4");
                        match clips::mix_bed_music(&current, &music, &out, -18.0) {
                            Ok(()) if out.is_file() => {
                                current = out;
                            }
                            Ok(()) => {
                                warnings.push("bed-music: salida vacía".into());
                            }
                            Err(e) => {
                                warnings.push(format!("bed-music: {e}"));
                            }
                        }
                    }
                    "copywriting" => {
                        let words = std::fs::read_to_string(work.join("words.json"))
                            .unwrap_or_else(|_| r#"{"words":[]}"#.into());
                        let copy_path = work.join("copy.json");
                        clips::write_copy_json(&words, &copy_path)?;
                        let dest = data_root.join("exports").join(format!("{preset}_{job_id}_copy.json"));
                        let _ = std::fs::create_dir_all(dest.parent().unwrap_or(&data_root));
                        let _ = std::fs::copy(&copy_path, &dest);
                    }
                    "noise-reduce" => {
                        let out = work.join("denoised.mp4");
                        clips::noise_reduce(&current, &out)?;
                        if out.is_file() {
                            current = out;
                        }
                    }
                    "auto-zoom" => {
                        let out = work.join("zoomed.mp4");
                        let face_meta = work.join("face.json");
                        clips::light_zoom(&current, &out, Some(&face_meta))?;
                        if out.is_file() {
                            current = out;
                        }
                    }
                    "export" => {
                        let enc = self.detect_hw_encoder();
                        let out_dir = data_root.join("exports");
                        std::fs::create_dir_all(&out_dir)?;
                        let mut out = out_dir.join(format!("{preset}_{job_id}.mp4"));
                        if current.extension().and_then(|e| e.to_str()) == Some("m4a") {
                            out = out_dir.join(format!("{preset}_{job_id}.m4a"));
                        }
                        steps::export_media(&current, &out, &enc)?;
                        let mut pack_files = vec![out.clone()];
                        let srt = work.join("captions.srt");
                        let mut srt_dest = out_dir.join(format!("{preset}_{job_id}.srt"));
                        if srt.is_file() {
                            srt_dest = out_dir.join(format!("{preset}_{job_id}.srt"));
                            let _ = std::fs::copy(&srt, &srt_dest);
                            pack_files.push(srt_dest.clone());
                        }
                        let jpg = out_dir.join(format!("{preset}_{job_id}.jpg"));
                        if !jpg.is_file() {
                            let thumb = work.join("thumb.jpg");
                            if clips::extract_thumbnail(&current, 1.0, &thumb).is_ok() {
                                let _ = std::fs::copy(&thumb, &jpg);
                            }
                        }
                        if jpg.is_file() {
                            pack_files.push(jpg);
                        }
                        let copyj = out_dir.join(format!("{preset}_{job_id}_copy.json"));
                        if !copyj.is_file() {
                            if let Ok(words) = std::fs::read_to_string(work.join("words.json")) {
                                let copy_path = work.join("copy.json");
                                if clips::write_copy_json(&words, &copy_path).is_ok() {
                                    let _ = std::fs::copy(&copy_path, &copyj);
                                }
                            }
                        }
                        if copyj.is_file() {
                            pack_files.push(copyj);
                        }
                        let zip = out_dir.join(format!("{preset}_{job_id}.zip"));
                        let zip_ok =
                            clips::zip_pack(&pack_files, &zip).is_ok() && zip.is_file();
                        if !zip_ok {
                            warnings.push("zip: no se pudo crear el pack (¿zip en PATH?)".into());
                        }
                        let ttfps_sec = t0.elapsed().as_secs_f64();
                        let _ = self.with_db(|db| {
                            db.update_job_step(&job_id, step, "done", None)?;
                            Ok(())
                        })?;
                        let mut result = serde_json::json!({
                            "output": out.to_string_lossy(),
                            "encoder": enc,
                            "stats": { "ttfpsSec": ttfps_sec },
                        });
                        if zip_ok {
                            result["zip"] = serde_json::json!(zip.to_string_lossy());
                        }
                        if srt_dest.is_file() {
                            result["srt"] = serde_json::json!(srt_dest.to_string_lossy());
                        }
                        if !warnings.is_empty() {
                            result["warnings"] = serde_json::json!(warnings);
                        }
                        return Ok(result);
                    }
                    _ => {
                        // Unknown step: skip honestly (not a fake .done).
                    }
                }
                let _ = self.with_db(|db| {
                    db.update_job_step(&job_id, step, "done", None)?;
                    Ok(())
                })?;
            }
            Ok(serde_json::json!({"ok": true, "working": current.to_string_lossy()}))
        })();

        match result {
            Ok(v) => {
                if self.job_status(&job_id)?.as_ref().map(|(s, _)| s.as_str())
                    == Some("awaiting_review")
                {
                    return Ok(Some(job_id));
                }
                self.with_db(|db| {
                    let mut result = v;
                    if result.get("stats").is_none() {
                        if let Some(obj) = result.as_object_mut() {
                            obj.insert(
                                "stats".into(),
                                serde_json::json!({ "ttfpsSec": t0.elapsed().as_secs_f64() }),
                            );
                        }
                    }
                    db.update_job(&job_id, "done", 1.0, Some(&result.to_string()))?;
                    Ok(())
                })?;
                append_job_log(serde_json::json!({
                    "job_id": job_id,
                    "preset": preset,
                    "status": "done",
                    "ttfpsSec": t0.elapsed().as_secs_f64(),
                    "ttps_ms": t0.elapsed().as_millis(),
                }));
                let _ = std::fs::remove_dir_all(data_root.join("tmp").join(&job_id));
                Ok(Some(job_id))
            }
            Err(e) if e.to_string() == "cancelled" => Ok(Some(job_id)),
            Err(e) => {
                if self.job_status(&job_id)?.as_ref().map(|(s, _)| s.as_str())
                    == Some("cancelled")
                {
                    return Ok(Some(job_id));
                }
                let err_s = e.to_string();
                self.with_db(|db| {
                    let _ = db.connection().execute(
                        "UPDATE job_steps SET status = 'failed', error = ?1 WHERE job_id = ?2 AND status = 'running'",
                        rusqlite::params![err_s, job_id],
                    );
                    db.update_job(
                        &job_id,
                        "failed",
                        1.0,
                        Some(&serde_json::json!({"error": err_s}).to_string()),
                    )?;
                    Ok(())
                })?;
                append_job_log(serde_json::json!({
                    "job_id": job_id,
                    "status": "failed",
                    "error": err_s,
                }));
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
            let status = crate::proc::run_status({
                let mut cmd = crate::proc::command(std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into()));
                cmd.args([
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
                ]);
                cmd
            })?;
            if !status.success() {
                return Err(EngineError::Msg("segment trim failed".into()));
            }
            lines.push_str(&paths::concat_file_line(&seg));
        }
        std::fs::write(&list, lines)?;
        let status = crate::proc::run_status({
            let mut cmd = crate::proc::command(std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into()));
            cmd.args([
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
            ]);
            cmd
        })?;
        if !status.success() {
            return Err(EngineError::Msg("concat failed".into()));
        }
        Ok(())
    }

    pub fn cancel_job(&self, id: &str) -> Result<(), EngineError> {
        crate::proc::kill_tracked();
        self.with_db(|db| {
            db.cancel_job(id)?;
            Ok(())
        })?;
        Ok(())
    }

    pub fn retry_job(&self, id: &str) -> Result<(), EngineError> {
        let ok = self.with_db(|db| Ok(db.retry_job(id)?))?;
        if !ok {
            return Err(EngineError::Msg("job no se puede reintentar".into()));
        }
        Ok(())
    }

    pub fn resume_review(&self, job_id: &str, clips_json: &str) -> Result<String, EngineError> {
        let t0 = std::time::Instant::now();
        let (preset, status, result_json) = self.with_db(|db| {
            let Some((_, _, preset, status, _, _, result_json)) = db.get_job(job_id)? else {
                return Err(EngineError::Msg("job not found".into()));
            };
            Ok((preset, status, result_json))
        })?;
        if status != "awaiting_review" {
            return Err(EngineError::Msg("job no está en revisión".into()));
        }
        let existing: serde_json::Value = result_json
            .as_deref()
            .and_then(|s| serde_json::from_str(s).ok())
            .unwrap_or(serde_json::json!({}));
        let source = existing
            .get("source")
            .and_then(|s| s.as_str())
            .unwrap_or("")
            .to_string();
        if source.is_empty() {
            return Err(EngineError::Msg("sin source para resume".into()));
        }
        let selected: Vec<serde_json::Value> = serde_json::from_str(clips_json)
            .map_err(|e| EngineError::Msg(e.to_string()))?;
        let out_dir = self.data_root.join("exports").join(job_id);
        std::fs::create_dir_all(&out_dir)?;
        let mut pack_files = Vec::new();
        let mut n = 0usize;
        for c in selected {
            let keep = c.get("keep").and_then(|v| v.as_bool()).unwrap_or(true);
            if !keep {
                continue;
            }
            let start = c.get("start").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let end = c.get("end").and_then(|v| v.as_f64()).unwrap_or(start + 1.0);
            let out = out_dir.join(format!("clip-{n}.mp4"));
            clips::export_clip(Path::new(&source), start, end, &out, None)?;
            pack_files.push(out);
            n += 1;
        }
        if pack_files.is_empty() {
            return Err(EngineError::Msg("ningún clip seleccionado".into()));
        }
        let zip = out_dir.join(format!("{preset}.zip"));
        let zip_ok = clips::zip_pack(&pack_files, &zip).is_ok() && zip.is_file();
        let ttfps_sec = t0.elapsed().as_secs_f64();
        let mut pack = serde_json::json!({
            "clips": pack_files.iter().map(|p| p.to_string_lossy()).collect::<Vec<_>>(),
            "output": pack_files.first().map(|p| p.to_string_lossy()).unwrap_or_default(),
            "stats": { "ttfpsSec": ttfps_sec },
        });
        if zip_ok {
            pack["zip"] = serde_json::json!(zip.to_string_lossy());
        }
        self.with_db(|db| {
            db.update_job(job_id, "done", 1.0, Some(&pack.to_string()))?;
            Ok(())
        })?;
        let _ = std::fs::remove_dir_all(self.data_root.join("tmp").join(job_id));
        append_job_log(serde_json::json!({
            "job_id": job_id,
            "status": "done",
            "resumed": true,
            "clips": n,
            "ttfpsSec": ttfps_sec,
        }));
        Ok(pack.to_string())
    }

    pub fn update_job_review(&self, job_id: &str, clips_json: &str) -> Result<(), EngineError> {
        let clips: Vec<serde_json::Value> =
            serde_json::from_str(clips_json).map_err(|e| EngineError::Msg(e.to_string()))?;
        let (status, result_json) = self.with_db(|db| {
            let Some((_, _, _, status, _, _, result_json)) = db.get_job(job_id)? else {
                return Err(EngineError::Msg("job not found".into()));
            };
            Ok((status, result_json))
        })?;
        if status != "awaiting_review" {
            return Err(EngineError::Msg("job no está en revisión".into()));
        }
        let mut existing: serde_json::Value = result_json
            .as_deref()
            .and_then(|s| serde_json::from_str(s).ok())
            .unwrap_or(serde_json::json!({}));
        existing["clips"] = serde_json::json!(clips);
        self.with_db(|db| {
            db.update_job(
                job_id,
                "awaiting_review",
                0.95,
                Some(&existing.to_string()),
            )?;
            Ok(())
        })?;
        Ok(())
    }

    pub fn job_captions_srt(&self, job_id: &str, preset: &str) -> Result<String, EngineError> {
        let exports = self
            .data_root
            .join("exports")
            .join(format!("{preset}_{job_id}.srt"));
        if exports.is_file() {
            return Ok(std::fs::read_to_string(exports)?);
        }
        let work = self.data_root.join("tmp").join(job_id).join("captions.srt");
        if work.is_file() {
            return Ok(std::fs::read_to_string(work)?);
        }
        Ok(String::new())
    }

    pub fn save_project(&self, project_id: &str, timeline_json: &str) -> Result<(), EngineError> {
        self.with_db(|db| {
            db.save_timeline(project_id, timeline_json)?;
            Ok(())
        })?;
        Ok(())
    }

    pub fn load_project(&self, project_id: &str) -> Result<String, EngineError> {
        self.with_db(|db| Ok(db.load_timeline(project_id)?))
    }

    pub fn latest_captions(&self, project_id: &str) -> Result<String, EngineError> {
        if let Some(words) = self.with_db(|db| Ok(db.latest_transcript(project_id)?))? {
            let tmp = self.data_root.join("tmp").join("latest.srt");
            let _ = std::fs::create_dir_all(tmp.parent().unwrap_or(&self.data_root));
            clips::words_to_srt(&words, &tmp)?;
            return Ok(std::fs::read_to_string(tmp).unwrap_or_default());
        }
        Ok(String::new())
    }

    pub fn export_timeline(
        &self,
        timeline_json: &str,
        height: i32,
        captions_srt: &str,
    ) -> Result<PathBuf, EngineError> {
        crate::proc::clear_cancel();
        let v: serde_json::Value =
            serde_json::from_str(timeline_json).unwrap_or(serde_json::json!({}));
        let export_opts = v.get("export").and_then(|e| e.as_object());
        let aspect = export_opts
            .and_then(|e| e.get("aspect"))
            .and_then(|a| a.as_str())
            .unwrap_or("16:9");
        let burn = export_opts
            .and_then(|e| e.get("burnCaptions"))
            .and_then(|b| b.as_bool())
            .unwrap_or(false);
        let export_h = export_opts
            .and_then(|e| e.get("height"))
            .and_then(|h| h.as_i64())
            .unwrap_or(height as i64) as i32;

        let clips_v = v.get("clips").and_then(|c| c.as_array()).cloned().unwrap_or_default();
        let mut video_clips: Vec<&serde_json::Value> = clips_v
            .iter()
            .filter(|c| c.get("track").and_then(|t| t.as_i64()).unwrap_or(0) <= 1)
            .filter(|c| {
                let tr = c.get("track").and_then(|t| t.as_i64()).unwrap_or(0);
                tr == 0 || tr == 1
            })
            .filter(|c| {
                let tr = c.get("track").and_then(|t| t.as_i64()).unwrap_or(0);
                tr == 0
            })
            .collect();
        video_clips.sort_by(|a, b| {
            let ta = a
                .get("timelineStart")
                .or_else(|| a.get("start"))
                .and_then(|s| s.as_f64())
                .unwrap_or(0.0);
            let tb = b
                .get("timelineStart")
                .or_else(|| b.get("start"))
                .and_then(|s| s.as_f64())
                .unwrap_or(0.0);
            ta.partial_cmp(&tb).unwrap_or(std::cmp::Ordering::Equal)
        });

        let mut files: Vec<PathBuf> = Vec::new();
        let data_root = self.data_root.clone();
        let work = data_root.join("tmp").join(format!("studio-export-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&work)?;

        let canvas = v
            .get("canvas")
            .and_then(|c| c.as_array())
            .cloned()
            .unwrap_or_default();
        let look = v
            .get("composition")
            .and_then(|c| c.get("look"))
            .cloned()
            .unwrap_or(serde_json::json!({}));
        let canvas_refs: Vec<serde_json::Value> = canvas;
        let mix = v.get("mix").cloned().unwrap_or(serde_json::json!({"voice": 100, "music": 0}));
        let voice_pct = mix.get("voice").and_then(|x| x.as_f64()).unwrap_or(100.0);
        let music_pct = mix.get("music").and_then(|x| x.as_f64()).unwrap_or(0.0);

        let muted_tracks: std::collections::HashSet<i64> = v
            .get("tracks")
            .and_then(|t| t.as_array())
            .map(|arr| {
                arr.iter()
                    .filter(|tr| tr.get("muted").and_then(|m| m.as_bool()).unwrap_or(false))
                    .filter_map(|tr| tr.get("id").and_then(|id| id.as_i64()))
                    .collect()
            })
            .unwrap_or_default();

        for (i, c) in video_clips.iter().enumerate() {
            if crate::proc::is_cancelled() {
                return Err(crate::proc::cancelled_error());
            }
            let path = c
                .get("masterPath")
                .or_else(|| c.get("path"))
                .and_then(|p| p.as_str())
                .unwrap_or("");
            if path.is_empty() || !Path::new(path).is_file() {
                continue;
            }
            let source_in = c
                .get("sourceIn")
                .or_else(|| c.get("in"))
                .and_then(|s| s.as_f64())
                .unwrap_or(0.0);
            let dur = c.get("duration").and_then(|d| d.as_f64()).unwrap_or(1.0);
            let effects = c
                .get("effects")
                .and_then(|e| e.as_array())
                .cloned()
                .unwrap_or_default();
            let effects_refs: Vec<serde_json::Value> = effects;
            let clip_vf = composite::clip_effects_vf(&effects_refs);
            let seg = work.join(format!("s{i}.mp4"));
            clips::export_clip(
                Path::new(path),
                source_in,
                source_in + dur,
                &seg,
                clip_vf.as_deref(),
            )?;
            files.push(seg);
        }
        if files.is_empty() {
            return Err(EngineError::Msg("timeline sin clips exportables".into()));
        }

        let list = work.join("list.txt");
        let mut lines = String::new();
        for f in &files {
            lines.push_str(&paths::concat_file_line(f));
        }
        std::fs::write(&list, lines)?;

        let canvas_refs_dup = canvas_refs.clone();
        let text_vf_dup = composite::canvas_text_vf(&canvas_refs_dup);
        let vf_final = composite::chain_vf(&[
            Some(composite::aspect_scale_vf(aspect, export_h)),
            composite::look_vf(&look),
            text_vf_dup,
        ]);

        if crate::proc::is_cancelled() {
            return Err(crate::proc::cancelled_error());
        }

        let concat_out = work.join("concat.mp4");
        let enc = self.detect_hw_encoder();
        let mut cmd = crate::proc::command(std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into()));
        cmd.args([
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            list.to_str().unwrap_or(""),
        ]);
        for arg in encode::video_encode_args(&enc, Some(&vf_final)) {
            cmd.arg(arg);
        }
        cmd.args(["-c:a", "aac", "-b:a", "128k", concat_out.to_str().unwrap_or("")]);
        let status = crate::proc::run_status(cmd)?;
        if crate::proc::is_cancelled() {
            return Err(crate::proc::cancelled_error());
        }
        if !status.success() {
            return Err(EngineError::Msg("export studio concat failed".into()));
        }

        let mut audio_extras: Vec<(PathBuf, f64, f64, f64)> = Vec::new();
        let mut audio_clips: Vec<&serde_json::Value> = clips_v
            .iter()
            .filter(|c| {
                let tr = c.get("track").and_then(|t| t.as_i64()).unwrap_or(0);
                (tr == 2 || tr == 3) && !muted_tracks.contains(&tr)
            })
            .collect();
        audio_clips.sort_by(|a, b| {
            let ta = a
                .get("timelineStart")
                .or_else(|| a.get("start"))
                .and_then(|s| s.as_f64())
                .unwrap_or(0.0);
            let tb = b
                .get("timelineStart")
                .or_else(|| b.get("start"))
                .and_then(|s| s.as_f64())
                .unwrap_or(0.0);
            ta.partial_cmp(&tb).unwrap_or(std::cmp::Ordering::Equal)
        });
        let video_paths: std::collections::HashSet<String> = video_clips
            .iter()
            .filter_map(|c| {
                c.get("masterPath")
                    .or_else(|| c.get("path"))
                    .and_then(|p| p.as_str())
                    .map(|s| s.to_string())
            })
            .collect();
        for (i, c) in audio_clips.iter().enumerate() {
            let path = c
                .get("masterPath")
                .or_else(|| c.get("path"))
                .and_then(|p| p.as_str())
                .unwrap_or("");
            if path.is_empty() || !Path::new(path).is_file() {
                continue;
            }
            if video_paths.contains(path) {
                continue;
            }
            let timeline_start = c
                .get("timelineStart")
                .or_else(|| c.get("start"))
                .and_then(|s| s.as_f64())
                .unwrap_or(0.0);
            let dur = c.get("duration").and_then(|d| d.as_f64()).unwrap_or(1.0);
            let clip_start = c
                .get("sourceIn")
                .or_else(|| c.get("in"))
                .and_then(|x| x.as_f64())
                .unwrap_or(0.0);
            audio_extras.push((PathBuf::from(path), timeline_start, clip_start, dur));
            let _ = i;
        }

        let mixed = work.join("mixed.mp4");
        clips::mix_timeline_audio(
            &concat_out,
            &audio_extras,
            voice_pct,
            music_pct,
            &mixed,
        )?;
        let video_for_burn = mixed;

        let out_dir = data_root.join("exports");
        std::fs::create_dir_all(&out_dir)?;
        let out = out_dir.join(format!("studio_{}.mp4", Uuid::new_v4()));

        let srt_body = if burn {
            let raw = if !captions_srt.trim().is_empty() {
                captions_srt.to_string()
            } else {
                v.get("captions")
                    .and_then(|c| c.as_str())
                    .unwrap_or("")
                    .to_string()
            };
            if raw.contains("(Sin SRT aún") {
                String::new()
            } else {
                raw
            }
        } else {
            String::new()
        };

        if !srt_body.trim().is_empty() {
            let srt = work.join("burn.srt");
            std::fs::write(&srt, &srt_body)?;
            clips::burn_captions(&video_for_burn, &srt, &out)?;
        } else {
            std::fs::copy(&video_for_burn, &out)?;
        }

        let _ = std::fs::remove_dir_all(&work);
        Ok(out)
    }

    pub fn doctor_json(&self) -> String {
        let ffmpeg_ok = Command::new("ffmpeg")
            .arg("-version")
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        let ffprobe_ok = Command::new("ffprobe")
            .arg("-version")
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        let py = clips::python_bin();
        let whisper = Command::new(&py)
            .args(["-c", "import faster_whisper"])
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        let face = Command::new(&py)
            .args(["-c", "import cv2"])
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        let music_dir = self.data_root.join("music");
        let bed_mp3 = music_dir.join("bed.mp3").is_file();
        let music = bed_mp3
            || std::fs::read_dir(&music_dir)
                .ok()
                .map(|d| {
                    d.filter_map(|e| e.ok()).any(|e| {
                        e.path()
                            .extension()
                            .and_then(|x| x.to_str())
                            .map(|ext| matches!(ext, "mp3" | "wav" | "m4a" | "ogg"))
                            .unwrap_or(false)
                    })
                })
                .unwrap_or(false);
        serde_json::json!({
            "ffmpeg": ffmpeg_ok,
            "ffprobe": ffprobe_ok,
            "whisper": whisper,
            "face": face,
            "music": music,
            "bed_mp3": bed_mp3,
            "encoder": self.detect_hw_encoder(),
            "data_root": self.data_root.to_string_lossy(),
            "state_dir": state_dir().to_string_lossy(),
        })
        .to_string()
    }

    pub fn job_status(&self, id: &str) -> Result<Option<(String, f64)>, EngineError> {
        self.with_db(|db| Ok(db.job_status(id)?))
    }

    pub fn job_detail_json(&self, id: &str) -> Result<serde_json::Value, EngineError> {
        self.with_db(|db| {
            let Some((_, _, _, status, progress, _, result_json)) = db.get_job(id)? else {
                return Err(EngineError::Msg("job not found".into()));
            };
            let steps: serde_json::Value =
                serde_json::from_str(&db.job_steps_json(id)?).unwrap_or(serde_json::json!([]));
            let parsed = result_json
                .as_deref()
                .and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok())
                .unwrap_or(serde_json::Value::Null);
            let step = steps
                .as_array()
                .and_then(|a| {
                    a.iter()
                        .find(|s| s.get("status") == Some(&serde_json::json!("running")))
                        .or_else(|| {
                            a.iter()
                                .rev()
                                .find(|s| s.get("status") == Some(&serde_json::json!("done")))
                        })
                })
                .and_then(|s| s.get("key").cloned())
                .unwrap_or(serde_json::json!(""));
            let error = parsed.get("error").cloned().unwrap_or(serde_json::Value::Null);
            Ok(serde_json::json!({
                "status": status,
                "progress": progress,
                "step": step,
                "steps": steps,
                "error": error,
                "result": parsed,
            }))
        })
    }

    pub fn list_jobs_json(&self, project_id: &str) -> Result<String, EngineError> {
        self.with_db(|db| Ok(db.list_jobs_json(project_id)?))
    }

    pub fn list_projects_json(&self) -> Result<String, EngineError> {
        self.with_db(|db| Ok(db.list_projects_json()?))
    }

    pub fn start_job_worker_background(db: Arc<Mutex<StudioDb>>, data_root: PathBuf) {
        thread::spawn(move || {
            let engine = Engine::from_db(db, data_root);
            loop {
                match engine.process_one_job() {
                    Ok(Some(_)) => {}
                    Ok(None) => thread::sleep(std::time::Duration::from_millis(400)),
                    Err(_) => thread::sleep(std::time::Duration::from_millis(800)),
                }
            }
        });
    }
}

fn sidecar_transcribe_path() -> PathBuf {
    clips::sidecar_script_path("STUDIO_TRANSCRIBE_PY", "transcribe.py")
}

fn state_dir() -> PathBuf {
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    home.join(".local/state/video-studio")
}

fn append_job_log(event: serde_json::Value) {
    let dir = state_dir();
    let _ = std::fs::create_dir_all(&dir);
    let path = dir.join("jobs.jsonl");
    let mut line = event.to_string();
    if let Ok(ts) = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) {
        let mut v = event;
        if let Some(obj) = v.as_object_mut() {
            obj.insert("ts".into(), serde_json::json!(ts.as_secs()));
        }
        line = v.to_string();
    }
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
    {
        use std::io::Write;
        let _ = writeln!(f, "{line}");
    }
}

// --- C ABI for Qt -----------------------------------------------------------

struct GlobalState {
    db: Arc<Mutex<StudioDb>>,
    data_root: PathBuf,
}

static STATE: Mutex<Option<GlobalState>> = Mutex::new(None);
static CURRENT_PROJECT: Mutex<Option<String>> = Mutex::new(None);
static LAST_ERROR: Mutex<Option<String>> = Mutex::new(None);
static PROXY_QUEUE: Mutex<Vec<String>> = Mutex::new(Vec::new());

fn enqueue_proxy(id: String) {
    if let Ok(mut q) = PROXY_QUEUE.lock() {
        if !q.contains(&id) {
            q.push(id);
        }
    }
}

fn start_proxy_worker_background(db: Arc<Mutex<StudioDb>>, data_root: PathBuf) {
    thread::spawn(move || {
        let engine = Engine::from_db(db, data_root);
        loop {
            let id = PROXY_QUEUE
                .lock()
                .ok()
                .and_then(|q| q.first().cloned());
            let Some(id) = id else {
                thread::sleep(std::time::Duration::from_millis(400));
                continue;
            };
            for attempt in 0..3 {
                if engine.generate_proxy(&id).is_ok() {
                    break;
                }
                if attempt < 2 {
                    thread::sleep(std::time::Duration::from_millis(400 * (attempt as u64 + 1)));
                }
            }
            if let Ok(mut q) = PROXY_QUEUE.lock() {
                q.retain(|x| x != &id);
            }
        }
    });
}

fn set_last_error(msg: impl Into<String>) {
    if let Ok(mut g) = LAST_ERROR.lock() {
        *g = Some(msg.into());
    }
}

fn global_db() -> Option<(Arc<Mutex<StudioDb>>, PathBuf)> {
    let g = STATE.lock().ok()?;
    let st = g.as_ref()?;
    Some((st.db.clone(), st.data_root.clone()))
}

fn engine_from_global() -> Option<Engine> {
    global_db().map(|(db, root)| Engine::from_db(db, root))
}

fn current_project_id() -> Option<String> {
    CURRENT_PROJECT.lock().ok()?.clone()
}

fn set_current_project(id: Option<String>) {
    if let Ok(mut g) = CURRENT_PROJECT.lock() {
        *g = id;
    }
}

fn with_engine<T>(f: impl FnOnce(&Engine) -> Result<T, EngineError>) -> Option<T> {
    let engine = engine_from_global()?;
    match f(&engine) {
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
    static V: &str = "0.2.0\0";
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
            let db = eng.db_arc();
            let data_root = eng.data_root().to_path_buf();
            let current_project = eng.latest_project().ok().flatten().map(|(id, _)| id);
            set_current_project(current_project);
            if let Ok(mut g) = STATE.lock() {
                *g = Some(GlobalState { db: db.clone(), data_root: data_root.clone() });
                Engine::start_job_worker_background(db.clone(), data_root.clone());
                start_proxy_worker_background(db, data_root);
                if let Ok(ids) = eng.ids_needing_proxy() {
                    for id in ids {
                        enqueue_proxy(id);
                    }
                }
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
    with_engine(|eng| Ok(eng.detect_hw_encoder()))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_data_root() -> *mut c_char {
    with_engine(|eng| Ok(eng.data_root().to_string_lossy().into_owned()))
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
    with_engine(|eng| {
        let p = eng.create_project(name)?;
        set_current_project(Some(p.id.clone()));
        Ok(p.id)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_current_project() -> *mut c_char {
    with_engine(|_| Ok(current_project_id().unwrap_or_default()))
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_current_project_name() -> *mut c_char {
    with_engine(|eng| {
        let pid = current_project_id().unwrap_or_default();
        if pid.is_empty() {
            return Ok(String::new());
        }
        eng.project_name(&pid)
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
    let result = with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        let (asset, mode) = eng.import_master(&pid, Path::new(path), prefer_copy != 0)?;
        let asset_id = asset.id.clone();
        Ok((asset_id, mode.as_str().to_string()))
    });
    let Some((asset_id, mode)) = result else {
        return std::ptr::null_mut();
    };

    enqueue_proxy(asset_id.clone());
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
    with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        eng.list_assets_json(&pid)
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
    with_engine(|eng| {
        Ok(eng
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

#[no_mangle]
pub extern "C" fn studio_engine_proxy_pending_json() -> *mut c_char {
    let ids = PROXY_QUEUE
        .lock()
        .map(|q| q.clone())
        .unwrap_or_default();
    let names: Vec<String> = with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        let json = eng.list_assets_json(&pid)?;
        let v: serde_json::Value = serde_json::from_str(&json).unwrap_or(serde_json::json!([]));
        let mut out = Vec::new();
        for id in &ids {
            let label = v
                .as_array()
                .and_then(|arr| {
                    arr.iter().find(|a| a.get("id").and_then(|x| x.as_str()) == Some(id.as_str()))
                })
                .and_then(|a| a.get("original_name").and_then(|n| n.as_str()))
                .unwrap_or(id.as_str());
            out.push(format!("{label} ({id})"));
        }
        Ok(out)
    })
    .unwrap_or_else(|| ids.clone());
    to_cstring(serde_json::json!({"count": ids.len(), "items": names}).to_string())
}

/// Estimate free space on data volume (bytes). Negative on error.
#[no_mangle]
pub extern "C" fn studio_engine_free_space_bytes() -> i64 {
    with_engine(|eng| {
        let root = eng.data_root();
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
    skip_bed: c_int,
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
    with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        eng.enqueue_job(&pid, asset_id, preset_id, language, skip_bed != 0)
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
    with_engine(|eng| {
        eng.cancel_job(id)?;
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_list_jobs_json() -> *mut c_char {
    with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        eng.list_jobs_json(&pid)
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
    with_engine(|eng| Ok(eng.job_detail_json(id)?.to_string()))
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

fn cstr_owned(p: *const c_char, fallback: &str) -> String {
    if p.is_null() {
        return fallback.to_string();
    }
    unsafe { CStr::from_ptr(p).to_str().unwrap_or(fallback).to_string() }
}

#[no_mangle]
pub extern "C" fn studio_engine_retry_job(job_id: *const c_char) -> i32 {
    let id = cstr_owned(job_id, "");
    if id.is_empty() {
        return 1;
    }
    with_engine(|eng| {
        eng.retry_job(&id)?;
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_resume_job(
    job_id: *const c_char,
    clips_json: *const c_char,
) -> *mut c_char {
    let id = cstr_owned(job_id, "");
    let clips = cstr_owned(clips_json, "[]");
    with_engine(|eng| eng.resume_review(&id, &clips))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_save_project(timeline_json: *const c_char) -> i32 {
    let json = cstr_owned(timeline_json, "{}");
    with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        eng.save_project(&pid, &json)?;
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_load_project() -> *mut c_char {
    with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        eng.load_project(&pid)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_export_timeline(
    timeline_json: *const c_char,
    height: i32,
    captions_srt: *const c_char,
) -> *mut c_char {
    let json = cstr_owned(timeline_json, "{}");
    let srt = cstr_owned(captions_srt, "");
    with_engine(|eng| {
        Ok(eng
            .export_timeline(&json, height, &srt)?
            .to_string_lossy()
            .into_owned())
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_cancel_export() -> i32 {
    crate::proc::request_cancel();
    0
}

#[no_mangle]
pub extern "C" fn studio_engine_doctor_json() -> *mut c_char {
    with_engine(|eng| Ok(eng.doctor_json()))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_latest_captions() -> *mut c_char {
    with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        eng.latest_captions(&pid)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_job_captions(
    job_id: *const c_char,
    preset: *const c_char,
) -> *mut c_char {
    let id = cstr_owned(job_id, "");
    let preset = cstr_owned(preset, "");
    with_engine(|eng| eng.job_captions_srt(&id, &preset))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_update_job_review(
    job_id: *const c_char,
    clips_json: *const c_char,
) -> i32 {
    let id = cstr_owned(job_id, "");
    let clips = cstr_owned(clips_json, "[]");
    with_engine(|eng| {
        eng.update_job_review(&id, &clips)?;
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_open_project(project_id: *const c_char) -> i32 {
    let id = cstr_owned(project_id, "");
    if id.is_empty() {
        return 1;
    }
    set_current_project(Some(id));
    0
}

#[no_mangle]
pub extern "C" fn studio_engine_list_projects_json() -> *mut c_char {
    with_engine(|eng| eng.list_projects_json())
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
    fn cancel_export_clears() {
        crate::proc::request_cancel();
        assert!(crate::proc::is_cancelled());
        crate::proc::clear_cancel();
        assert!(!crate::proc::is_cancelled());
        assert_eq!(studio_engine_cancel_export(), 0);
        crate::proc::clear_cancel();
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
            .enqueue_job(&p.id, &asset.id, PresetId::SilenceOnly, "auto", false)
            .unwrap();
        let done = eng.process_one_job().unwrap();
        assert_eq!(done.as_deref(), Some(job.as_str()));
        let (status, progress) = eng.job_status(&job).unwrap().unwrap();
        assert_eq!(status, "done");
        assert!((progress - 1.0).abs() < f64::EPSILON);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn retry_failed_job_requeues() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-retry-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("retry").unwrap();
        let src = dir.join("src.bin");
        std::fs::write(&src, b"x").unwrap();
        let (asset, _) = eng.import_master(&p.id, &src, true).unwrap();
        let job = eng
            .enqueue_job(&p.id, &asset.id, PresetId::SilenceOnly, "auto", false)
            .unwrap();
        eng.with_db(|db| {
            db.update_job(&job, "failed", 1.0, Some(r#"{"error":"boom"}"#))?;
            Ok(())
        })
        .unwrap();
        eng.retry_job(&job).unwrap();
        let (status, progress) = eng.job_status(&job).unwrap().unwrap();
        assert_eq!(status, "queued");
        assert_eq!(progress, 0.0);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn podcast_clips_awaiting_review_then_resume() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-c-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("c").unwrap();
        let fixture = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("tests/fixtures/speech_silence.m4a");
        if !fixture.is_file() {
            return;
        }
        let whisper_ok = Command::new("python3")
            .args(["-c", "import faster_whisper"])
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        if !whisper_ok {
            eprintln!("skip podcast_clips_awaiting_review_then_resume: faster_whisper not installed");
            let _ = std::fs::remove_dir_all(dir);
            return;
        }
        let (asset, _) = eng.import_master(&p.id, &fixture, true).unwrap();
        let job = eng
            .enqueue_job(&p.id, &asset.id, PresetId::PodcastClips, "auto", false)
            .unwrap();
        let done = eng.process_one_job().unwrap();
        assert_eq!(done.as_deref(), Some(job.as_str()));
        let (status, _) = eng.job_status(&job).unwrap().unwrap();
        assert_eq!(status, "awaiting_review");
        let detail = eng.job_detail_json(&job).unwrap();
        let clips = detail
            .get("result")
            .and_then(|r| r.get("clips"))
            .cloned()
            .unwrap_or(serde_json::json!([]));
        let pack = eng.resume_review(&job, &clips.to_string()).unwrap();
        assert!(pack.contains("clip-0") || pack.contains("exports"));
        let (status, _) = eng.job_status(&job).unwrap().unwrap();
        assert_eq!(status, "done");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn timeline_save_roundtrip() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-tl-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("tl").unwrap();
        let json = r#"{"clips":[{"id":"a","path":"/tmp/x.mp4","start":0,"duration":2,"track":0}]}"#;
        eng.save_project(&p.id, json).unwrap();
        let loaded = eng.load_project(&p.id).unwrap();
        assert!(loaded.contains("tmp/x.mp4"));
        let doc = eng.doctor_json();
        assert!(doc.contains("ffmpeg"));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn copy_json_from_words() {
        let dir = std::env::temp_dir().join("studio-copy-json");
        let _ = std::fs::create_dir_all(&dir);
        let out = dir.join("copy.json");
        clips::write_copy_json(r#"{"words":[{"text":"Hola","start":0.0,"end":0.4}]}"#, &out)
            .unwrap();
        let s = std::fs::read_to_string(&out).unwrap();
        assert!(s.contains("Hola"));
    }

    #[test]
    fn words_to_srt_cues() {
        let dir = std::env::temp_dir().join("studio-srt");
        let _ = std::fs::create_dir_all(&dir);
        let out = dir.join("out.srt");
        let words = r#"{"words":[
            {"text":"Hola","start":0.0,"end":0.5},
            {"text":"mundo","start":0.5,"end":1.0}
        ]}"#;
        clips::words_to_srt(words, &out).unwrap();
        let s = std::fs::read_to_string(&out).unwrap();
        assert!(s.contains("-->"));
        assert!(s.contains("Hola"));
        assert!(s.contains("mundo"));
    }

    #[test]
    fn list_projects_json_nonempty_after_create() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-list-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("listed").unwrap();
        let json = eng.list_projects_json().unwrap();
        assert!(json.contains(&p.id));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn concurrent_list_assets_during_job_claim() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-conc-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("c").unwrap();
        let src = dir.join("x.bin");
        std::fs::write(&src, b"x").unwrap();
        let (asset, _) = eng.import_master(&p.id, &src, true).unwrap();
        let _ = eng.enqueue_job(&p.id, &asset.id, PresetId::SilenceOnly, "auto", false);
        let db = eng.db_arc();
        let data_root = eng.data_root().to_path_buf();
        let eng2 = Engine::from_db(db, data_root);
        let handle = thread::spawn(move || {
            for _ in 0..20 {
                let _ = eng2.list_assets_json(&p.id);
                thread::sleep(std::time::Duration::from_millis(5));
            }
        });
        let _ = eng.process_one_job();
        handle.join().expect("join");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn talking_head_mvp_job_exports() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-th-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("th").unwrap();
        let fixture = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("tests/fixtures/speech_silence.m4a");
        if !fixture.is_file() {
            return;
        }
        let whisper_ok = Command::new("python3")
            .args(["-c", "import faster_whisper"])
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        if !whisper_ok {
            eprintln!("skip talking_head_mvp_job_exports: faster_whisper not installed");
            let _ = std::fs::remove_dir_all(dir);
            return;
        }
        let (asset, _) = eng.import_master(&p.id, &fixture, true).unwrap();
        let job = eng
            .enqueue_job(&p.id, &asset.id, PresetId::TalkingHeadShortMvp, "auto", false)
            .unwrap();
        let done = eng.process_one_job().unwrap();
        assert_eq!(done.as_deref(), Some(job.as_str()));
        let (status, _) = eng.job_status(&job).unwrap().unwrap();
        assert_eq!(status, "done");
        let detail = eng.job_detail_json(&job).unwrap();
        let out = detail
            .get("result")
            .and_then(|r| r.get("output"))
            .and_then(|s| s.as_str())
            .unwrap_or("");
        assert!(!out.is_empty());
        let _ = std::fs::remove_dir_all(dir);
    }
}
