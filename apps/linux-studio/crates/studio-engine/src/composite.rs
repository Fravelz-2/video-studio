//! Timeline Studio export compositing (scale, text overlays).

use serde_json::Value;

pub fn aspect_dimensions(aspect: &str, height: i32) -> (i32, i32) {
    let h = if height > 0 { height } else { 1080 };
    match aspect {
        "9:16" => (h * 9 / 16, h),
        "1:1" => (h, h),
        _ => (h * 16 / 9, h),
    }
}

pub fn aspect_scale_vf(aspect: &str, height: i32) -> String {
    let h = if height > 0 { height } else { 1080 };
    match aspect {
        "9:16" => {
            let w = h * 9 / 16;
            format!(
                "scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:black"
            )
        }
        "1:1" => format!(
            "scale={h}:{h}:force_original_aspect_ratio=decrease,pad={h}:{h}:(ow-iw)/2:(oh-ih)/2:black"
        ),
        _ => format!("scale=-2:{h}"),
    }
}

fn esc_drawtext(s: &str) -> String {
    s.replace('\\', "\\\\")
        .replace(':', "\\:")
        .replace('\'', "\\'")
        .replace('%', "\\%")
}

/// Append drawtext filters for canvas text elements (normalized 0–1 rects).
pub fn canvas_text_vf(canvas: &[Value]) -> Option<String> {
    let mut parts = Vec::new();
    for el in canvas {
        let kind = el.get("kind").and_then(|k| k.as_str()).unwrap_or("");
        if kind != "text" && kind != "title" {
            continue;
        }
        let text = el.get("text").and_then(|t| t.as_str()).unwrap_or("").trim();
        if text.is_empty() {
            continue;
        }
        let x = el.get("x").and_then(|v| v.as_f64()).unwrap_or(0.2);
        let y = el.get("y").and_then(|v| v.as_f64()).unwrap_or(0.2);
        let rw = el.get("w").and_then(|v| v.as_f64()).unwrap_or(0.6);
        let rh = el.get("h").and_then(|v| v.as_f64()).unwrap_or(0.08);
        let fontsize = ((rh * 1080.0).round() as i32).clamp(18, 120);
        let esc = esc_drawtext(text);
        parts.push(format!(
            "drawtext=text='{esc}':x=w*{x:.4}+(w*{rw:.4}-text_w)/2:y=h*{y:.4}+(h*{rh:.4}-text_h)/2:fontsize={fontsize}:fontcolor=white:box=1:boxcolor=0x00000099:boxborderw=8"
        ));
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts.join(","))
    }
}

pub fn combine_vf(scale: &str, extra: Option<&str>) -> String {
    match extra {
        Some(e) if !e.is_empty() => format!("{scale},{e}"),
        _ => scale.to_string(),
    }
}

/// Chain multiple optional filter segments (scale, look, effects, text).
pub fn chain_vf(parts: &[Option<String>]) -> String {
    parts
        .iter()
        .filter_map(|p| p.as_ref())
        .map(|s| s.as_str())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(",")
}

/// Composition look: brightness (-1..1), contrast (0..2), saturation (0..2).
pub fn look_vf(look: &Value) -> Option<String> {
    let b = look
        .get("brightness")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    let c = look.get("contrast").and_then(|v| v.as_f64()).unwrap_or(1.0);
    let s = look
        .get("saturation")
        .and_then(|v| v.as_f64())
        .unwrap_or(1.0);
    if b.abs() < 0.01 && (c - 1.0).abs() < 0.01 && (s - 1.0).abs() < 0.01 {
        return None;
    }
    Some(format!(
        "eq=brightness={b:.3}:contrast={c:.3}:saturation={s:.3}"
    ))
}

/// Subset of clip effects (Inspector FX toggles).
pub fn clip_effects_vf(effects: &[Value]) -> Option<String> {
    let mut parts: Vec<String> = Vec::new();
    for e in effects {
        let name = e.as_str().unwrap_or("");
        match name {
            "Desenfoque" => parts.push("boxblur=4:1".into()),
            "Viñeta" => parts.push("vignette=PI/4".into()),
            "Nitidez" => parts.push("unsharp=3:3:0.8".into()),
            "Contraste" => parts.push("eq=contrast=1.25".into()),
            "Brillo" => parts.push("eq=brightness=0.06".into()),
            n if n.eq_ignore_ascii_case("B/N") || n.contains("B/N") => parts.push("hue=s=0".into()),
            _ => {}
        }
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts.join(","))
    }
}

#[derive(Clone, Copy, Debug)]
pub struct ConcatClip {
    pub source_in: f64,
    pub duration: f64,
}

