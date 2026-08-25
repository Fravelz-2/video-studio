//! Preset step ids and dispatcher (`Engine::run_preset_step`).

use crate::engine::Engine;
use crate::{clips, sidecars, steps, EngineError};
use std::path::{Path, PathBuf};
use std::time::Instant;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StepKind {
    Probe,
    SilenceCut,
    Transcribe,
    BurnCaptions,
    HighlightDetect,
    ClipBatch,
    FitVertical,
    Thumbnail,
    BedMusic,
    Copywriting,
    NoiseReduce,
    AutoZoom,
    Export,
}

pub fn parse_step(s: &str) -> Result<StepKind, EngineError> {
    match s {
        "probe" => Ok(StepKind::Probe),
        "silence-cut" => Ok(StepKind::SilenceCut),
        "transcribe" => Ok(StepKind::Transcribe),
        "burn-captions" => Ok(StepKind::BurnCaptions),
        "highlight-detect" => Ok(StepKind::HighlightDetect),
        "clip-batch" => Ok(StepKind::ClipBatch),
        "fit-vertical" => Ok(StepKind::FitVertical),
        "thumbnail" => Ok(StepKind::Thumbnail),
        "bed-music" => Ok(StepKind::BedMusic),
        "copywriting" => Ok(StepKind::Copywriting),
        "noise-reduce" => Ok(StepKind::NoiseReduce),
        "auto-zoom" => Ok(StepKind::AutoZoom),
        "export" => Ok(StepKind::Export),
        other => Err(EngineError::Msg(format!("paso desconocido: {other}"))),
    }
}

pub(crate) struct StepRun<'a> {
    pub job_id: &'a str,
    pub project_id: &'a str,
    pub asset_id: &'a str,
    pub preset: &'a str,
    pub language: &'a str,
    pub work: &'a Path,
    pub data_root: &'a Path,
    pub t0: Instant,
    pub step_index: usize,
    pub step_count: f64,
    pub step_key: &'a str,
}

pub(crate) enum StepOutcome {
    Continue,
    Finished(serde_json::Value),
}

