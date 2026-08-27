//! FFmpeg / sidecar pipeline steps.

use crate::encode;
use crate::EngineError;
use std::path::Path;
use std::time::Duration;

const FFPROBE_TIMEOUT: Duration = Duration::from_secs(15);
const SILENCE_CUT_TIMEOUT: Duration = Duration::from_secs(120);
const TRANSCRIBE_TIMEOUT: Duration = Duration::from_secs(30 * 60);

/// Wall clock for silencedetect: decode the whole file. Floor 120s, 3× duration, cap 30 min.
pub fn silence_detect_timeout(duration_sec: f64) -> Duration {
    let dur = if duration_sec.is_finite() && duration_sec > 0.0 {
        duration_sec
    } else {
        0.0
    };
    let secs = (dur * 3.0).clamp(120.0, 30.0 * 60.0);
    Duration::from_secs(secs.ceil() as u64)
}

#[derive(Debug, Clone)]
pub struct KeepRange {
    pub start: f64,
    pub end: f64,
}

pub fn probe(path: &Path) -> Result<serde_json::Value, EngineError> {
    let out = crate::proc::run_timed(
        {
            let mut cmd = crate::proc::ffprobe();
            cmd.args([
                "-v",
                "quiet",
                "-print_format",
                "json",
                "-show_format",
                "-show_streams",
                path.to_str().unwrap_or(""),
            ]);
            cmd
        },
        Some(FFPROBE_TIMEOUT),
    )?;
    if !out.status.success() {
        return Err(crate::proc::failure_error("ffprobe falló", &out));
    }
    serde_json::from_slice(&out.stdout).map_err(|e| EngineError::Msg(e.to_string()))
}

pub fn duration_sec(path: &Path) -> Result<f64, EngineError> {
    let out = crate::proc::run_timed(
        {
            let mut cmd = crate::proc::ffprobe();
            cmd.args([
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                path.to_str().unwrap_or(""),
            ]);
            cmd
        },
        Some(FFPROBE_TIMEOUT),
    )?;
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
    let duration = duration_sec(input)?;
    let timeout = silence_detect_timeout(duration);
    let min_silence_sec = min_silence_ms as f64 / 1000.0;
    let pad_sec = pad_ms as f64 / 1000.0;
    let out = crate::proc::run_timed(
        {
            let mut cmd = crate::proc::ffmpeg();
            cmd.args([
                "-hide_banner",
                "-i",
                input.to_str().unwrap_or(""),
                "-af",
                &format!("silencedetect=noise={threshold_db}dB:d={min_silence_sec}"),
                "-f",
                "null",
                "-",
            ]);
            cmd
        },
        Some(timeout),
    )?;
    let stderr = String::from_utf8_lossy(&out.stderr);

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
        crate::proc::run_checked(
            {
                let mut cmd = crate::proc::ffmpeg();
                cmd.args([
                    "-y",
                    "-i",
                    input.to_str().unwrap_or(""),
                    "-c",
                    "copy",
                    output.to_str().unwrap_or(""),
                ]);
                cmd
            },
            "remux sin cortes falló",
            Some(SILENCE_CUT_TIMEOUT),
        )?;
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
    filter.push_str(&format!("{concats}concat=n={}:v=0:a=1[aout]", keep.len()));

    crate::proc::run_checked(
        {
            let mut cmd = crate::proc::ffmpeg();
            cmd.args([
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
            ]);
            cmd
        },
        "corte de silencios falló",
        Some(SILENCE_CUT_TIMEOUT),
    )?;
    Ok(())
}

