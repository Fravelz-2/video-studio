//! Timeline Studio export compositing (scale, text overlays).

use serde_json::Value;

pub fn aspect_scale_vf(aspect: &str, height: i32) -> String {
    let h = if height > 0 { height } else { 1080 };
    match aspect {
        "9:16" => "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black"
            .into(),
        "1:1" => "scale=1080:1080:force_original_aspect_ratio=decrease,pad=1080:1080:(ow-iw)/2:(oh-ih)/2:black"
            .into(),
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
        let esc = esc_drawtext(text);
        parts.push(format!(
            "drawtext=text='{esc}':x=w*{x:.4}:y=h*{y:.4}:fontsize=42:fontcolor=white:box=1:boxcolor=0x00000099:boxborderw=8"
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vertical_aspect_vf() {
        let vf = aspect_scale_vf("9:16", 1080);
        assert!(vf.contains("1080:1920"));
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
    }
}
