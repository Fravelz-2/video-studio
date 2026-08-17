//! Extra Automate steps (highlights, clips, bed music, packs).

use crate::EngineError;
use std::path::{Path, PathBuf};
use std::process::Command;

fn ffmpeg() -> String {
    std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into())
}

/// Speech-density peaks via ffmpeg silencedetect inverse (simple windows).
pub fn highlight_windows(input: &Path, max_clips: usize) -> Result<Vec<(f64, f64)>, EngineError> {
    let keep = crate::steps::detect_keep_ranges(input, -40.0, 300, 80)?;
    let mut windows: Vec<(f64, f64)> = keep
        .into_iter()
        .map(|r| (r.start, r.end))
        .filter(|(a, b)| b - a >= 1.5)
        .collect();
    windows.sort_by(|a, b| (b.1 - b.0).partial_cmp(&(a.1 - a.0)).unwrap());
    windows.truncate(max_clips.max(1));
    windows.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap());
    if windows.is_empty() {
        let dur = crate::steps::duration_sec(input)?;
        windows.push((0.0, dur.min(30.0)));
    }
    Ok(windows)
}

pub fn export_clip(
    input: &Path,
    start: f64,
    end: f64,
    output: &Path,
) -> Result<(), EngineError> {
    let dur = (end - start).max(0.1);
    let mut cmd = crate::proc::command(ffmpeg());
    cmd.args([
        "-y",
        "-ss",
        &format!("{start:.3}"),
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
        output.to_str().unwrap_or(""),
    ]);
    let status = crate::proc::run_status(cmd)?;
    if !status.success() {
        let mut cmd2 = crate::proc::command(ffmpeg());
        cmd2.args([
            "-y",
            "-ss",
            &format!("{start:.3}"),
            "-i",
            input.to_str().unwrap_or(""),
            "-t",
            &format!("{dur:.3}"),
            "-c:a",
            "aac",
            output.to_str().unwrap_or(""),
        ]);
        let status2 = crate::proc::run_status(cmd2)?;
        if !status2.success() {
            return Err(EngineError::Msg("clip export failed".into()));
        }
    }
    Ok(())
}

pub fn extract_thumbnail(input: &Path, at_sec: f64, output: &Path) -> Result<(), EngineError> {
    let mut cmd = crate::proc::command(ffmpeg());
    cmd.args([
        "-y",
        "-ss",
        &format!("{at_sec:.3}"),
        "-i",
        input.to_str().unwrap_or(""),
        "-frames:v",
        "1",
        output.to_str().unwrap_or(""),
    ]);
    let status = crate::proc::run_status(cmd)?;
    if !status.success() {
        return Err(EngineError::Msg("thumbnail failed".into()));
    }
    Ok(())
}

pub fn mix_bed_music(
    voice: &Path,
    music: &Path,
    output: &Path,
    music_db: f64,
) -> Result<(), EngineError> {
    if !music.is_file() {
        std::fs::copy(voice, output)?;
        return Ok(());
    }
    let filter = format!(
        "[1:a]volume={music_db}dB[m];[0:a][m]amix=inputs=2:duration=first:dropout_transition=2[a]"
    );
    let mut cmd = crate::proc::command(ffmpeg());
    cmd.args([
        "-y",
        "-i",
        voice.to_str().unwrap_or(""),
        "-i",
        music.to_str().unwrap_or(""),
        "-filter_complex",
        &filter,
        "-map",
        "[a]",
        "-c:a",
        "aac",
        output.to_str().unwrap_or(""),
    ]);
    let status = crate::proc::run_status(cmd)?;
    if !status.success() {
        std::fs::copy(voice, output)?;
    }
    Ok(())
}

pub fn fit_vertical(input: &Path, output: &Path) -> Result<(), EngineError> {
    let mut cmd = crate::proc::command(ffmpeg());
    cmd.args([
        "-y",
        "-i",
        input.to_str().unwrap_or(""),
        "-vf",
        "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-c:a",
        "copy",
        output.to_str().unwrap_or(""),
    ]);
    let status = crate::proc::run_status(cmd)?;
    if !status.success() {
        std::fs::copy(input, output)?;
    }
    Ok(())
}

/// Zip outputs with `zip` CLI (optional).
pub fn zip_pack(files: &[PathBuf], zip_path: &Path) -> Result<(), EngineError> {
    if files.is_empty() {
        return Ok(());
    }
    let mut args = vec!["-j".to_string(), zip_path.to_string_lossy().into_owned()];
    for f in files {
        args.push(f.to_string_lossy().into_owned());
    }
    let status = Command::new("zip")
        .args(&args)
        .status()
        .map_err(|e| EngineError::Msg(format!("zip: {e}")))?;
    if !status.success() {
        return Err(EngineError::Msg("zip failed".into()));
    }
    Ok(())
}

pub fn has_video(input: &Path) -> bool {
    crate::steps::probe(input)
        .ok()
        .and_then(|p| p.get("streams").and_then(|s| s.as_array()).cloned())
        .map(|a| {
            a.iter()
                .any(|st| st.get("codec_type") == Some(&serde_json::json!("video")))
        })
        .unwrap_or(false)
}

