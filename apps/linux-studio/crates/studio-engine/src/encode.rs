//! Hardware encoder helpers (VAAPI / NVENC / libx264).

use std::path::Path;
use std::process::Command;
use std::sync::OnceLock;

static HW_ENCODER: OnceLock<String> = OnceLock::new();

pub fn vaapi_device() -> String {
    std::env::var("VAAPI_DEVICE").unwrap_or_else(|_| "/dev/dri/renderD128".into())
}

pub fn detect_hw_encoder() -> String {
    HW_ENCODER.get_or_init(detect_hw_encoder_uncached).clone()
}

fn detect_hw_encoder_uncached() -> String {
    let ffmpeg = std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into());
    let mut enc_cmd = Command::new(&ffmpeg);
    enc_cmd.args(["-hide_banner", "-encoders"]);
    let out = crate::proc::command_output_with_timeout(enc_cmd, std::time::Duration::from_secs(8));
    let Some(out) = out else {
        return "libx264".into();
    };
    if !out.status.success() {
        return "libx264".into();
    };
    let text = String::from_utf8_lossy(&out.stdout);
    if text.contains("h264_nvenc") && has_nvidia_device() {
        "h264_nvenc".into()
    } else if text.contains("h264_vaapi") && has_vaapi_device() {
        "h264_vaapi".into()
    } else {
        "libx264".into()
    }
}

fn has_nvidia_device() -> bool {
    Path::new("/dev/nvidia0").exists() || Path::new("/dev/nvidiactl").exists()
}

/// Prefer HW, always keep software fallback (nvenc listed ≠ CUDA loaded).
pub fn proxy_encoder_candidates() -> Vec<String> {
    let hw = detect_hw_encoder();
    if hw == "libx264" {
        vec![hw]
    } else {
        vec![hw, "libx264".into()]
    }
}