pub fn transcribe_sidecar(
    media: &Path,
    language: &str,
    script_path: &Path,
) -> Result<serde_json::Value, EngineError> {
    let py = crate::sidecars::python_bin();
    let mut cmd = crate::proc::command(py.to_string_lossy());
    cmd.arg(script_path).arg(media);
    if !language.is_empty() && language != "auto" {
        cmd.args(["--language", language]);
    }
    let out = crate::proc::run_timed(cmd, Some(TRANSCRIBE_TIMEOUT))
        .map_err(|e| EngineError::Msg(format!("No se pudo arrancar Whisper: {e}")))?;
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
            "La transcripción falló: {}",
            err.chars().take(200).collect::<String>()
        )));
    }
    let parsed: serde_json::Value =
        serde_json::from_str(stdout.trim()).map_err(|e| EngineError::Msg(e.to_string()))?;
    if parsed
        .get("skipped")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
    {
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

pub fn export_encode_args(encoder: &str) -> Vec<String> {
    encode::video_encode_args(encoder, None)
}

pub fn export_media(input: &Path, output: &Path, encoder: &str) -> Result<(), EngineError> {
    let mut last_err = String::from("la exportación falló");
    let candidates = if encoder == "copy" {
        vec!["copy".into()]
    } else {
        let mut c = encode::proxy_encoder_candidates();
        if !c.iter().any(|e| e == encoder) {
            c.insert(0, encoder.to_string());
        }
        c
    };
    for enc in candidates {
        let mut args: Vec<String> = vec![
            "-y".into(),
            "-i".into(),
            input.to_string_lossy().into_owned(),
        ];
        if enc == "copy" {
            args.extend(["-c".into(), "copy".into()]);
        } else {
            args.extend(export_encode_args(&enc));
        }
        args.push(output.to_string_lossy().into_owned());
        let out = crate::proc::run({
            let mut cmd = crate::proc::ffmpeg();
            cmd.args(&args);
            cmd
        })?;
        if out.status.success() {
            return Ok(());
        }
        let _ = std::fs::remove_file(output);
        // Guardar el motivo del último codificador probado: sin esto el usuario
        // sólo veía "export failed" tras recorrer todos los candidatos.
        last_err = format!(
            "{}",
            crate::proc::failure_error(&format!("la exportación falló con {enc}"), &out)
        );
    }
    let fallback = crate::proc::run({
        let mut cmd = crate::proc::ffmpeg();
        cmd.args([
            "-y",
            "-i",
            input.to_str().unwrap_or(""),
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            output.to_str().unwrap_or(""),
        ]);
        cmd
    })?;
    if !fallback.status.success() {
        return Err(EngineError::Msg(last_err));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn export_vaapi_args_upload_frames() {
        let args = export_encode_args("h264_vaapi");
        assert!(args.iter().any(|a| a.contains("hwupload")), "{args:?}");
        assert!(args.contains(&"h264_vaapi".to_string()));
    }

    #[test]
    fn silence_detect_timeout_floor_and_cap() {
        assert_eq!(silence_detect_timeout(10.0).as_secs(), 120);
        assert_eq!(silence_detect_timeout(0.0).as_secs(), 120);
        assert_eq!(silence_detect_timeout(-1.0).as_secs(), 120);
        assert_eq!(silence_detect_timeout(f64::NAN).as_secs(), 120);
        assert_eq!(silence_detect_timeout(60.0).as_secs(), 180);
        assert_eq!(silence_detect_timeout(5.0 * 60.0).as_secs(), 15 * 60);
        assert_eq!(silence_detect_timeout(20.0 * 60.0).as_secs(), 30 * 60);
        assert_eq!(silence_detect_timeout(40.0 * 60.0).as_secs(), 30 * 60);
    }

    #[test]
    fn silence_detect_on_fixture() {
        let fixture =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/speech_silence.m4a");
        if !fixture.is_file() {
            return;
        }
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let out_dir = std::env::temp_dir().join(format!("studio-silence-golden-{stamp}"));
        let _ = std::fs::create_dir_all(&out_dir);
        let out = out_dir.join("cut.m4a");
        let keep = detect_keep_ranges(&fixture, -35.0, 200, 50).expect("detect");
        assert!(!keep.is_empty());
        apply_silence_cut(&fixture, &keep, &out).expect("cut");
        assert!(out.is_file());
        let dur = duration_sec(&out).unwrap_or(0.0);
        assert!(dur > 0.0);
        let _ = std::fs::remove_dir_all(out_dir);
    }
}
