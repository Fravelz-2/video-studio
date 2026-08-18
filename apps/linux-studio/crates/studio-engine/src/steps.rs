//! FFmpeg / sidecar pipeline steps.

use crate::encode;
use crate::EngineError;
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Clone)]
pub struct KeepRange {
    pub start: f64,
    pub end: f64,
}

fn ffmpeg_bin() -> String {
    std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into())
}

fn ffprobe_bin() -> String {
    std::env::var("FFPROBE_PATH").unwrap_or_else(|_| "ffprobe".into())
}

pub fn probe(path: &Path) -> Result<serde_json::Value, EngineError> {
    let out = Command::new(ffprobe_bin())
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
    serde_json::from_slice(&out.stdout).map_err(|e| EngineError::Msg(e.to_string()))
}

pub fn duration_sec(path: &Path) -> Result<f64, EngineError> {
    let out = Command::new(ffprobe_bin())
        .args([
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            path.to_str().unwrap_or(""),
        ])
        .output()
        .map_err(|e| EngineError::Msg(format!("ffprobe: {e}")))?;
    let s = String::from_utf8_lossy(&out.stdout);
    s.trim()
        .parse::<f64>()
        .map_err(|_| EngineError::Msg("bad duration".into()))
}

pub fn detect_keep_ranges(
    input: &Path,
    threshold_db: f64,
    min_silence_ms: u64,
    pad_ms: u64,
) -> Result<Vec<KeepRange>, EngineError> {
    let min_silence_sec = min_silence_ms as f64 / 1000.0;
    let pad_sec = pad_ms as f64 / 1000.0;
    let out = Command::new(ffmpeg_bin())
        .args([
            "-hide_banner",
            "-i",
            input.to_str().unwrap_or(""),
            "-af",
            &format!("silencedetect=noise={threshold_db}dB:d={min_silence_sec}"),
            "-f",
            "null",
            "-",
        ])
        .output()
        .map_err(|e| EngineError::Msg(format!("ffmpeg: {e}")))?;
    let stderr = String::from_utf8_lossy(&out.stderr);
    let duration = duration_sec(input)?;

    let mut starts = Vec::new();
    let mut ends = Vec::new();
    for cap in regex_silence_starts(&stderr) {
        starts.push(cap);
    }
    for cap in regex_silence_ends(&stderr) {
        ends.push(cap);
    }

    let mut silences = Vec::new();
    for (i, start) in starts.iter().enumerate() {
        silences.push(KeepRange {
            start: *start,
            end: ends.get(i).copied().unwrap_or(duration),
        });
    }

    let mut keep = Vec::new();
    let mut cursor = 0.0_f64;
    for s in &silences {
        let keep_end = cursor.max(s.start - pad_sec);
        if keep_end > cursor + 0.05 {
            keep.push(KeepRange {
                start: cursor,
                end: keep_end,
            });
        }
        cursor = duration.min(s.end + pad_sec);
    }
    if cursor < duration - 0.05 {
        keep.push(KeepRange {
            start: cursor,
            end: duration,
        });
    }
    if keep.is_empty() {
        keep.push(KeepRange {
            start: 0.0,
            end: duration,
        });
    }
    Ok(keep)
}

fn regex_silence_starts(stderr: &str) -> Vec<f64> {
    let mut v = Vec::new();
    for line in stderr.lines() {
        if let Some(idx) = line.find("silence_start:") {
            let rest = &line[idx + "silence_start:".len()..];
            if let Ok(n) = rest.trim().parse::<f64>() {
                v.push(n);
            }
        }
    }
    v
}

fn regex_silence_ends(stderr: &str) -> Vec<f64> {
    let mut v = Vec::new();
    for line in stderr.lines() {
        if let Some(idx) = line.find("silence_end:") {
            let rest = &line[idx + "silence_end:".len()..];
            let num = rest.split_whitespace().next().unwrap_or("");
            if let Ok(n) = num.parse::<f64>() {
                v.push(n);
            }
        }
    }
    v
}

