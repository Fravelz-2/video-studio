//! Extra Automate steps (highlights, clips, bed music, packs).

use crate::encode;
use crate::EngineError;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

fn ffmpeg() -> String {
    std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into())
}

/// Resultado de un paso que puede degradarse a copiar la entrada tal cual.
/// Devolver `Skipped` en vez de `Ok(())` es lo que permite avisar al usuario:
/// antes un fallo de FFmpeg producía un job "completado" sin el efecto pedido.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StepApplied {
    Applied,
    Skipped(String),
}

impl StepApplied {
    pub fn skipped_reason(&self) -> Option<&str> {
        match self {
            StepApplied::Applied => None,
            StepApplied::Skipped(reason) => Some(reason),
        }
    }
}

/// Re-encode with HW candidates when possible; falls back to libx264.
/// Complex filter_complex graphs that cannot use `video_encode_args` should call
/// `encode::first_working_encoder` with `push_video_encode_args` instead.
fn run_video_reencode(
    mut build: impl FnMut(&str) -> Command,
    err: &str,
) -> Result<(), EngineError> {
    let used = encode::first_working_encoder(|enc| {
        let status = crate::proc::run_status(build(enc));
        matches!(status, Ok(s) if s.success())
    });
    if used.is_some() {
        Ok(())
    } else {
        Err(EngineError::Msg(err.into()))
    }
}

/// Speech-density peaks via ffmpeg silencedetect inverse (simple windows).
pub fn highlight_windows(input: &Path, max_clips: usize) -> Result<Vec<(f64, f64)>, EngineError> {
    let keep = crate::steps::detect_keep_ranges(input, -40.0, 300, 80)?;
    let mut windows: Vec<(f64, f64)> = keep
        .into_iter()
        .map(|r| (r.start, r.end))
        .filter(|(a, b)| b - a >= 1.5)
        .collect();
    windows.sort_by(|a, b| (b.1 - b.0).total_cmp(&(a.1 - a.0)));
    windows.truncate(max_clips.max(1));
    windows.sort_by(|a, b| a.0.total_cmp(&b.0));
    if windows.is_empty() {
        let dur = crate::steps::duration_sec(input)?;
        windows.push((0.0, dur.min(30.0)));
    }
    Ok(windows)
}

/// Solid / gradient / still / looped-video segment + silent audio for timeline gaps.
/// Six-digit hex (no prefix) for lavfi `color=` / `gradients=` — never raw user strings.
fn sanitize_bg_hex(s: &str) -> String {
    let t = s.trim();
    let lower = t.to_ascii_lowercase();
    match lower.as_str() {
        "white" => return "ffffff".into(),
        "black" => return "000000".into(),
        "red" => return "ff0000".into(),
        "green" => return "00ff00".into(),
        "blue" => return "0000ff".into(),
        "yellow" => return "ffff00".into(),
        "cyan" => return "00ffff".into(),
        "magenta" => return "ff00ff".into(),
        "gray" | "grey" => return "808080".into(),
        "orange" => return "ffa500".into(),
        _ => {}
    }
    let hex = if let Some(h) = lower.strip_prefix('#') {
        h
    } else if let Some(h) = lower.strip_prefix("0x") {
        h
    } else {
        return "000000".into();
    };
    if (hex.len() == 6 || hex.len() == 8) && hex.chars().all(|c| c.is_ascii_hexdigit()) {
        hex[..6].to_string()
    } else {
        "000000".into()
    }
}

#[derive(Debug)]
pub(crate) struct BackgroundExport {
    pub bg_kind: String,
    pub hex0: String,
    pub hex1: String,
    pub media_path: Option<PathBuf>,
    pub fit: String,
}

/// Validate `composition.background` before FFmpeg: paths under `data_root`, hex allowlist.
pub(crate) fn prepare_background_export(
    bg: &serde_json::Value,
    data_root: &Path,
) -> Result<BackgroundExport, EngineError> {
    let bg_kind = bg
        .get("type")
        .and_then(|t| t.as_str())
        .unwrap_or("color")
        .to_string();
    let hex0 = sanitize_bg_hex(
        bg.get("color")
            .and_then(|c| c.as_str())
            .unwrap_or("#000000"),
    );
    let hex1 = sanitize_bg_hex(
        bg.get("color2")
            .and_then(|c| c.as_str())
            .unwrap_or("#1a1a2e"),
    );
    let fit = bg
        .get("fit")
        .and_then(|f| f.as_str())
        .unwrap_or("cover")
        .to_string();
    let path = bg.get("path").and_then(|p| p.as_str()).unwrap_or("");
    let media_path = if (bg_kind == "image" || bg_kind == "video") && !path.is_empty() {
        Some(crate::fs_guard::validate_media_path(
            data_root,
            Path::new(path),
        )?)
    } else {
        None
    };
    Ok(BackgroundExport {
        bg_kind,
        hex0,
        hex1,
        media_path,
        fit,
    })
}

