//! Hardware encoder helpers (VAAPI / NVENC / libx264).

use std::process::Command;

pub fn vaapi_device() -> String {
    std::env::var("VAAPI_DEVICE").unwrap_or_else(|_| "/dev/dri/renderD128".into())
}

pub fn detect_hw_encoder() -> String {
    let ffmpeg = std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into());
    let out = Command::new(&ffmpeg)
        .args(["-hide_banner", "-encoders"])
        .output();
    let Ok(out) = out else {
        return "libx264".into();
    };
    let text = String::from_utf8_lossy(&out.stdout);
    if text.contains("h264_nvenc") {
        "h264_nvenc".into()
    } else if text.contains("h264_vaapi") && has_vaapi_device() {
        "h264_vaapi".into()
    } else {
        "libx264".into()
    }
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
                "-vf".into(),
                "format=nv12,hwupload".into(),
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
pub fn video_encode_args(
    encoder: &str,
    scale_vf: Option<&str>,
) -> Vec<String> {
    let mut args = Vec::new();
    if let Some(vf) = scale_vf {
        match encoder {
            "h264_vaapi" => {
                args.extend([
                    "-vf".into(),
                    format!("{vf},format=nv12,hwupload"),
                ]);
            }
            _ => {
                args.extend(["-vf".into(), vf.to_string()]);
            }
        }
    } else if encoder == "h264_vaapi" {
        args.extend([
            "-vf".into(),
            "format=nv12,hwupload".into(),
        ]);
    }
    push_video_encode_args(&mut args, encoder);
    args
}

pub fn has_vaapi_device() -> bool {
    std::path::Path::new(&vaapi_device()).exists()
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
}