/// Run `attempt` for each encoder candidate until one succeeds.
/// Returns the encoder label that worked.
pub fn first_working_encoder<F>(mut attempt: F) -> Option<String>
where
    F: FnMut(&str) -> bool,
{
    proxy_encoder_candidates()
        .into_iter()
        .find(|enc| attempt(enc))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EncodeQuality {
    Fast,
    Balanced,
    Quality,
}

impl EncodeQuality {
    pub fn parse(s: &str) -> Self {
        match s.trim().to_ascii_lowercase().as_str() {
            "balanced" => Self::Balanced,
            "quality" => Self::Quality,
            _ => Self::Fast,
        }
    }
}

thread_local! {
    static CURRENT_QUALITY: std::cell::Cell<EncodeQuality> =
        const { std::cell::Cell::new(EncodeQuality::Fast) };
}

/// Restores the previous encode quality when dropped.
pub struct QualityGuard {
    prev: EncodeQuality,
}

impl QualityGuard {
    pub fn push(q: EncodeQuality) -> Self {
        let prev = CURRENT_QUALITY.with(|c| c.replace(q));
        Self { prev }
    }
}

impl Drop for QualityGuard {
    fn drop(&mut self) {
        let prev = self.prev;
        CURRENT_QUALITY.with(|c| c.set(prev));
    }
}

fn current_quality() -> EncodeQuality {
    CURRENT_QUALITY.with(|c| c.get())
}

/// Append video encode args for the given encoder label (current quality).
pub fn push_video_encode_args(args: &mut Vec<String>, encoder: &str) {
    push_video_encode_args_quality(args, encoder, current_quality());
}

pub fn push_video_encode_args_quality(
    args: &mut Vec<String>,
    encoder: &str,
    quality: EncodeQuality,
) {
    match encoder {
        "h264_nvenc" => {
            let preset = match quality {
                EncodeQuality::Fast => "p4",
                EncodeQuality::Balanced => "p5",
                EncodeQuality::Quality => "p7",
            };
            args.extend([
                "-c:v".into(),
                "h264_nvenc".into(),
                "-preset".into(),
                preset.into(),
            ]);
        }
        "h264_vaapi" => {
            let qp = match quality {
                EncodeQuality::Fast => "26",
                EncodeQuality::Balanced => "22",
                EncodeQuality::Quality => "18",
            };
            args.extend([
                "-vaapi_device".into(),
                vaapi_device(),
                "-c:v".into(),
                "h264_vaapi".into(),
                "-qp".into(),
                qp.into(),
            ]);
        }
        _ => {
            let (preset, crf) = match quality {
                EncodeQuality::Fast => ("veryfast", "23"),
                EncodeQuality::Balanced => ("medium", "20"),
                EncodeQuality::Quality => ("slow", "18"),
            };
            args.extend([
                "-c:v".into(),
                "libx264".into(),
                "-preset".into(),
                preset.into(),
                "-crf".into(),
                crf.into(),
            ]);
        }
    }
}

/// Build ffmpeg args for re-encoding with optional scale filter prefix.
pub fn video_encode_args(encoder: &str, scale_vf: Option<&str>) -> Vec<String> {
    video_encode_args_quality(encoder, scale_vf, current_quality())
}

pub fn video_encode_args_quality(
    encoder: &str,
    scale_vf: Option<&str>,
    quality: EncodeQuality,
) -> Vec<String> {
    let mut args = Vec::new();
    if let Some(vf) = scale_vf {
        match encoder {
            "h264_vaapi" => {
                args.extend(["-vf".into(), format!("{vf},format=nv12,hwupload")]);
            }
            _ => {
                args.extend(["-vf".into(), vf.to_string()]);
            }
        }
    } else if encoder == "h264_vaapi" {
        args.extend(["-vf".into(), "format=nv12,hwupload".into()]);
    }
    push_video_encode_args_quality(&mut args, encoder, quality);
    args
}

pub fn has_vaapi_device() -> bool {
    std::path::Path::new(&vaapi_device()).exists()
}

/// Scrub proxy: CFR 30 then 540p. `fps` first so VFR/Android timebases
/// (`r_frame_rate=90000/1`, non-monotonic DTS) do not stall ffmpeg/mpv.
pub fn proxy_vf() -> &'static str {
    "fps=30,scale=-2:540"
}

/// Decode accel in front of `-i` when the encoder is HW. Empty for libx264.
pub fn proxy_hwaccel_decode_args(encoder: &str) -> Vec<String> {
    match encoder {
        "h264_nvenc" => vec!["-hwaccel".into(), "cuda".into()],
        "h264_vaapi" => vec![
            "-hwaccel".into(),
            "vaapi".into(),
            "-hwaccel_device".into(),
            vaapi_device(),
        ],
        _ => Vec::new(),
    }
}

fn probe_format_is_seekable_mp4(format_name: &str) -> bool {
    format_name.split(',').any(|n| {
        matches!(
            n.trim(),
            "mp4" | "mov" | "ismv" | "m4v" | "3gp" | "3g2" | "mj2"
        )
    })
}

fn stream_is_attached_pic(st: &serde_json::Value) -> bool {
    let disp = match st.get("disposition") {
        Some(d) => d,
        None => return false,
    };
    disp.get("attached_pic")
        .and_then(|v| v.as_i64())
        .map(|n| n != 0)
        .or_else(|| disp.get("attached_pic").and_then(|v| v.as_bool()))
        .unwrap_or(false)
}

/// Video stream that is not album art / attached_pic.
pub fn probe_has_real_video(probe: &serde_json::Value) -> bool {
    probe
        .get("streams")
        .and_then(|s| s.as_array())
        .map(|a| {
            a.iter().any(|st| {
                st.get("codec_type").and_then(|v| v.as_str()) == Some("video")
                    && !stream_is_attached_pic(st)
            })
        })
        .unwrap_or(false)
}