pub fn export_background_segment(
    bg: &serde_json::Value,
    duration: f64,
    output: &Path,
    width: i32,
    height: i32,
    data_root: &Path,
) -> Result<(), EngineError> {
    let dur = duration.max(0.05);
    let w = width.max(2);
    let h = height.max(2);
    let prepared = prepare_background_export(bg, data_root)?;
    let c0 = &prepared.hex0;
    let c1 = &prepared.hex1;

    let scale_pad = if prepared.fit == "contain" {
        format!(
            "scale={w}:{h}:force_original_aspect_ratio=decrease,\
             pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:0x{c0},setsar=1,format=yuv420p"
        )
    } else {
        format!(
            "scale={w}:{h}:force_original_aspect_ratio=increase,\
             crop={w}:{h},setsar=1,format=yuv420p"
        )
    };

    let mut cmd = crate::proc::command(ffmpeg());
    cmd.arg("-y");

    match prepared.bg_kind.as_str() {
        "gradient" => {
            let lavfi = format!(
                "gradients=s={w}x{h}:c0=0x{c0}:c1=0x{c1}:x0=0:y0=0:x1=0:y1={h}:d={dur:.3},format=yuv420p"
            );
            cmd.args(["-f", "lavfi", "-i", &lavfi]);
        }
        "image" if prepared.media_path.is_some() => {
            let path = prepared.media_path.as_ref().unwrap();
            cmd.arg("-loop")
                .arg("1")
                .arg("-i")
                .arg(path)
                .arg("-vf")
                .arg(&scale_pad);
        }
        "video" if prepared.media_path.is_some() => {
            let path = prepared.media_path.as_ref().unwrap();
            cmd.arg("-stream_loop")
                .arg("-1")
                .arg("-i")
                .arg(path)
                .arg("-vf")
                .arg(&scale_pad)
                .arg("-an");
        }
        _ => {
            let lavfi = format!("color=c=0x{c0}:s={w}x{h}:d={dur:.3},format=yuv420p");
            cmd.args(["-f", "lavfi", "-i", &lavfi]);
        }
    }

    cmd.args([
        "-f",
        "lavfi",
        "-i",
        "anullsrc=channel_layout=stereo:sample_rate=48000",
        "-t",
        &format!("{dur:.3}"),
    ]);
    for arg in encode::video_encode_args("libx264", None) {
        cmd.arg(arg);
    }
    cmd.args([
        "-c:a",
        "aac",
        "-shortest",
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        output.to_str().unwrap_or(""),
    ]);
    let status = crate::proc::run_status(cmd)?;
    if !status.success() {
        return Err(EngineError::Msg(
            "no se pudo rellenar el hueco de fondo".into(),
        ));
    }
    Ok(())
}

/// Solid black video + silent audio (utility wrapper).
#[allow(dead_code)]
pub fn export_black_segment(
    duration: f64,
    output: &Path,
    width: i32,
    height: i32,
) -> Result<(), EngineError> {
    let bg = serde_json::json!({"type": "color", "color": "#000000"});
    export_background_segment(&bg, duration, output, width, height, &std::env::temp_dir())
}

pub fn export_clip(
    input: &Path,
    start: f64,
    end: f64,
    output: &Path,
    extra_vf: Option<&str>,
) -> Result<(), EngineError> {
    export_clip_with_speed(input, start, end, output, extra_vf, 1.0)
}

pub fn path_looks_like_image(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .as_deref(),
        Some("png" | "jpg" | "jpeg" | "webp" | "bmp")
    )
}

/// `-loop 1` + silent AAC so a PNG/JPEG holds for `duration` seconds.
pub fn still_clip_input_args(path: &Path, duration: f64) -> Vec<String> {
    let dur = duration.max(0.05);
    vec![
        "-loop".into(),
        "1".into(),
        "-i".into(),
        path.to_string_lossy().into_owned(),
        "-f".into(),
        "lavfi".into(),
        "-i".into(),
        "anullsrc=channel_layout=stereo:sample_rate=48000".into(),
        "-t".into(),
        format!("{dur:.3}"),
        "-shortest".into(),
    ]
}

/// `speed` > 1 fast-forwards: consumes `(end-start)` of source into shorter output via setpts/atempo.
/// Callers that store timeline duration `D` at speed `S` should pass source span `end = start + D*S`
/// and `speed = S` so the encoded segment lasts `D`.
/// `volume` is linear gain (1.0 = unity). `fade_in` / `fade_out` are seconds of afade at edges.
pub fn export_clip_with_speed(
    input: &Path,
    start: f64,
    end: f64,
    output: &Path,
    extra_vf: Option<&str>,
    speed: f64,
) -> Result<(), EngineError> {
    export_clip_with_speed_audio(input, start, end, output, extra_vf, speed, 1.0, 0.0, 0.0)
}