pub fn burn_captions(input: &Path, srt: &Path, output: &Path) -> Result<(), EngineError> {
    if !srt.is_file() || !has_video(input) {
        std::fs::copy(input, output)?;
        return Ok(());
    }
    let srt_esc = srt
        .to_string_lossy()
        .replace('\\', "\\\\")
        .replace(':', "\\:")
        .replace('\'', "\\'");
    let vf = format!("subtitles='{srt_esc}'");
    let mut cmd = crate::proc::command(ffmpeg());
    cmd.args([
        "-y",
        "-i",
        input.to_str().unwrap_or(""),
        "-vf",
        &vf,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-c:a",
        "copy",
        output.to_str().unwrap_or(""),
    ]);
    let status = crate::proc::run_status(cmd)?;
    if !status.success() {
        std::fs::copy(input, output)?;
    }
    Ok(())
}

pub fn noise_reduce(input: &Path, output: &Path) -> Result<(), EngineError> {
    let mut cmd = crate::proc::command(ffmpeg());
    cmd.args(["-y", "-i", input.to_str().unwrap_or("")]);
    if has_video(input) {
        cmd.args(["-af", "afftdn=nr=8", "-c:v", "copy", "-c:a", "aac"]);
    } else {
        cmd.args(["-af", "afftdn=nr=8", "-c:a", "aac"]);
    }
    cmd.arg(output.to_str().unwrap_or(""));
    let status = crate::proc::run_status(cmd)?;
    if !status.success() {
        std::fs::copy(input, output)?;
    }
    Ok(())
}

/// Cheap 6% punch-in (honest auto-zoom, not face tracking).
pub fn light_zoom(input: &Path, output: &Path) -> Result<(), EngineError> {
    if !has_video(input) {
        std::fs::copy(input, output)?;
        return Ok(());
    }
    let mut cmd = crate::proc::command(ffmpeg());
    cmd.args([
        "-y",
        "-i",
        input.to_str().unwrap_or(""),
        "-vf",
        "scale=iw*1.06:ih*1.06,crop=iw/1.06:ih/1.06",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-c:a",
        "copy",
        output.to_str().unwrap_or(""),
    ]);
    let status = crate::proc::run_status(cmd)?;
    if !status.success() {
        std::fs::copy(input, output)?;
    }
    Ok(())
}

pub fn write_copy_json(words_json: &str, out: &Path) -> Result<(), EngineError> {
    let v: serde_json::Value =
        serde_json::from_str(words_json).unwrap_or_else(|_| serde_json::json!({"words":[]}));
    let words = v
        .get("words")
        .and_then(|w| w.as_array())
        .cloned()
        .unwrap_or_default();
    let text: String = words
        .iter()
        .filter_map(|w| w.get("text").and_then(|t| t.as_str()))
        .take(24)
        .collect::<Vec<_>>()
        .join(" ");
    let title = text
        .split_whitespace()
        .take(8)
        .collect::<Vec<_>>()
        .join(" ");
    let copy = serde_json::json!({
        "title": if title.is_empty() { "Talking Head" } else { title.as_str() },
        "description": text,
        "source": "heuristic",
    });
    std::fs::write(out, serde_json::to_string_pretty(&copy).unwrap_or_else(|_| "{}".into()))?;
    Ok(())
}

pub fn write_srt_stub(words_json: &str, out: &Path) -> Result<(), EngineError> {
    let v: serde_json::Value =
        serde_json::from_str(words_json).unwrap_or_else(|_| serde_json::json!({"words":[]}));
    let words = v.get("words").and_then(|w| w.as_array()).cloned().unwrap_or_default();
    let mut srt = String::new();
    let mut cue = 0usize;
    let mut buf: Vec<String> = Vec::new();
    let mut cue_start = 0.0_f64;
    let mut cue_end = 0.0_f64;
    let flush = |cue: &mut usize,
                 buf: &mut Vec<String>,
                 start: f64,
                 end: f64,
                 srt: &mut String| {
        if buf.is_empty() {
            return;
        }
        *cue += 1;
        srt.push_str(&format!(
            "{}\n{} --> {}\n{}\n\n",
            *cue,
            ts(start),
            ts(end.max(start + 0.3)),
            buf.join(" ").trim()
        ));
        buf.clear();
    };
    for w in &words {
        let start = w.get("start").and_then(|x| x.as_f64()).unwrap_or(cue_end);
        let end = w.get("end").and_then(|x| x.as_f64()).unwrap_or(start + 0.4);
        let text = w.get("text").and_then(|x| x.as_str()).unwrap_or("").trim();
        if text.is_empty() {
            continue;
        }
        if buf.is_empty() {
            cue_start = start;
        }
        if !buf.is_empty() && (end - cue_start >= 3.0 || buf.len() >= 8) {
            flush(&mut cue, &mut buf, cue_start, cue_end, &mut srt);
            cue_start = start;
        }
        buf.push(text.to_string());
        cue_end = end;
    }
    flush(&mut cue, &mut buf, cue_start, cue_end, &mut srt);
    if srt.is_empty() {
        srt.push_str("1\n00:00:00,000 --> 00:00:01,000\n\n");
    }
    std::fs::write(out, srt)?;
    Ok(())
}

fn ts(sec: f64) -> String {
    let ms = ((sec * 1000.0) as u64) % 1000;
    let s = (sec as u64) % 60;
    let m = ((sec as u64) / 60) % 60;
    let h = (sec as u64) / 3600;
    format!("{h:02}:{m:02}:{s:02},{ms:03}")
}