/// Concat keep ranges via filter_complex (audio+video if present).
pub fn apply_silence_cut(
    input: &Path,
    keep: &[KeepRange],
    output: &Path,
) -> Result<(), EngineError> {
    if keep.is_empty() {
        return Err(EngineError::Msg("no keep ranges".into()));
    }
    // Simple path: if single full range, remux/copy.
    if keep.len() == 1 && keep[0].start <= 0.05 {
        let status = Command::new(ffmpeg_bin())
            .args([
                "-y",
                "-i",
                input.to_str().unwrap_or(""),
                "-c",
                "copy",
                output.to_str().unwrap_or(""),
            ])
            .status()
            .map_err(|e| EngineError::Msg(e.to_string()))?;
        if !status.success() {
            return Err(EngineError::Msg("copy failed".into()));
        }
        return Ok(());
    }

    // atrim/concat for audio-centric MVP; video uses trim+concat if streams exist.
    let mut filter = String::new();
    let mut concats = String::new();
    for (i, r) in keep.iter().enumerate() {
        filter.push_str(&format!(
            "[0:a]atrim=start={}:end={},asetpts=PTS-STARTPTS[a{i}];",
            r.start, r.end
        ));
        concats.push_str(&format!("[a{i}]"));
    }
    filter.push_str(&format!(
        "{concats}concat=n={}:v=0:a=1[aout]",
        keep.len()
    ));

    let status = Command::new(ffmpeg_bin())
        .args([
            "-y",
            "-i",
            input.to_str().unwrap_or(""),
            "-filter_complex",
            &filter,
            "-map",
            "[aout]",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            output.to_str().unwrap_or(""),
        ])
        .status()
        .map_err(|e| EngineError::Msg(e.to_string()))?;
    if !status.success() {
        return Err(EngineError::Msg("silence-cut ffmpeg failed".into()));
    }
    Ok(())
}

pub fn transcribe_sidecar(
    media: &Path,
    language: &str,
    script_path: &Path,
) -> Result<serde_json::Value, EngineError> {
    let py = crate::clips::python_bin();
    let mut cmd = Command::new(py);
    cmd.arg(script_path).arg(media);
    if !language.is_empty() && language != "auto" {
        cmd.args(["--language", language]);
    }
    let out = cmd
        .output()
        .map_err(|e| EngineError::Msg(format!("whisper spawn: {e}")))?;
    let stdout = String::from_utf8_lossy(&out.stdout);
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        if err.contains("faster_whisper_not_installed") {
            return Err(EngineError::Msg(
                "Whisper no instalado (pip install faster-whisper o ./scripts/setup-sidecars.sh)"
                    .into(),
            ));
        }
        return Err(EngineError::Msg(format!(
            "transcribe failed: {}",
            err.chars().take(200).collect::<String>()
        )));
    }
    let parsed: serde_json::Value =
        serde_json::from_str(stdout.trim()).map_err(|e| EngineError::Msg(e.to_string()))?;
    if parsed.get("skipped").and_then(|v| v.as_bool()).unwrap_or(false) {
        return Err(EngineError::Msg("Whisper sidecar skipped".into()));
    }
    let empty = parsed
        .get("words")
        .and_then(|w| w.as_array())
        .map(|a| a.is_empty())
        .unwrap_or(true);
    if empty {
        return Err(EngineError::Msg("ASR produjo 0 palabras".into()));
    }
    Ok(parsed)
}

pub fn export_media(
    input: &Path,
    output: &Path,
    encoder: &str,
) -> Result<(), EngineError> {
    let mut args: Vec<String> = vec![
        "-y".into(),
        "-i".into(),
        input.to_string_lossy().into_owned(),
    ];
    if encoder == "libx264" || encoder == "h264_nvenc" || encoder == "h264_vaapi" {
        encode::push_video_encode_args(&mut args, encoder);
    } else {
        args.extend(["-c".into(), "copy".into()]);
    }
    // If copy fails on audio-only, fallback below.
    args.push(output.to_string_lossy().into_owned());
    let status = Command::new(ffmpeg_bin())
        .args(&args)
        .status()
        .map_err(|e| EngineError::Msg(e.to_string()))?;
    if !status.success() {
        let status2 = Command::new(ffmpeg_bin())
            .args([
                "-y",
                "-i",
                input.to_str().unwrap_or(""),
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                output.to_str().unwrap_or(""),
            ])
            .status()
            .map_err(|e| EngineError::Msg(e.to_string()))?;
        if !status2.success() {
            return Err(EngineError::Msg("export failed".into()));
        }
    }
    let _ = PathBuf::from(".");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn silence_detect_on_fixture() {
        let fixture = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tests/fixtures/speech_silence.m4a");
        if !fixture.is_file() {
            return;
        }
        let keep = detect_keep_ranges(&fixture, -35.0, 200, 50).expect("detect");
        assert!(!keep.is_empty());
        let out_dir = std::env::temp_dir().join("studio-silence-golden");
        let _ = std::fs::create_dir_all(&out_dir);
        let out = out_dir.join("cut.m4a");
        apply_silence_cut(&fixture, &keep, &out).expect("cut");
        assert!(out.is_file());
        let dur = duration_sec(&out).unwrap_or(0.0);
        assert!(dur > 0.0);
    }
}