// Traducción directa de la lista de flags de FFmpeg para un segmento; agrupar
// esto en un struct sólo añadiría una capa que hay que desempaquetar igual.
#[allow(clippy::too_many_arguments)]
pub fn export_clip_with_speed_audio(
    input: &Path,
    start: f64,
    end: f64,
    output: &Path,
    extra_vf: Option<&str>,
    speed: f64,
    volume: f64,
    fade_in: f64,
    fade_out: f64,
) -> Result<(), EngineError> {
    let speed = if speed.is_finite() && speed > 0.01 {
        speed.clamp(0.25, 4.0)
    } else {
        1.0
    };
    let volume = if volume.is_finite() {
        volume.clamp(0.0, 1.5)
    } else {
        1.0
    };
    let fade_in = if fade_in.is_finite() {
        fade_in.max(0.0)
    } else {
        0.0
    };
    let fade_out = if fade_out.is_finite() {
        fade_out.max(0.0)
    } else {
        0.0
    };
    let need_speed = (speed - 1.0).abs() > 0.01;
    let need_audio = (volume - 1.0).abs() > 0.01 || fade_in > 1e-3 || fade_out > 1e-3;
    let vf_on = extra_vf.map(|s| !s.is_empty()).unwrap_or(false) || need_speed;
    let dur = (end - start).max(0.1);
    let out_dur = if need_speed { dur / speed } else { dur };
    let still = path_looks_like_image(input);
    if !still && !vf_on && !need_audio {
        let mut copy = crate::proc::command(ffmpeg());
        copy.args([
            "-y",
            "-ss",
            &format!("{start:.3}"),
            "-i",
            input.to_str().unwrap_or(""),
            "-t",
            &format!("{dur:.3}"),
            "-c",
            "copy",
            "-avoid_negative_ts",
            "make_zero",
            output.to_str().unwrap_or(""),
        ]);
        if crate::proc::run_status(copy)
            .map(|s| s.success())
            .unwrap_or(false)
        {
            return Ok(());
        }
        let _ = std::fs::remove_file(output);
    }
    let mut vf_parts: Vec<String> = Vec::new();
    if need_speed && !still {
        vf_parts.push(format!("setpts=PTS/{speed:.6}"));
    }
    if let Some(extra) = extra_vf.filter(|s| !s.is_empty()) {
        vf_parts.push(extra.to_string());
    }
    let vf_joined = vf_parts.join(",");
    let vf = if vf_joined.is_empty() {
        None
    } else {
        Some(vf_joined.as_str())
    };
    let mut af_parts: Vec<String> = Vec::new();
    if !still {
        if need_speed {
            af_parts.push(atempo_filter(speed));
        }
        if let Some(audio) = clip_audio_af(volume, fade_in, fade_out, out_dur) {
            af_parts.push(audio);
        }
    }
    let af_joined = af_parts.join(",");
    let af = if af_joined.is_empty() {
        None
    } else {
        Some(af_joined)
    };
    let out = output.to_path_buf();
    let inp = input.to_path_buf();
    run_video_reencode(
        |enc| {
            let _ = std::fs::remove_file(&out);
            let mut cmd = crate::proc::command(ffmpeg());
            cmd.arg("-y");
            if still {
                for arg in still_clip_input_args(&inp, out_dur) {
                    cmd.arg(arg);
                }
            } else {
                cmd.args([
                    "-ss",
                    &format!("{start:.3}"),
                    "-i",
                    inp.to_str().unwrap_or(""),
                    "-t",
                    &format!("{dur:.3}"),
                ]);
            }
            for arg in encode::video_encode_args(enc, vf) {
                cmd.arg(arg);
            }
            if let Some(ref a) = af {
                cmd.args(["-af", a.as_str()]);
            }
            if still {
                cmd.args(["-map", "0:v:0", "-map", "1:a:0"]);
            }
            cmd.args(["-c:a", "aac", out.to_str().unwrap_or("")]);
            cmd
        },
        "el recorte del clip falló",
    )
}

fn atempo_filter(speed: f64) -> String {
    // atempo accepts 0.5–2.0; chain for wider range.
    let mut remaining = speed;
    let mut parts = Vec::new();
    while remaining > 2.0 + 1e-6 {
        parts.push("atempo=2.0".to_string());
        remaining /= 2.0;
    }
    while remaining < 0.5 - 1e-6 {
        parts.push("atempo=0.5".to_string());
        remaining /= 0.5;
    }
    parts.push(format!("atempo={remaining:.6}"));
    parts.join(",")
}

/// Build `-af` chain pieces for clip volume + edge fades (timeline/out duration).
pub fn clip_audio_af(volume: f64, fade_in: f64, fade_out: f64, out_dur: f64) -> Option<String> {
    let volume = if volume.is_finite() {
        volume.clamp(0.0, 1.5)
    } else {
        1.0
    };
    let fade_in = if fade_in.is_finite() {
        fade_in.max(0.0)
    } else {
        0.0
    };
    let fade_out = if fade_out.is_finite() {
        fade_out.max(0.0)
    } else {
        0.0
    };
    let out_dur = out_dur.max(0.05);
    let mut af_parts: Vec<String> = Vec::new();
    if (volume - 1.0).abs() > 0.01 {
        af_parts.push(format!("volume={volume:.3}"));
    }
    if fade_in > 1e-3 {
        let d = fade_in.min(out_dur * 0.49);
        af_parts.push(format!("afade=t=in:st=0:d={d:.3}"));
    }
    if fade_out > 1e-3 {
        let d = fade_out.min(out_dur * 0.49);
        let st = (out_dur - d).max(0.0);
        af_parts.push(format!("afade=t=out:st={st:.3}:d={d:.3}"));
    }
    if af_parts.is_empty() {
        None
    } else {
        Some(af_parts.join(","))
    }
}

/// Mix main timeline audio with extra audio/music clips positioned on the timeline.
pub struct ExtraAudioMix {
    pub path: PathBuf,
    pub timeline_start: f64,
    pub clip_start: f64,
    pub duration: f64,
    pub volume: f64,
    pub speed: f64,
    pub fade_in: f64,
    pub fade_out: f64,
}

fn extra_audio_branch(input_idx: usize, extra: &ExtraAudioMix, volume: f64) -> String {
    let speed = if extra.speed.is_finite() && extra.speed > 0.01 {
        extra.speed.clamp(0.25, 4.0)
    } else {
        1.0
    };
    let src_dur = (extra.duration * speed).max(0.05);
    let delay_ms = (extra.timeline_start.max(0.0) * 1000.0) as i64;
    let lbl = format!("[a{input_idx}]");
    let mut parts = vec![
        format!(
            "[{input_idx}:a]atrim=start={:.3}:duration={src_dur:.3}",
            extra.clip_start
        ),
        "asetpts=PTS-STARTPTS".to_string(),
    ];
    if (speed - 1.0).abs() > 0.01 {
        parts.push(atempo_filter(speed));
    }
    parts.push(format!("adelay={delay_ms}|{delay_ms}"));
    parts.push("aresample=48000".into());
    parts.push("aformat=sample_fmts=fltp:channel_layouts=stereo".into());
    if let Some(af) = clip_audio_af(volume, extra.fade_in, extra.fade_out, extra.duration) {
        parts.push(af);
    }
    format!("{}{lbl}", parts.join(","))
}