fn parse_srt_time(s: &str) -> Option<f64> {
    let s = s.trim().replace(',', ".");
    let mut parts = s.split(':');
    let h: f64 = parts.next()?.parse().ok()?;
    let m: f64 = parts.next()?.parse().ok()?;
    let sec: f64 = parts.next()?.parse().ok()?;
    Some(h * 3600.0 + m * 60.0 + sec)
}

fn format_srt_time(t: f64) -> String {
    let t = t.max(0.0);
    let h = (t / 3600.0).floor() as i64;
    let m = ((t % 3600.0) / 60.0).floor() as i64;
    let s = t % 60.0;
    let whole = s.floor() as i64;
    let ms = ((s - whole as f64) * 1000.0).round() as i64;
    format!("{h:02}:{m:02}:{whole:02},{ms:03}")
}

fn map_source_to_concat(t: f64, clips: &[ConcatClip]) -> Option<f64> {
    let mut offset = 0.0;
    for c in clips {
        let end = c.source_in + c.duration;
        if t + 0.001 >= c.source_in && t <= end + 0.001 {
            return Some(offset + (t - c.source_in).clamp(0.0, c.duration));
        }
        offset += c.duration;
    }
    None
}

/// Remap SRT cues from source-file time to concat (track 0) time. Trimmed-out cues drop.
pub fn remap_srt_to_concat(srt: &str, clips: &[ConcatClip]) -> String {
    if clips.is_empty() {
        return String::new();
    }
    let mut out = String::new();
    let mut idx = 1u32;
    let blocks: Vec<&str> = srt.split("\n\n").collect();
    for block in blocks {
        let block = block.trim();
        if block.is_empty() {
            continue;
        }
        let mut lines = block.lines();
        let first = lines.next().unwrap_or("");
        let timing = if first.contains("-->") {
            first
        } else {
            lines.next().unwrap_or("")
        };
        if !timing.contains("-->") {
            continue;
        }
        let mut te = timing.split("-->");
        let Some(start_s) = te.next() else { continue };
        let Some(end_s) = te.next() else { continue };
        let Some(start) = parse_srt_time(start_s) else {
            continue;
        };
        let Some(end) = parse_srt_time(end_s) else {
            continue;
        };
        let Some(ns) = map_source_to_concat(start, clips) else {
            continue;
        };
        let ne = map_source_to_concat(end, clips).unwrap_or(ns);
        if ne <= ns {
            continue;
        }
        let text: Vec<&str> = lines.collect();
        if text.iter().all(|l| l.trim().is_empty()) {
            continue;
        }
        out.push_str(&format!(
            "{idx}\n{} --> {}\n{}\n\n",
            format_srt_time(ns),
            format_srt_time(ne),
            text.join("\n")
        ));
        idx += 1;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vertical_aspect_vf() {
        let vf = aspect_scale_vf("9:16", 720);
        assert!(vf.contains("405:720") || vf.contains("720"));
    }

    #[test]
    fn canvas_text_filter() {
        let canvas = vec![serde_json::json!({
            "kind": "text",
            "text": "Hola",
            "x": 0.1,
            "y": 0.8
        })];
        let vf = canvas_text_vf(&canvas).unwrap();
        assert!(vf.contains("drawtext"));
        assert!(vf.contains("Hola"));
        assert!(vf.contains("text_w"));
    }

    #[test]
    fn look_vf_eq() {
        let look = serde_json::json!({"brightness": 0.1, "contrast": 1.2, "saturation": 0.9});
        let vf = look_vf(&look).unwrap();
        assert!(vf.contains("eq="));
    }

    #[test]
    fn clip_blur_effect() {
        let fx = vec![serde_json::json!("Desenfoque")];
        let vf = clip_effects_vf(&fx).unwrap();
        assert!(vf.contains("boxblur"));
    }

    #[test]
    fn fade_slide_are_not_clip_filters() {
        let fx = vec![
            serde_json::json!("fade"),
            serde_json::json!("slide"),
            serde_json::json!("anim-in"),
        ];
        assert!(clip_effects_vf(&fx).is_none());
    }

    #[test]
    fn remap_srt_shifts_into_concat() {
        let srt = "1\n00:00:10,000 --> 00:00:11,000\nHola\n\n";
        let clips = [ConcatClip {
            source_in: 8.0,
            duration: 5.0,
        }];
        let out = remap_srt_to_concat(srt, &clips);
        assert!(out.contains("00:00:02,000"));
        assert!(out.contains("Hola"));
    }

    #[test]
    fn remap_srt_drops_cues_outside_trim() {
        let srt = "1\n00:00:01,000 --> 00:00:02,000\nFuera\n\n";
        let clips = [ConcatClip {
            source_in: 8.0,
            duration: 5.0,
        }];
        assert!(remap_srt_to_concat(srt, &clips).is_empty());
    }
}
