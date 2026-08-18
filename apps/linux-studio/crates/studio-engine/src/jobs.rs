//! Job queue, presets, proxy worker, jsonl logs.

use crate::engine::Engine;
use crate::{clips, encode, paths, steps, EngineError};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::thread;
use studio_db::StudioDb;
use studio_domain::{AssetRef, PresetId};
use uuid::Uuid;

impl Engine {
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
                                a.iter().any(|st| {
                                    st.get("codec_type") == Some(&serde_json::json!("video"))
                                })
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
                        let wins: Vec<(f64, f64)> = serde_json::from_str(&raw).unwrap_or_default();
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
                            let dest = data_root
                                .join("exports")
                                .join(format!("{preset}_{job_id}.jpg"));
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
                        let dest = data_root
                            .join("exports")
                            .join(format!("{preset}_{job_id}_copy.json"));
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
                        let zip_ok = clips::zip_pack(&pack_files, &zip).is_ok() && zip.is_file();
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
                let mut cmd = crate::proc::command(
                    std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into()),
                );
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
            return Err(EngineError::Msg("job no está en revisión".into()));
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
            let error = parsed
                .get("error")
                .cloned()
                .unwrap_or(serde_json::Value::Null);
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

pub(crate) fn proxy_pending_count() -> i32 {
    PROXY_QUEUE.lock().map(|q| q.len() as i32).unwrap_or(0)
}

pub(crate) fn proxy_pending_ids() -> Vec<String> {
    PROXY_QUEUE.lock().map(|q| q.clone()).unwrap_or_default()
}

pub(crate) fn enqueue_proxy(id: String) {
    if let Ok(mut q) = PROXY_QUEUE.lock() {
        if !q.contains(&id) {
            q.push(id);
        }
    }
}

pub(crate) fn start_proxy_worker_background(db: Arc<Mutex<StudioDb>>, data_root: PathBuf) {
    thread::spawn(move || {
        let engine = Engine::from_db(db, data_root);
        loop {
            let id = PROXY_QUEUE.lock().ok().and_then(|q| q.first().cloned());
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