pub fn mix_timeline_audio(
    main_video: &Path,
    extras: &[ExtraAudioMix],
    voice_pct: f64,
    music_pct: f64,
    output: &Path,
) -> Result<(), EngineError> {
    let voice_vol = (voice_pct / 100.0).clamp(0.0, 1.5);
    let music_vol = (music_pct / 100.0).clamp(0.0, 1.5);

    if extras.is_empty() && (voice_vol - 1.0).abs() < 0.01 {
        std::fs::copy(main_video, output)?;
        return Ok(());
    }

    let mut cmd = crate::proc::command(ffmpeg());
    cmd.arg("-y").arg("-i").arg(main_video);
    for extra in extras {
        cmd.arg("-i").arg(&extra.path);
    }

    let mut filter = format!(
        "[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume={voice_vol:.3}[a0]"
    );
    let mut labels = vec!["[a0]".to_string()];
    for (i, extra) in extras.iter().enumerate() {
        let vol = (music_vol * extra.volume.clamp(0.0, 1.5)).clamp(0.0, 1.5);
        let branch = extra_audio_branch(i + 1, extra, vol);
        filter.push(';');
        filter.push_str(&branch);
        labels.push(format!("[a{}]", i + 1));
    }
    let inputs = labels.len();
    filter.push_str(&format!(
        ";{}amix=inputs={inputs}:duration=longest:dropout_transition=2:normalize=0[aout]",
        labels.join("")
    ));

    cmd.args([
        "-filter_complex",
        &filter,
        "-map",
        "0:v",
        "-map",
        "[aout]",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        output.to_str().unwrap_or(""),
    ]);
    let status = crate::proc::run_status(cmd)?;
    if !status.success() {
        return Err(EngineError::Msg("mix de audio extra falló".into()));
    }
    Ok(())
}

fn overlay_clip_vf(idx: usize, start: f64, speed: f64, vf_prefix: &str) -> String {
    let speed = if speed.is_finite() && speed > 0.01 {
        speed.clamp(0.25, 4.0)
    } else {
        1.0
    };
    let prefix = if vf_prefix.is_empty() {
        String::new()
    } else if vf_prefix.ends_with(',') {
        vf_prefix.to_string()
    } else {
        format!("{vf_prefix},")
    };
    format!("[{idx}:v]{prefix}setpts=(PTS-STARTPTS)/{speed:.6}+{start:.3}/TB,format=yuv420p")
}

#[derive(Clone, Debug)]
pub struct OverlaySpec {
    pub path: PathBuf,
    pub start: f64,
    pub source_in: f64,
    pub duration: f64,
    pub speed: f64,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub rotation: f64,
    pub opacity: f64,
    /// Optional vf before setpts (filters/mask/360). Empty = none.
    pub vf_prefix: String,
}

/// Stack extra video tracks over the concat. Later clips paint on top.
pub fn overlay_video_clips(
    base: &Path,
    extras: &[OverlaySpec],
    output: &Path,
) -> Result<(), EngineError> {
    if extras.is_empty() {
        std::fs::copy(base, output)?;
        return Ok(());
    }

    let mut filter = String::new();
    let mut prev = String::from("[0:v]");
    for (i, spec) in extras.iter().enumerate() {
        let idx = i + 1;
        let end = spec.start + spec.duration;
        let delayed = format!("dl{i}");
        let scaled = format!("sc{i}");
        let out = format!("ov{i}");
        let vf = overlay_clip_vf(idx, spec.start, spec.speed, &spec.vf_prefix);
        let w = spec.w.clamp(0.02, 2.0);
        let h = spec.h.clamp(0.02, 2.0);
        let x = spec.x.clamp(-1.0, 1.0);
        let y = spec.y.clamp(-1.0, 1.0);
        let identity = x.abs() < 1e-4
            && y.abs() < 1e-4
            && (w - 1.0).abs() < 1e-4
            && (h - 1.0).abs() < 1e-4
            && spec.rotation.abs() < 1e-3
            && (spec.opacity - 1.0).abs() < 1e-3;
        if identity {
            filter.push_str(&format!(
                "{vf}[{delayed}];\
                 [{delayed}]{prev}scale2ref[{scaled}][rf{i}];\
                 [rf{i}][{scaled}]overlay=0:0:eof_action=pass:enable='between(t,{start:.3},{end:.3})'[{out}];",
                start = spec.start,
            ));
        } else {
            let rot = if spec.rotation.abs() >= 0.05 {
                let rad = spec.rotation.clamp(-180.0, 180.0) * std::f64::consts::PI / 180.0;
                format!("rotate={rad:.4}:ow=rotw:oh=roth:c=none,")
            } else {
                String::new()
            };
            let alpha = if (spec.opacity - 1.0).abs() >= 0.01 {
                format!(
                    "format=yuva420p,colorchannelmixer=aa={:.3},",
                    spec.opacity.clamp(0.0, 1.0)
                )
            } else {
                String::new()
            };
            filter.push_str(&format!(
                "{vf}[{delayed}];\
                 [{delayed}]{rot}{alpha}scale=iw*{w:.4}:ih*{h:.4}[{scaled}];\
                 {prev}[{scaled}]overlay=x='W*{x:.4}':y='H*{y:.4}':eof_action=pass:enable='between(t,{start:.3},{end:.3})'[{out}];",
                start = spec.start,
            ));
        }
        prev = format!("[{out}]");
    }
    if filter.ends_with(';') {
        filter.pop();
    }

    let map_v = prev.clone();
    let filter_owned = filter;
    let out = output.to_path_buf();
    let base_owned = base.to_path_buf();
    let extras_owned: Vec<_> = extras.to_vec();
    // filter_complex overlay: use push_video_encode_args (no vf merge).
    let used = encode::first_working_encoder(|enc| {
        let _ = std::fs::remove_file(&out);
        let mut cmd = crate::proc::command(ffmpeg());
        cmd.arg("-y").arg("-i").arg(&base_owned);
        for spec in &extras_owned {
            let speed = if spec.speed.is_finite() && spec.speed > 0.01 {
                spec.speed.clamp(0.25, 4.0)
            } else {
                1.0
            };
            let src_dur = (spec.duration * speed).max(0.05);
            cmd.args([
                "-ss",
                &format!("{:.3}", spec.source_in),
                "-t",
                &format!("{src_dur:.3}"),
                "-i",
                spec.path.to_str().unwrap_or(""),
            ]);
        }
        cmd.args([
            "-filter_complex",
            &filter_owned,
            "-map",
            &map_v,
            "-map",
            "0:a?",
        ]);
        let mut enc_args = Vec::new();
        encode::push_video_encode_args(&mut enc_args, enc);
        for a in enc_args {
            cmd.arg(a);
        }
        cmd.args(["-c:a", "copy", out.to_str().unwrap_or("")]);
        matches!(crate::proc::run_status(cmd), Ok(s) if s.success())
    });
    if used.is_none() {
        let _ = std::fs::remove_file(output);
        return Err(EngineError::Msg(
            "superposición de pistas de vídeo extra falló".into(),
        ));
    }
    Ok(())
}