impl Engine {
    pub(crate) fn run_preset_step(
        &self,
        kind: StepKind,
        run: &StepRun<'_>,
        current: &mut PathBuf,
        warnings: &mut Vec<String>,
    ) -> Result<StepOutcome, EngineError> {
        match kind {
            StepKind::Probe => {
                let _ = steps::probe(current)?;
            }
            StepKind::SilenceCut => {
                let keep = steps::detect_keep_ranges(current, -35.0, 400, 120)?;
                let out = run.work.join("silence_cut.m4a");
                let probed = steps::probe(current)?;
                let has_video = probed
                    .get("streams")
                    .and_then(|s| s.as_array())
                    .map(|a| {
                        a.iter()
                            .any(|st| st.get("codec_type") == Some(&serde_json::json!("video")))
                    })
                    .unwrap_or(false);
                if has_video {
                    self.silence_cut_video(current, &keep, &run.work.join("silence_cut.mp4"))?;
                    *current = run.work.join("silence_cut.mp4");
                } else {
                    steps::apply_silence_cut(current, &keep, &out)?;
                    *current = out;
                }
            }
            StepKind::Transcribe => {
                let script = sidecars::transcribe_script();
                let words = steps::transcribe_sidecar(current, run.language, &script)?;
                let tid = Uuid::new_v4().to_string();
                let words_s = words.to_string();
                self.with_db(|db| {
                    db.connection()
                        .execute(
                            "INSERT INTO transcripts (id, project_id, asset_id, words_json) VALUES (?1, ?2, ?3, ?4)",
                            rusqlite::params![tid, run.project_id, run.asset_id, words_s],
                        )
                        .map_err(|e| EngineError::Msg(e.to_string()))?;
                    Ok(())
                })?;
                std::fs::write(run.work.join("words.json"), words.to_string())?;
                clips::words_to_srt(&words.to_string(), &run.work.join("captions.srt"))?;
            }
            StepKind::BurnCaptions => {
                let srt = run.work.join("captions.srt");
                let out = run.work.join("burned.mp4");
                let applied = clips::burn_captions(current, &srt, &out)?;
                if let Some(reason) = applied.skipped_reason() {
                    warnings.push(format!("burn-captions: {reason}"));
                }
                if out.is_file() {
                    *current = out;
                }
            }
            StepKind::HighlightDetect => {
                let wins = clips::highlight_windows(current, 8)?;
                std::fs::write(
                    run.work.join("highlights.json"),
                    serde_json::to_string(&wins).unwrap_or_else(|_| "[]".into()),
                )?;
            }
            StepKind::ClipBatch => {
                let raw = std::fs::read_to_string(run.work.join("highlights.json"))
                    .unwrap_or_else(|_| "[]".into());
                let wins: Vec<(f64, f64)> = serde_json::from_str(&raw).unwrap_or_default();
                let clip_dir = run.work.join("clips");
                std::fs::create_dir_all(&clip_dir)?;
                let mut clip_meta = Vec::new();
                for (i, (a, b)) in wins.iter().enumerate() {
                    let out = clip_dir.join(format!("clip_{i}.mp4"));
                    clips::export_clip(current, *a, *b, &out, None)?;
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
                    "work": run.work.to_string_lossy(),
                });
                self.with_db(|db| {
                    db.update_job_step(run.job_id, run.step_key, "done", None)?;
                    db.update_job(
                        run.job_id,
                        "awaiting_review",
                        (run.step_index as f64 + 0.5) / run.step_count,
                        Some(&pack.to_string()),
                    )?;
                    Ok(())
                })?;
                return Ok(StepOutcome::Finished(pack));
            }
            StepKind::FitVertical => {
                let out = run.work.join("vertical.mp4");
                let face_meta = run.work.join("face.json");
                let (_, applied) = clips::fit_vertical(current, &out, Some(&face_meta))?;
                if let Some(reason) = applied.skipped_reason() {
                    warnings.push(format!("fit-vertical: {reason}"));
                }
                if clips::face_meta_is_center(&face_meta) {
                    warnings.push("fit-vertical: recorte al centro (sin cara o sin OpenCV)".into());
                }
                if out.is_file() {
                    *current = out;
                }
            }
            StepKind::Thumbnail => {
                let out = run
                    .data_root
                    .join("thumbs")
                    .join(format!("{}.jpg", run.job_id));
                let _ = std::fs::create_dir_all(out.parent().unwrap_or(run.data_root));
                if clips::extract_thumbnail(current, 1.0, &out).is_ok() {
                    let dest = run
                        .data_root
                        .join("exports")
                        .join(format!("{}_{}.jpg", run.preset, run.job_id));
                    let _ = std::fs::create_dir_all(dest.parent().unwrap_or(run.data_root));
                    let _ = std::fs::copy(&out, &dest);
                } else {
                    warnings.push("thumbnail: no se pudo extraer el fotograma".into());
                }
            }
            StepKind::BedMusic => {
                let music = run.data_root.join("music").join("bed.mp3");
                let out = run.work.join("with_bed.mp4");
                match clips::mix_bed_music(current, &music, &out, -18.0) {
                    Ok(()) if out.is_file() => {
                        *current = out;
                    }
                    Ok(()) => {
                        warnings.push("bed-music: salida vacía".into());
                    }
                    Err(e) => {
                        warnings.push(format!("bed-music: {e}"));
                    }
                }
            }
            StepKind::Copywriting => {
                let words = std::fs::read_to_string(run.work.join("words.json"))
                    .unwrap_or_else(|_| r#"{"words":[]}"#.into());
                let copy_path = run.work.join("copy.json");
                clips::write_copy_json(&words, &copy_path)?;
                let dest = run
                    .data_root
                    .join("exports")
                    .join(format!("{}_{}_copy.json", run.preset, run.job_id));
                let _ = std::fs::create_dir_all(dest.parent().unwrap_or(run.data_root));
                let _ = std::fs::copy(&copy_path, &dest);
            }
            StepKind::NoiseReduce => {
                let out = run.work.join("denoised.mp4");
                let applied = clips::noise_reduce(current, &out)?;
                if let Some(reason) = applied.skipped_reason() {
                    warnings.push(format!("noise-reduce: {reason}"));
                }
                if out.is_file() {
                    *current = out;
                }
            }
            StepKind::AutoZoom => {
                let out = run.work.join("zoomed.mp4");
                let face_meta = run.work.join("face.json");
                let applied = clips::light_zoom(current, &out, Some(&face_meta))?;
                if let Some(reason) = applied.skipped_reason() {
                    warnings.push(format!("auto-zoom: {reason}"));
                }
                if out.is_file() {
                    *current = out;
                }
            }
            StepKind::Export => {
                let enc = self.detect_hw_encoder();
                let out_dir = run.data_root.join("exports");
                std::fs::create_dir_all(&out_dir)?;
                let mut out = out_dir.join(format!("{}_{}.mp4", run.preset, run.job_id));
                if current.extension().and_then(|e| e.to_str()) == Some("m4a") {
                    out = out_dir.join(format!("{}_{}.m4a", run.preset, run.job_id));
                }
                steps::export_media(current, &out, &enc)?;
                let mut pack_files = vec![out.clone()];
                let srt = run.work.join("captions.srt");
                let mut srt_dest = out_dir.join(format!("{}_{}.srt", run.preset, run.job_id));
                if srt.is_file() {
                    srt_dest = out_dir.join(format!("{}_{}.srt", run.preset, run.job_id));
                    let _ = std::fs::copy(&srt, &srt_dest);
                    pack_files.push(srt_dest.clone());
                }
                let jpg = out_dir.join(format!("{}_{}.jpg", run.preset, run.job_id));
                if !jpg.is_file() {
                    let thumb = run.work.join("thumb.jpg");
                    if clips::extract_thumbnail(current, 1.0, &thumb).is_ok() {
                        let _ = std::fs::copy(&thumb, &jpg);
                    }
                }
                if jpg.is_file() {
                    pack_files.push(jpg);
                }
                let copyj = out_dir.join(format!("{}_{}_copy.json", run.preset, run.job_id));
                if !copyj.is_file() {
                    if let Ok(words) = std::fs::read_to_string(run.work.join("words.json")) {
                        let copy_path = run.work.join("copy.json");
                        if clips::write_copy_json(&words, &copy_path).is_ok() {
                            let _ = std::fs::copy(&copy_path, &copyj);
                        }
                    }
                }
                if copyj.is_file() {
                    pack_files.push(copyj);
                }
                let zip = out_dir.join(format!("{}_{}.zip", run.preset, run.job_id));
                let zip_ok = clips::zip_pack(&pack_files, &zip).is_ok() && zip.is_file();
                if !zip_ok {
                    warnings.push("zip: no se pudo crear el pack (¿zip en PATH?)".into());
                }
                let ttfps_sec = run.t0.elapsed().as_secs_f64();
                self.with_db(|db| {
                    db.update_job_step(run.job_id, run.step_key, "done", None)?;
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
                return Ok(StepOutcome::Finished(result));
            }
        }
        Ok(StepOutcome::Continue)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use studio_domain::PresetId;

    #[test]
    fn unknown_step_is_error() {
        assert!(parse_step("not-a-real-step").is_err());
    }

    #[test]
    fn every_preset_step_parses() {
        let presets = [
            PresetId::SilenceOnly,
            PresetId::CaptionsOnly,
            PresetId::TalkingHeadShortMvp,
            PresetId::TalkingHeadShort,
            PresetId::PodcastClips,
            PresetId::LongHighlights,
        ];
        for p in presets {
            for s in p.steps() {
                parse_step(s).unwrap_or_else(|e| panic!("{} / {s}: {e}", p.as_str()));
            }
        }
    }
}
