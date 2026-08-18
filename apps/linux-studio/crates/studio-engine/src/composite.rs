//! Timeline Studio export compositing (scale, text overlays).

use serde_json::Value;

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
}