pub fn extract_thumbnail(input: &Path, at_sec: f64, output: &Path) -> Result<(), EngineError> {
    let try_at = |t: f64| -> Result<(), EngineError> {
        let mut cmd = crate::proc::command(ffmpeg());
        cmd.args([
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-ss",
            &format!("{t:.3}"),
            "-i",
            input.to_str().unwrap_or(""),
            "-frames:v",
            "1",
            "-an",
            "-q:v",
            "5",
            output.to_str().unwrap_or(""),
        ]);
        crate::proc::run_checked(cmd, "miniatura", Some(Duration::from_secs(20)))?;
        if output.is_file() {
            Ok(())
        } else {
            Err(EngineError::Msg("no se pudo generar la miniatura".into()))
        }
    };
    if try_at(at_sec).is_ok() {
        return Ok(());
    }
    let _ = std::fs::remove_file(output);
    if at_sec > 0.05 && try_at(0.0).is_ok() {
        return Ok(());
    }
    let _ = std::fs::remove_file(output);
    Err(EngineError::Msg("no se pudo generar la miniatura".into()))
}

#[allow(clippy::too_many_arguments)]
pub fn extract_audio_span(
    input: &Path,
    start: f64,
    end: f64,
    output: &Path,
    volume: f64,
    speed: f64,
    fade_in: f64,
    fade_out: f64,
) -> Result<(), EngineError> {
    let start = start.max(0.0);
    let speed = if speed.is_finite() && speed > 0.01 {
        speed.clamp(0.25, 4.0)
    } else {
        1.0
    };
    let dur = (end - start).max(0.05);
    let out_dur = dur / speed;
    let mut cmd = crate::proc::command(ffmpeg());
    cmd.args([
        "-y",
        "-ss",
        &format!("{start:.3}"),
        "-i",
        input.to_str().unwrap_or(""),
        "-t",
        &format!("{dur:.3}"),
        "-vn",
    ]);
    let mut af_parts: Vec<String> = Vec::new();
    if (speed - 1.0).abs() > 0.01 {
        af_parts.push(atempo_filter(speed));
    }
    if let Some(audio) = clip_audio_af(volume, fade_in, fade_out, out_dur) {
        af_parts.push(audio);
    }
    if !af_parts.is_empty() {
        cmd.args(["-af", &af_parts.join(",")]);
    }
    cmd.args(["-c:a", "aac", "-b:a", "192k", output.to_str().unwrap_or("")]);
    crate::proc::run_checked(cmd, "audio del clip", Some(Duration::from_secs(600)))?;
    if !output.is_file() {
        return Err(EngineError::Msg("no se pudo extraer el audio".into()));
    }
    Ok(())
}

pub fn silence_audio(duration: f64, output: &Path) -> Result<(), EngineError> {
    let dur = duration.max(0.05);
    let mut cmd = crate::proc::command(ffmpeg());
    cmd.args([
        "-y",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=48000:cl=stereo",
        "-t",
        &format!("{dur:.3}"),
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        output.to_str().unwrap_or(""),
    ]);
    crate::proc::run_checked(cmd, "silencio", Some(Duration::from_secs(30)))?;
    Ok(())
}