pub fn probe_has_audio(probe: &serde_json::Value) -> bool {
    probe
        .get("streams")
        .and_then(|s| s.as_array())
        .map(|a| {
            a.iter()
                .any(|st| st.get("codec_type").and_then(|v| v.as_str()) == Some("audio"))
        })
        .unwrap_or(false)
}

/// Already H.264 ≤960p in a seekable MP4/MOV family — skip a 10 GB re-encode.
pub fn master_usable_as_proxy(probe: &serde_json::Value) -> bool {
    let format_name = probe
        .get("format")
        .and_then(|f| f.get("format_name"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if !probe_format_is_seekable_mp4(format_name) {
        return false;
    }
    let Some(streams) = probe.get("streams").and_then(|s| s.as_array()) else {
        return false;
    };
    let Some(video) = streams
        .iter()
        .find(|st| st.get("codec_type").and_then(|v| v.as_str()) == Some("video"))
    else {
        return false;
    };
    let codec = video
        .get("codec_name")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if codec != "h264" {
        return false;
    }
    let height = video.get("height").and_then(|v| v.as_i64()).unwrap_or(0);
    height > 0 && height <= 960
}

pub fn proxy_duration_ok(proxy_secs: f64, master_secs: f64) -> bool {
    if !proxy_secs.is_finite() || proxy_secs <= 0.0 {
        return false;
    }
    if !master_secs.is_finite() || master_secs <= 0.5 {
        return true;
    }
    proxy_secs >= master_secs * 0.95
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vaapi_args_include_device() {
        let mut args = Vec::new();
        push_video_encode_args(&mut args, "h264_vaapi");
        assert!(args.contains(&"-vaapi_device".to_string()));
        assert!(args.contains(&"h264_vaapi".to_string()));
    }

    #[test]
    fn proxy_vf_forces_cfr_before_scale() {
        let vf = proxy_vf();
        assert!(
            vf.starts_with("fps=30"),
            "VFR masters (r_frame_rate=90000) need fps first: {vf}"
        );
        assert!(vf.contains("scale=-2:540"), "{vf}");
        let args = video_encode_args("libx264", Some(vf));
        assert!(args.windows(2).any(|w| w[0] == "-vf" && w[1] == vf));
    }

    #[test]
    fn stub_proxy_is_not_complete() {
        assert!(!proxy_duration_ok(52.1, 1534.2));
        assert!(proxy_duration_ok(1530.0, 1534.2));
        assert!(proxy_duration_ok(1.0, 0.4));
    }

    #[test]
    fn proxy_candidates_end_with_software() {
        let c = proxy_encoder_candidates();
        assert_eq!(c.last().map(String::as_str), Some("libx264"));
    }

    #[test]
    fn first_working_encoder_tries_until_ok() {
        let mut seen = Vec::new();
        let used = first_working_encoder(|enc| {
            seen.push(enc.to_string());
            enc == "libx264"
        });
        assert_eq!(used.as_deref(), Some("libx264"));
        assert!(!seen.is_empty());
        assert_eq!(seen.last().map(String::as_str), Some("libx264"));
    }

    #[test]
    fn hwaccel_decode_args_match_encoder() {
        let cuda = proxy_hwaccel_decode_args("h264_nvenc");
        assert_eq!(cuda, vec!["-hwaccel".to_string(), "cuda".to_string()]);
        let vaapi = proxy_hwaccel_decode_args("h264_vaapi");
        assert!(vaapi
            .windows(2)
            .any(|w| w[0] == "-hwaccel" && w[1] == "vaapi"));
        assert!(proxy_hwaccel_decode_args("libx264").is_empty());
    }

    #[test]
    fn master_usable_as_proxy_h264_540p_mp4() {
        let probe = serde_json::json!({
            "format": {"format_name": "mov,mp4,m4a,3gp,3g2,mj2"},
            "streams": [
                {"codec_type": "video", "codec_name": "h264", "height": 540, "width": 960}
            ]
        });
        assert!(master_usable_as_proxy(&probe));
    }

    #[test]
    fn master_usable_as_proxy_rejects_4k_hevc_and_mkv() {
        let tall = serde_json::json!({
            "format": {"format_name": "mov,mp4,m4a,3gp,3g2,mj2"},
            "streams": [
                {"codec_type": "video", "codec_name": "h264", "height": 2160}
            ]
        });
        assert!(!master_usable_as_proxy(&tall));
        let hevc = serde_json::json!({
            "format": {"format_name": "mov,mp4,m4a,3gp,3g2,mj2"},
            "streams": [
                {"codec_type": "video", "codec_name": "hevc", "height": 540}
            ]
        });
        assert!(!master_usable_as_proxy(&hevc));
        let mkv = serde_json::json!({
            "format": {"format_name": "matroska,webm"},
            "streams": [
                {"codec_type": "video", "codec_name": "h264", "height": 540}
            ]
        });
        assert!(!master_usable_as_proxy(&mkv));
        let empty = serde_json::json!({});
        assert!(!master_usable_as_proxy(&empty));
        let ok_960 = serde_json::json!({
            "format": {"format_name": "mp4"},
            "streams": [
                {"codec_type": "audio", "codec_name": "aac"},
                {"codec_type": "video", "codec_name": "h264", "height": 960}
            ]
        });
        assert!(master_usable_as_proxy(&ok_960));
    }

    #[test]
    fn attached_pic_is_not_real_video() {
        let mp3_cover = serde_json::json!({
            "streams": [
                {
                    "codec_type": "video",
                    "codec_name": "mjpeg",
                    "disposition": { "attached_pic": 1 }
                },
                { "codec_type": "audio", "codec_name": "mp3" }
            ]
        });
        assert!(!probe_has_real_video(&mp3_cover));
        assert!(probe_has_audio(&mp3_cover));
    }

    #[test]
    fn video_without_audio_is_video_only() {
        let silent = serde_json::json!({
            "streams": [
                { "codec_type": "video", "codec_name": "h264", "height": 720 }
            ]
        });
        assert!(probe_has_real_video(&silent));
        assert!(!probe_has_audio(&silent));
    }

    #[test]
    fn quality_parse_defaults_fast() {
        assert_eq!(EncodeQuality::parse("fast"), EncodeQuality::Fast);
        assert_eq!(EncodeQuality::parse("balanced"), EncodeQuality::Balanced);
        assert_eq!(EncodeQuality::parse("quality"), EncodeQuality::Quality);
        assert_eq!(EncodeQuality::parse(""), EncodeQuality::Fast);
    }

    #[test]
    fn x264_quality_maps_preset_and_crf() {
        let mut fast = Vec::new();
        push_video_encode_args_quality(&mut fast, "libx264", EncodeQuality::Fast);
        assert!(fast
            .windows(2)
            .any(|w| w[0] == "-preset" && w[1] == "veryfast"));
        assert!(fast.windows(2).any(|w| w[0] == "-crf" && w[1] == "23"));
        let mut hq = Vec::new();
        push_video_encode_args_quality(&mut hq, "libx264", EncodeQuality::Quality);
        assert!(hq.windows(2).any(|w| w[0] == "-preset" && w[1] == "slow"));
        assert!(hq.windows(2).any(|w| w[0] == "-crf" && w[1] == "18"));
    }

    #[test]
    fn nvenc_and_vaapi_quality_presets() {
        let mut nv = Vec::new();
        push_video_encode_args_quality(&mut nv, "h264_nvenc", EncodeQuality::Quality);
        assert!(nv.windows(2).any(|w| w[0] == "-preset" && w[1] == "p7"));
        let mut va = Vec::new();
        push_video_encode_args_quality(&mut va, "h264_vaapi", EncodeQuality::Balanced);
        assert!(va.windows(2).any(|w| w[0] == "-qp" && w[1] == "22"));
    }
}
