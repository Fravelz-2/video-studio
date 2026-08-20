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
    for enc in proxy_encoder_candidates() {
        if attempt(&enc) {
            return Some(enc);
        }
    }
    None
}

/// Append video encode args for the given encoder label.
pub fn push_video_encode_args(args: &mut Vec<String>, encoder: &str) {
    match encoder {
        "h264_nvenc" => {
            args.extend([
                "-c:v".into(),
                "h264_nvenc".into(),
                "-preset".into(),
                "p4".into(),
            ]);
        }
        "h264_vaapi" => {
            args.extend([
                "-vaapi_device".into(),
                vaapi_device(),
                "-c:v".into(),
                "h264_vaapi".into(),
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
}

/// Build ffmpeg args for re-encoding with optional scale filter prefix.
pub fn video_encode_args(encoder: &str, scale_vf: Option<&str>) -> Vec<String> {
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
    push_video_encode_args(&mut args, encoder);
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
}