pub fn concat_audio_files(files: &[PathBuf], output: &Path) -> Result<(), EngineError> {
    if files.is_empty() {
        return Err(EngineError::Msg("no hay audio para concatenar".into()));
    }
    if files.len() == 1 {
        if files[0] != output {
            std::fs::copy(&files[0], output)?;
        }
        return Ok(());
    }
    let list = output.with_extension("concat.txt");
    let mut lines = String::new();
    for f in files {
        lines.push_str(&crate::paths::concat_file_line(f));
    }
    std::fs::write(&list, &lines)?;
    let mut cmd = crate::proc::command(ffmpeg());
    cmd.args([
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        list.to_str().unwrap_or(""),
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        output.to_str().unwrap_or(""),
    ]);
    crate::proc::run_checked(cmd, "concat audio", Some(Duration::from_secs(600)))?;
    let _ = std::fs::remove_file(&list);
    Ok(())
}

pub fn mix_bed_music(
    video: &Path,
    music: &Path,
    output: &Path,
    music_db: f64,
) -> Result<(), EngineError> {
    if !music.is_file() {
        return Err(EngineError::Msg(format!(
            "bed music not found: {}",
            music.display()
        )));
    }
    let filter = format!(
        "[1:a]volume={music_db}dB[m];[0:a][m]amix=inputs=2:duration=first:dropout_transition=2[a]"
    );
    let mut cmd = crate::proc::command(ffmpeg());
    cmd.args([
        "-y",
        "-i",
        video.to_str().unwrap_or(""),
        "-i",
        music.to_str().unwrap_or(""),
        "-filter_complex",
        &filter,
    ]);
    if has_video(video) {
        cmd.args(["-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac"]);
    } else {
        cmd.args(["-map", "[a]", "-c:a", "aac"]);
    }
    cmd.arg(output.to_str().unwrap_or(""));
    let status = crate::proc::run_status(cmd)?;
    if !status.success() {
        return Err(EngineError::Msg(
            "no se pudo mezclar la cama de música".into(),
        ));
    }
    Ok(())
}

pub fn fit_vertical(
    input: &Path,
    output: &Path,
    face_meta: Option<&Path>,
) -> Result<(f64, StepApplied), EngineError> {
    if !has_video(input) {
        std::fs::copy(input, output)?;
        write_face_meta(face_meta, 0.5, "center")?;
        return Ok((
            0.5,
            StepApplied::Skipped("la fuente no tiene pista de vídeo".into()),
        ));
    }

    let (face_x, source) = match detect_face_x(input) {
        Ok(Some(x)) => (x, "face"),
        _ => (0.5, "center"),
    };
    write_face_meta(face_meta, face_x, source)?;

    // Scale to 9:16 height, crop 1080 wide centered on detected face (fallback: center).
    let vf = format!(
        "scale=1080:1920:force_original_aspect_ratio=increase,\
         crop=1080:1920:min(max(iw*{face_x:.6}-540\\,0)\\,iw-1080):0"
    );
    let out = output.to_path_buf();
    let inp = input.to_path_buf();
    if let Err(e) = run_video_reencode(
        |enc| {
            let _ = std::fs::remove_file(&out);
            let mut cmd = crate::proc::command(ffmpeg());
            cmd.args(["-y", "-i", inp.to_str().unwrap_or("")]);
            for arg in encode::video_encode_args(enc, Some(&vf)) {
                cmd.arg(arg);
            }
            cmd.args(["-c:a", "copy", out.to_str().unwrap_or("")]);
            cmd
        },
        "fit-vertical falló",
    ) {
        std::fs::copy(input, output)?;
        return Ok((
            face_x,
            StepApplied::Skipped(format!("{e}; sigue en horizontal")),
        ));
    }
    Ok((face_x, StepApplied::Applied))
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
        .map(|p| crate::encode::probe_has_real_video(&p))
        .unwrap_or(false)
}

pub fn burn_captions(input: &Path, srt: &Path, output: &Path) -> Result<StepApplied, EngineError> {
    if !srt.is_file() {
        std::fs::copy(input, output)?;
        return Ok(StepApplied::Skipped("no hay SRT que quemar".into()));
    }
    if !has_video(input) {
        std::fs::copy(input, output)?;
        return Ok(StepApplied::Skipped(
            "la fuente no tiene pista de vídeo".into(),
        ));
    }
    let srt_esc = srt
        .to_string_lossy()
        .replace('\\', "\\\\")
        .replace(':', "\\:")
        .replace('\'', "\\'");
    let vf = format!("subtitles='{srt_esc}'");
    let out = output.to_path_buf();
    let inp = input.to_path_buf();
    // subtitles filter is CPU-side; try HW encode after filter, fall back to libx264.
    run_video_reencode(
        |enc| {
            let _ = std::fs::remove_file(&out);
            let mut cmd = crate::proc::command(ffmpeg());
            cmd.args(["-y", "-i", inp.to_str().unwrap_or("")]);
            for arg in encode::video_encode_args(enc, Some(&vf)) {
                cmd.arg(arg);
            }
            cmd.args(["-c:a", "copy", out.to_str().unwrap_or("")]);
            cmd
        },
        "quemar subtítulos falló",
    )?;
    Ok(StepApplied::Applied)
}

pub fn noise_reduce(input: &Path, output: &Path) -> Result<StepApplied, EngineError> {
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
        return Ok(StepApplied::Skipped(format!(
            "FFmpeg salió con {status}; audio sin reducción de ruido"
        )));
    }
    Ok(StepApplied::Applied)
}

