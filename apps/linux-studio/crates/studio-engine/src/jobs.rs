//! Job queue, presets, proxy worker, jsonl logs.

use crate::engine::Engine;
use crate::{clips, encode, paths, steps, EngineError};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::thread;
use studio_db::StudioDb;
use studio_domain::{AssetRef, PresetId};
use uuid::Uuid;

fn encode_silence_segment(input: &Path, start: f64, dur: f64, seg: &Path, encoder: &str) -> bool {
    let _ = std::fs::remove_file(seg);
    let status = crate::proc::run_status({
        let mut cmd =
            crate::proc::command(std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into()));
        cmd.args([
            "-y",
            "-ss",
            &format!("{start:.3}"),
            "-i",
            input.to_str().unwrap_or(""),
            "-t",
            &format!("{dur:.3}"),
        ]);
        for arg in encode::video_encode_args(encoder, None) {
            cmd.arg(arg);
        }
        cmd.args(["-c:a", "aac", seg.to_str().unwrap_or("")]);
        cmd
    });
    matches!(status, Ok(s) if s.success())
}

impl Engine {
    pub fn run_preset_mvp(
        &self,
        project_id: &str,
        asset: &AssetRef,
        preset: PresetId,
    ) -> Result<PathBuf, EngineError> {
        let _ = project_id;
        let encoder = self.detect_hw_encoder();
        let out_dir = self.data_root.join("exports");
        std::fs::create_dir_all(&out_dir)?;
        let out = out_dir.join(format!("{}_{}.mp4", preset.as_str(), asset.id));

        let mut args: Vec<String> = vec!["-y".into(), "-i".into(), asset.master_path.clone()];
        encode::push_video_encode_args(&mut args, &encoder);
        args.extend(["-c:a".into(), "aac".into(), "-b:a".into(), "128k".into()]);
        args.push(out.to_string_lossy().into_owned());

        crate::proc::run_checked(
            {
                let mut cmd = crate::proc::ffmpeg();
                cmd.args(&args);
                cmd
            },
            "la exportación falló",
            None,
        )?;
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
            db.insert_job(&id, project_id, preset.as_str(), &payload.to_string())?;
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
        let _scope = crate::proc::ScopeGuard::push(crate::proc::ProcScope::Job(job_id.clone()));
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
                let Some((_, _, master, _, _, _)) = db.get_asset(&asset_id)? else {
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

                let kind = crate::pipeline::parse_step(step)?;
                let run = crate::pipeline::StepRun {
                    job_id: &job_id,
                    project_id: &project_id,
                    asset_id: &asset_id,
                    preset: &preset,
                    language: &language,
                    work: &work,
                    data_root: &data_root,
                    t0,
                    step_index: i,
                    step_count: n,
                    step_key: step,
                };
                match self.run_preset_step(kind, &run, &mut current, &mut warnings)? {
                    crate::pipeline::StepOutcome::Continue => {}
                    crate::pipeline::StepOutcome::Finished(v) => return Ok(v),
                }
                self.with_db(|db| {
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
            Err(e) if e.to_string() == "cancelled" => {
                let _ = std::fs::remove_dir_all(data_root.join("tmp").join(&job_id));
                Ok(Some(job_id))
            }
            Err(e) => {
                if self.job_status(&job_id)?.as_ref().map(|(s, _)| s.as_str()) == Some("cancelled")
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

    pub(crate) fn silence_cut_video(
        &self,
        input: &Path,
        keep: &[steps::KeepRange],
        output: &Path,
    ) -> Result<(), EngineError> {
        // Build concat list of trimmed segments (re-encode for reliability).
        let list = output.with_extension("txt");
        let seg_dir = output.with_extension("segs");
        std::fs::create_dir_all(&seg_dir)?;
        let t0 = std::time::Instant::now();
        if keep.is_empty() {
            return Err(EngineError::Msg("no hay segmentos que conservar".into()));
        }

        let first = &keep[0];
        let first_seg = seg_dir.join("s0.mp4");
        let first_dur = (first.end - first.start).max(0.05);
        let Some(encoder_used) = encode::first_working_encoder(|encoder| {
            encode_silence_segment(input, first.start, first_dur, &first_seg, encoder)
        }) else {
            return Err(EngineError::Msg("falló el recorte del segmento".into()));
        };

        let hw = encoder_used.contains("vaapi")
            || encoder_used.contains("nvenc")
            || encoder_used.contains("qsv");
        let parallel = if hw { 2usize } else { 4usize };
        let rest: Vec<(usize, steps::KeepRange)> =
            keep.iter().cloned().enumerate().skip(1).collect();
        for chunk in rest.chunks(parallel) {
            if crate::proc::is_cancelled() {
                return Err(crate::proc::cancelled_error());
            }
            let failed = std::sync::atomic::AtomicBool::new(false);
            std::thread::scope(|scope| {
                for (i, r) in chunk {
                    if failed.load(std::sync::atomic::Ordering::Relaxed) {
                        break;
                    }
                    let start = r.start;
                    let dur = (r.end - r.start).max(0.05);
                    let seg = seg_dir.join(format!("s{i}.mp4"));
                    let enc = encoder_used.clone();
                    let failed = &failed;
                    scope.spawn(move || {
                        let ok = encode_silence_segment(input, start, dur, &seg, &enc)
                            || encode::first_working_encoder(|encoder| {
                                encode_silence_segment(input, start, dur, &seg, encoder)
                            })
                            .is_some();
                        if !ok {
                            failed.store(true, std::sync::atomic::Ordering::Relaxed);
                        }
                    });
                }
            });
            if failed.load(std::sync::atomic::Ordering::Relaxed) {
                return Err(EngineError::Msg("falló el recorte del segmento".into()));
            }
        }

        let mut lines = String::new();
        for i in 0..keep.len() {
            let seg = seg_dir.join(format!("s{i}.mp4"));
            lines.push_str(&paths::concat_file_line(&seg));
        }
        std::fs::write(&list, lines)?;
        let status = crate::proc::run_status({
            let mut cmd = crate::proc::command(
                std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into()),
            );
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
            return Err(EngineError::Msg("el concat de silencios falló".into()));
        }
        eprintln!(
            "silence_cut_video encoder={encoder_used} segments={} wall_ms={}",
            keep.len(),
            t0.elapsed().as_millis()
        );
        Ok(())
    }

    pub fn cancel_job(&self, id: &str) -> Result<(), EngineError> {
        crate::proc::kill_job(id);
        self.with_db(|db| {
            db.cancel_job(id)?;
            Ok(())
        })?;
        let _ = std::fs::remove_dir_all(self.data_root.join("tmp").join(id));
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
            return Err(EngineError::Msg(
                "el job no admite revisión en este estado".into(),
            ));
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
        let selected: Vec<serde_json::Value> =
            serde_json::from_str(clips_json).map_err(|e| EngineError::Msg(e.to_string()))?;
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
            return Err(EngineError::Msg(
                "el job no admite revisión en este estado".into(),
            ));
        }
        let mut existing: serde_json::Value = result_json
            .as_deref()
            .and_then(|s| serde_json::from_str(s).ok())
            .unwrap_or(serde_json::json!({}));
        existing["clips"] = serde_json::json!(clips);
        self.with_db(|db| {
            db.update_job(job_id, "awaiting_review", 0.95, Some(&existing.to_string()))?;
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
    pub fn latest_captions(&self, project_id: &str) -> Result<String, EngineError> {
        if let Some(words) = self.with_db(|db| Ok(db.latest_transcript(project_id)?))? {
            let tmp = self.data_root.join("tmp").join("latest.srt");
            let _ = std::fs::create_dir_all(tmp.parent().unwrap_or(&self.data_root));
            clips::words_to_srt(&words, &tmp)?;
            return Ok(std::fs::read_to_string(tmp).unwrap_or_default());
        }
        Ok(String::new())
    }
    pub fn job_status(&self, id: &str) -> Result<Option<(String, f64)>, EngineError> {
        self.with_db(|db| Ok(db.job_status(id)?))
    }

    pub fn job_detail_json(&self, id: &str) -> Result<serde_json::Value, EngineError> {
        self.with_db(|db| {
            let Some((.., preset, status, progress, _, result_json)) = db.get_job(id)? else {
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
            let error = parsed
                .get("error")
                .cloned()
                .unwrap_or(serde_json::Value::Null);
            Ok(serde_json::json!({
                "status": status,
                "preset": preset,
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

    pub fn has_active_jobs(&self) -> Result<bool, EngineError> {
        self.with_db(|db| Ok(db.count_active_jobs()? > 0))
    }

    pub fn start_job_worker_background(db: Arc<Mutex<StudioDb>>, data_root: PathBuf) {
        thread::spawn(move || {
            let engine = Engine::from_db(db, data_root);
            if let Err(e) = engine.with_db(|db| {
                let n = db.reclaim_orphaned_jobs()?;
                Ok(n)
            }) {
                append_job_log(serde_json::json!({
                    "event": "job_reclaim_error",
                    "error": e.to_string(),
                }));
            } else {
                append_job_log(serde_json::json!({
                    "event": "job_worker_start",
                }));
            }
            loop {
                match engine.process_one_job() {
                    Ok(Some(_)) => {}
                    Ok(None) => thread::sleep(std::time::Duration::from_millis(400)),
                    Err(e) => {
                        // Tragar esto dejaba jobs atascados sin rastro de por qué.
                        append_job_log(serde_json::json!({
                            "event": "job_worker_error",
                            "error": e.to_string(),
                        }));
                        thread::sleep(std::time::Duration::from_millis(800));
                    }
                }
            }
        });
    }
}

pub(crate) fn state_dir() -> PathBuf {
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

static PROXY_QUEUE: Mutex<Vec<String>> = Mutex::new(Vec::new());
static PROXY_COOLDOWN: Mutex<Vec<(String, std::time::Instant)>> = Mutex::new(Vec::new());

fn proxy_in_cooldown(id: &str) -> bool {
    const WINDOW: std::time::Duration = std::time::Duration::from_secs(45);
    PROXY_COOLDOWN
        .lock()
        .ok()
        .map(|m| m.iter().any(|(k, t)| k == id && t.elapsed() < WINDOW))
        .unwrap_or(false)
}

fn mark_proxy_cooldown(id: &str) {
    if let Ok(mut m) = PROXY_COOLDOWN.lock() {
        m.retain(|(k, t)| k != id && t.elapsed() < std::time::Duration::from_secs(600));
        m.push((id.to_string(), std::time::Instant::now()));
    }
}

fn clear_proxy_cooldown(id: &str) {
    if let Ok(mut m) = PROXY_COOLDOWN.lock() {
        m.retain(|(k, _)| k != id);
    }
}

pub(crate) fn proxy_pending_count() -> i32 {
    PROXY_QUEUE.lock().map(|q| q.len() as i32).unwrap_or(0)
}

pub(crate) fn proxy_pending_ids() -> Vec<String> {
    PROXY_QUEUE.lock().map(|q| q.clone()).unwrap_or_default()
}

pub fn enqueue_proxy(id: String) {
    if let Ok(mut q) = PROXY_QUEUE.lock() {
        if !q.contains(&id) {
            q.push(id);
        }
    }
}

/// One-shot sweep that seeds `PROXY_QUEUE` so `proxy_pending_count()` reports the
/// real backlog right away. The proxy worker would rediscover these on its own, but
/// only one at a time, leaving the UI showing 0 pending while work remains.
pub fn start_proxy_backfill_background(db: Arc<Mutex<StudioDb>>, data_root: PathBuf) {
    thread::spawn(move || {
        let engine = Engine::from_db(db, data_root);
        if let Ok(ids) = engine.ids_needing_proxy() {
            for id in ids {
                enqueue_proxy(id);
            }
        }
    });
}

pub fn start_proxy_worker_background(db: Arc<Mutex<StudioDb>>, data_root: PathBuf) {
    thread::spawn(move || {
        let engine = Engine::from_db(db, data_root);
        loop {
            let queued = PROXY_QUEUE
                .lock()
                .ok()
                .and_then(|q| q.iter().find(|id| !proxy_in_cooldown(id)).cloned());
            let id = match queued {
                Some(id) => Some(id),
                None => engine
                    .ids_needing_proxy()
                    .ok()
                    .and_then(|v| v.into_iter().find(|id| !proxy_in_cooldown(id))),
            };
            let Some(id) = id else {
                thread::sleep(std::time::Duration::from_millis(400));
                continue;
            };
            let mut last_err: Option<String> = None;
            for attempt in 0..3 {
                match engine.generate_proxy(&id) {
                    Ok(_) => {
                        last_err = None;
                        break;
                    }
                    Err(e) => last_err = Some(e.to_string()),
                }
                if attempt < 2 {
                    thread::sleep(std::time::Duration::from_millis(400 * (attempt as u64 + 1)));
                }
            }
            if let Some(err) = last_err {
                mark_proxy_cooldown(&id);
                append_job_log(serde_json::json!({
                    "event": "proxy_failed",
                    "asset_id": id,
                    "error": err,
                    "cooldown_s": 45,
                }));
            } else {
                clear_proxy_cooldown(&id);
            }
            if let Ok(mut q) = PROXY_QUEUE.lock() {
                q.retain(|x| x != &id);
            }
        }
    });
}