/// Cheap punch-in; prefers `face_meta` from fit-vertical, else OpenCV sidecar.
pub fn light_zoom(
    input: &Path,
    output: &Path,
    face_meta: Option<&Path>,
) -> Result<StepApplied, EngineError> {
    if !has_video(input) {
        std::fs::copy(input, output)?;
        return Ok(StepApplied::Skipped(
            "la fuente no tiene pista de vídeo".into(),
        ));
    }
    let face_x = read_face_meta(face_meta)
        .or_else(|| detect_face_x(input).ok().flatten())
        .unwrap_or(0.5);
    let shift = ((face_x - 0.5) * 0.12).clamp(-0.06, 0.06);
    let crop_x = format!("(iw-iw/1.06)/2+iw*{shift:.4}");
    let vf = format!("scale=iw*1.06:ih*1.06,crop=iw/1.06:ih/1.06:{crop_x}:0");
    let out = output.to_path_buf();
    let inp = input.to_path_buf();
    if let Err(e) = run_video_reencode(
        |enc| {
            let _ = std::fs::remove_file(&out);
            let mut cmd = crate::proc::command(ffmpeg());
            cmd.args(["-y", "-i", inp.to_str().unwrap_or("")]);
            for arg in encode::video_encode_args(enc, Some(&vf)) {
                cmd.arg(arg);
            }
            cmd.args(["-c:a", "copy", out.to_str().unwrap_or("")]);
            cmd
        },
        "light-zoom falló",
    ) {
        std::fs::copy(input, output)?;
        return Ok(StepApplied::Skipped(format!("{e}; sin punch-in")));
    }
    Ok(StepApplied::Applied)
}

fn write_face_meta(path: Option<&Path>, face_x: f64, source: &str) -> Result<(), EngineError> {
    let Some(path) = path else {
        return Ok(());
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let body = serde_json::json!({ "faceX": face_x, "source": source });
    std::fs::write(path, body.to_string()).map_err(|e| EngineError::Msg(e.to_string()))?;
    Ok(())
}

pub fn face_meta_is_center(path: &Path) -> bool {
    let Ok(raw) = std::fs::read_to_string(path) else {
        return false;
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return false;
    };
    v.get("source").and_then(|s| s.as_str()) == Some("center")
}

fn read_face_meta(path: Option<&Path>) -> Option<f64> {
    let path = path?;
    let raw = std::fs::read_to_string(path).ok()?;
    let v: serde_json::Value = serde_json::from_str(&raw).ok()?;
    v.get("faceX").and_then(|x| x.as_f64())
}

fn detect_face_x(input: &Path) -> Result<Option<f64>, EngineError> {
    let tmp = std::env::temp_dir().join(format!(
        "studio-face-{}.jpg",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    ));
    extract_thumbnail(input, 1.0, &tmp)?;
    let script = face_sidecar_path();
    let py = crate::sidecars::python_bin();
    let mut cmd = crate::proc::command(py.to_str().unwrap_or("python3"));
    cmd.arg(&script).arg(&tmp);
    let out = crate::proc::run_timed(cmd, Some(std::time::Duration::from_secs(30)))?;
    let _ = std::fs::remove_file(&tmp);
    if !out.status.success() {
        return Err(EngineError::Msg("face detect failed".into()));
    }
    let v: serde_json::Value =
        serde_json::from_slice(&out.stdout).map_err(|e| EngineError::Msg(e.to_string()))?;
    Ok(v.get("faceX").and_then(|x| x.as_f64()))
}

fn face_sidecar_path() -> PathBuf {
    crate::sidecars::face_script()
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
    std::fs::write(
        out,
        serde_json::to_string_pretty(&copy).unwrap_or_else(|_| "{}".into()),
    )?;
    Ok(())
}

pub fn words_to_srt(words_json: &str, out: &Path) -> Result<(), EngineError> {
    let v: serde_json::Value =
        serde_json::from_str(words_json).unwrap_or_else(|_| serde_json::json!({"words":[]}));
    let words = v
        .get("words")
        .and_then(|w| w.as_array())
        .cloned()
        .unwrap_or_default();
    let mut srt = String::new();
    let mut cue = 0usize;
    let mut buf: Vec<String> = Vec::new();
    let mut cue_start = 0.0_f64;
    let mut cue_end = 0.0_f64;
    let flush = |cue: &mut usize, buf: &mut Vec<String>, start: f64, end: f64, srt: &mut String| {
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
        return Err(EngineError::Msg("no words for srt".into()));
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn face_meta_center_flag() {
        let dir = std::env::temp_dir().join("studio-face-meta");
        let _ = std::fs::create_dir_all(&dir);
        let p = dir.join("face.json");
        write_face_meta(Some(&p), 0.5, "center").unwrap();
        assert!(face_meta_is_center(&p));
        write_face_meta(Some(&p), 0.4, "face").unwrap();
        assert!(!face_meta_is_center(&p));
    }

    #[test]
    fn atempo_chains_beyond_2x() {
        let f = atempo_filter(4.0);
        assert!(f.contains("atempo=2.0"));
        assert!(
            f.contains("atempo=2.000000")
                || f.ends_with("atempo=2.000000")
                || f.contains("atempo=2.")
        );
    }

    #[test]
    fn clip_audio_af_volume_and_fades() {
        let af = clip_audio_af(0.5, 0.2, 0.3, 5.0).unwrap();
        assert!(af.contains("volume=0.500"));
        assert!(af.contains("afade=t=in:st=0:d=0.200"));
        assert!(af.contains("afade=t=out:st=4.700:d=0.300"));
        assert!(clip_audio_af(1.0, 0.0, 0.0, 5.0).is_none());
    }

    #[test]
    fn extra_audio_branch_applies_speed_and_fades() {
        let extra = ExtraAudioMix {
            path: PathBuf::from("/tmp/a.wav"),
            timeline_start: 2.0,
            clip_start: 1.0,
            duration: 5.0,
            volume: 0.5,
            speed: 2.0,
            fade_in: 0.2,
            fade_out: 0.3,
        };
        let f = extra_audio_branch(1, &extra, 0.5);
        assert!(f.contains("atrim=start=1.000:duration=10.000"), "{f}");
        assert!(f.contains("atempo="), "{f}");
        assert!(f.contains("afade=t=in:st=0:d=0.200"), "{f}");
        assert!(f.contains("afade=t=out"), "{f}");
        assert!(f.contains("adelay=2000|2000"), "{f}");
        assert!(f.contains("aresample=48000"), "{f}");
        assert!(f.contains("volume=0.500"), "{f}");
        assert!(f.ends_with("[a1]"), "{f}");
    }

    #[test]
    fn extra_audio_branch_unity_speed_skips_atempo() {
        let extra = ExtraAudioMix {
            path: PathBuf::from("/tmp/a.wav"),
            timeline_start: 0.0,
            clip_start: 0.0,
            duration: 4.0,
            volume: 1.0,
            speed: 1.0,
            fade_in: 0.0,
            fade_out: 0.0,
        };
        let f = extra_audio_branch(1, &extra, 1.0);
        assert!(!f.contains("atempo="), "{f}");
        assert!(f.contains("atrim=start=0.000:duration=4.000"), "{f}");
        assert!(f.contains("aresample=48000"), "{f}");
    }

    #[test]
    fn overlay_setpts_uses_speed() {
        let f = overlay_clip_vf(1, 1.0, 2.0, "");
        assert!(f.contains("setpts=(PTS-STARTPTS)/2.000000+1.000/TB"), "{f}");
        let unity = overlay_clip_vf(1, 0.5, 1.0, "");
        assert!(
            unity.contains("setpts=(PTS-STARTPTS)/1.000000+0.500/TB"),
            "{unity}"
        );
    }

    #[test]
    fn overlay_vf_prefix_before_setpts() {
        let f = overlay_clip_vf(1, 0.0, 1.0, "eq=brightness=0.1,fade=t=in:st=0:d=0.200");
        assert!(
            f.contains("[1:v]eq=brightness=0.1,fade=t=in:st=0:d=0.200,setpts="),
            "{f}"
        );
    }

    #[test]
    fn path_looks_like_image_detects_stills() {
        assert!(path_looks_like_image(Path::new("/tmp/foto.png")));
        assert!(path_looks_like_image(Path::new("/tmp/Foto.JPEG")));
        assert!(path_looks_like_image(Path::new("x.webp")));
        assert!(!path_looks_like_image(Path::new("/tmp/clip.mp4")));
        assert!(!path_looks_like_image(Path::new("/tmp/bed.mp3")));
    }

    #[test]
    fn still_clip_input_args_loop_and_silence() {
        let args = still_clip_input_args(Path::new("/tmp/foto.png"), 10.0);
        let joined = args.join(" ");
        assert!(joined.contains("-loop 1"), "{joined}");
        assert!(joined.contains("-i /tmp/foto.png"), "{joined}");
        assert!(joined.contains("anullsrc="), "{joined}");
        assert!(joined.contains("-t 10.000"), "{joined}");
        assert!(joined.contains("-shortest"), "{joined}");
        assert!(!joined.contains("-ss"), "{joined}");
    }

    fn tmp_bg_root(label: &str) -> PathBuf {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-bg-{label}-{stamp}"));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn background_image_outside_root_rejected() {
        let root = tmp_bg_root("out");
        let outside = std::env::temp_dir().join(format!("studio-bg-secret-{}", std::process::id()));
        std::fs::write(&outside, b"x").unwrap();
        let bg = serde_json::json!({
            "type": "image",
            "path": outside.to_string_lossy(),
            "color": "#112233"
        });
        let err = prepare_background_export(&bg, &root).unwrap_err();
        let msg = err.to_string();
        assert!(msg.contains("data_root") || msg.contains("fuera"), "{msg}");
        let _ = std::fs::remove_file(&outside);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn background_color_injection_falls_back_to_black() {
        let root = tmp_bg_root("inj");
        let bg = serde_json::json!({
            "type": "color",
            "color": "#00ff00:s=1x1,movie=/etc/passwd",
            "color2": "red':x=0"
        });
        let got = prepare_background_export(&bg, &root).unwrap();
        assert_eq!(got.hex0, "000000");
        assert_eq!(got.hex1, "000000");
        assert!(got.media_path.is_none());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn background_hex_allowlisted() {
        let root = tmp_bg_root("hex");
        let bg = serde_json::json!({
            "type": "color",
            "color": "#1a2b3c",
            "color2": "0xAABBCC"
        });
        let got = prepare_background_export(&bg, &root).unwrap();
        assert_eq!(got.hex0, "1a2b3c");
        assert_eq!(got.hex1, "aabbcc");
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn background_image_under_root_ok() {
        let root = tmp_bg_root("in");
        let img = root.join("bg.bin");
        std::fs::write(&img, b"x").unwrap();
        let bg = serde_json::json!({
            "type": "image",
            "path": img.to_string_lossy(),
            "color": "#000000"
        });
        let got = prepare_background_export(&bg, &root).unwrap();
        assert_eq!(
            got.media_path.as_ref().unwrap().canonicalize().unwrap(),
            img.canonicalize().unwrap()
        );
        let _ = std::fs::remove_dir_all(root);
    }
}
