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

/// Allowlist fill → FFmpeg `fontcolor` (rejects filter injection).
pub fn sanitize_fontcolor(fill: &str) -> String {
    let t = fill.trim();
    if t.is_empty() {
        return "white".into();
    }
    let lower = t.to_ascii_lowercase();
    match lower.as_str() {
        "white" | "black" | "red" | "green" | "blue" | "yellow" | "cyan" | "magenta" | "gray"
        | "grey" | "orange" => return lower,
        _ => {}
    }
    if let Some(hex) = t.strip_prefix('#') {
        if (hex.len() == 6 || hex.len() == 8) && hex.chars().all(|c| c.is_ascii_hexdigit()) {
            return format!("0x{}", hex.to_ascii_lowercase());
        }
    }
    if let Some(hex) = lower.strip_prefix("0x") {
        if (hex.len() == 6 || hex.len() == 8) && hex.chars().all(|c| c.is_ascii_hexdigit()) {
            return format!("0x{hex}");
        }
    }
    "white".into()
}

fn sanitize_text_style(style: &str) -> &str {
    match style {
        "bold" | "shadow" | "box" | "plain" => style,
        _ => "plain",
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

/// Composition look: brightness (-1..1), contrast (0..2), saturation (0..2),
/// optional temperature/tint (-1..1) via colorbalance.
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
    let temp = look
        .get("temperature")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    let tint = look.get("tint").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let mut parts: Vec<String> = Vec::new();
    if b.abs() >= 0.01 || (c - 1.0).abs() >= 0.01 || (s - 1.0).abs() >= 0.01 {
        parts.push(format!(
            "eq=brightness={b:.3}:contrast={c:.3}:saturation={s:.3}"
        ));
    }
    if temp.abs() >= 0.01 || tint.abs() >= 0.01 {
        let rs = (temp * 0.18).clamp(-0.5, 0.5);
        let bs = (-temp * 0.18).clamp(-0.5, 0.5);
        let gm = (tint * 0.12).clamp(-0.5, 0.5);
        parts.push(format!("colorbalance=rs={rs:.3}:bs={bs:.3}:gm={gm:.3}"));
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts.join(","))
    }
}

/// Clip mask (normalized rect). Outside region → black. Soft edge via feather.
pub fn clip_mask_vf(mask: &Value) -> Option<String> {
    if mask.get("enabled").and_then(|v| v.as_bool()) == Some(false) {
        return None;
    }
    let kind = mask.get("kind").and_then(|k| k.as_str()).unwrap_or("");
    if kind != "rect" && kind != "ellipse" {
        // Accept object without explicit enabled when kind is present.
        if kind.is_empty() {
            return None;
        }
    }
    let x = mask.get("x").and_then(|v| v.as_f64()).unwrap_or(0.15);
    let y = mask.get("y").and_then(|v| v.as_f64()).unwrap_or(0.15);
    let w = mask.get("w").and_then(|v| v.as_f64()).unwrap_or(0.7).max(0.01);
    let h = mask.get("h").and_then(|v| v.as_f64()).unwrap_or(0.7).max(0.01);
    let feather = mask
        .get("feather")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0)
        .clamp(0.0, 0.25);
    let invert = mask
        .get("invert")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    let cx = x + w * 0.5;
    let cy = y + h * 0.5;
    let rx = (w * 0.5).max(0.005);
    let ry = (h * 0.5).max(0.005);
    let soft = feather.max(0.001);

    // alpha 0..1 with soft edge; invert flips.
    // Non-invert: 1 deep inside, linear falloff over `soft` near the boundary, 0 outside.
    let alpha = if invert {
        if kind == "rect" {
            format!(
                "clip(1-min(min((X-W*{x:.4})/(W*{soft:.4})\\,(W*{x2:.4}-X)/(W*{soft:.4}))\\,min((Y-H*{y:.4})/(H*{soft:.4})\\,(H*{y2:.4}-Y)/(H*{soft:.4})))\\,0\\,1)",
                x2 = x + w,
                y2 = y + h
            )
        } else {
            format!(
                "clip((hypot((X-W*{cx:.4})/(W*{rx:.4})\\,(Y-H*{cy:.4})/(H*{ry:.4}))-1)/{soft:.4}\\,0\\,1)"
            )
        }
    } else if kind == "rect" {
        format!(
            "clip(min(min((X-W*{x:.4})/(W*{soft:.4})\\,(W*{x2:.4}-X)/(W*{soft:.4}))\\,min((Y-H*{y:.4})/(H*{soft:.4})\\,(H*{y2:.4}-Y)/(H*{soft:.4})))\\,0\\,1)",
            x2 = x + w,
            y2 = y + h
        )
    } else {
        format!(
            "clip((1-hypot((X-W*{cx:.4})/(W*{rx:.4})\\,(Y-H*{cy:.4})/(H*{ry:.4})))/{soft:.4}\\,0\\,1)"
        )
    };

    // Multiply luma toward black outside the mask.
    Some(format!(
        "geq=lum='lum(X\\,Y)*({alpha})':cb='128+(cb(X\\,Y)-128)*({alpha})':cr='128+(cr(X\\,Y)-128)*({alpha})'"
    ))
}

/// Equirectangular reframe → flat view (yaw/pitch degrees, fov = d_fov).
pub fn spherical_v360_vf(sph: &Value, out_w: i32, out_h: i32) -> Option<String> {
    let enabled = sph
        .get("enabled")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    if !enabled {
        return None;
    }
    let yaw = sph.get("yaw").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let pitch = sph.get("pitch").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let fov = sph
        .get("fov")
        .and_then(|v| v.as_f64())
        .unwrap_or(90.0)
        .clamp(30.0, 150.0);
    let w = if out_w > 0 { out_w } else { 1920 };
    let h = if out_h > 0 { out_h } else { 1080 };
    Some(format!(
        "v360=input=e:yaw={yaw:.2}:pitch={pitch:.2}:d_fov={fov:.2}:w={w}:h={h}:interp=linear"
    ))
}

/// Subset of clip effects (Inspector FX toggles). Transitions (fade/slide) are not clip filters.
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

/// Crossfade duration between concat segments (seconds).
pub const XFADE_SECS: f64 = 0.5;

/// Transition stored on the outgoing clip → FFmpeg `xfade` name.
pub fn clip_transition(effects: &[Value]) -> Option<&'static str> {
    for e in effects {
        match e.as_str().unwrap_or("") {
            "fade" => return Some("fade"),
            "slide" => return Some("slideleft"),
            "fadeblack" => return Some("fadeblack"),
            "wipe" => return Some("wipeleft"),
            _ => {}
        }
    }
    None
}

pub fn effects_have(effects: &[Value], name: &str) -> bool {
    effects.iter().any(|e| e.as_str() == Some(name))
}

/// Build `-filter_complex` chaining N inputs with xfade/acrossfade or concat cuts.
/// `transition_after[i]` applies between segment i and i+1 (outgoing clip's effect).
/// Returns (filter_complex, output duration seconds).
pub fn build_segment_chain_filter(
    durations: &[f64],
    transition_after: &[Option<&str>],
) -> Option<(String, f64)> {
    if durations.is_empty() {
        return None;
    }
    if durations.len() == 1 {
        return Some((
            String::from("[0:v]copy[vout];[0:a]anull[aout]"),
            durations[0],
        ));
    }
    let mut parts: Vec<String> = Vec::new();
    let mut v_cur = String::from("0:v");
    let mut a_cur = String::from("0:a");
    let mut timeline = durations[0];
    for i in 1..durations.len() {
        let trans = transition_after.get(i - 1).copied().flatten();
        let v_out = format!("v{i}");
        let a_out = format!("a{i}");
        let next_v = format!("{i}:v");
        let next_a = format!("{i}:a");
        match trans {
            Some(name) => {
                let d = XFADE_SECS
                    .min(durations[i - 1] * 0.45)
                    .min(durations[i] * 0.45)
                    .max(0.05);
                let offset = (timeline - d).max(0.0);
                parts.push(format!(
                    "[{v_cur}][{next_v}]xfade=transition={name}:duration={d:.3}:offset={offset:.3}[{v_out}]"
                ));
                parts.push(format!(
                    "[{a_cur}][{next_a}]acrossfade=d={d:.3}[{a_out}]"
                ));
                timeline = timeline + durations[i] - d;
            }
            None => {
                parts.push(format!(
                    "[{v_cur}][{a_cur}][{next_v}][{next_a}]concat=n=2:v=1:a=1[{v_out}][{a_out}]"
                ));
                timeline += durations[i];
            }
        }
        v_cur = v_out;
        a_cur = a_out;
    }
    parts.push(format!("[{v_cur}]copy[vout]"));
    parts.push(format!("[{a_cur}]anull[aout]"));
    Some((parts.join(";"), timeline))
}

/// Append drawtext filters for canvas text elements (normalized 0–1 rects).
/// Optional fade-in / fade-out over the first/last `XFADE_SECS` of `total_dur`.
pub fn canvas_text_vf_ex(
    canvas: &[Value],
    total_dur: f64,
    anim_in: bool,
    anim_out: bool,
) -> Option<String> {
    let mut parts = Vec::new();
    let fade = XFADE_SECS;
    let alpha = if anim_in || anim_out {
        let mut expr = String::from("1");
        if anim_in && anim_out && total_dur > fade * 2.0 {
            expr = format!(
                "if(lt(t,{fade:.3}),t/{fade:.3},if(gt(t,{end:.3}),({total:.3}-t)/{fade:.3},1))",
                fade = fade,
                end = total_dur - fade,
                total = total_dur
            );
        } else if anim_in {
            expr = format!("if(lt(t,{fade:.3}),t/{fade:.3},1)");
        } else if anim_out && total_dur > fade {
            expr = format!(
                "if(gt(t,{end:.3}),({total:.3}-t)/{fade:.3},1)",
                end = total_dur - fade,
                total = total_dur
            );
        }
        format!(":alpha='{expr}'")
    } else {
        String::new()
    };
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
        let style = sanitize_text_style(el.get("style").and_then(|s| s.as_str()).unwrap_or("plain"));
        let fill = el
            .get("fill")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        let fontcolor = sanitize_fontcolor(fill);
        let (box_part, shadow_part, bold_boost): (&str, &str, i32) = match style {
            "bold" => (":box=1:boxcolor=0x00000099:boxborderw=10", "", 8),
            "shadow" => (":box=0", ":shadowx=3:shadowy=3:shadowcolor=0x000000cc", 0),
            "box" => (":box=1:boxcolor=0x000000cc:boxborderw=14", "", 0),
            _ => (":box=1:boxcolor=0x00000099:boxborderw=8", "", 0),
        };
        let fs = (fontsize + bold_boost).clamp(18, 128);
        parts.push(format!(
            "drawtext=text='{esc}':x=w*{x:.4}+(w*{rw:.4}-text_w)/2:y=h*{y:.4}+(h*{rh:.4}-text_h)/2:fontsize={fs}:fontcolor={fontcolor}{box_part}{shadow_part}{alpha}"
        ));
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
        let vf = canvas_text_vf_ex(&canvas, 0.0, false, false).unwrap();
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
    fn look_vf_temperature() {
        let look = serde_json::json!({
            "brightness": 0.0,
            "contrast": 1.0,
            "saturation": 1.0,
            "temperature": 0.5
        });
        let vf = look_vf(&look).unwrap();
        assert!(vf.contains("colorbalance"));
    }

    #[test]
    fn clip_mask_ellipse_vf() {
        let mask = serde_json::json!({
            "kind": "ellipse",
            "x": 0.2,
            "y": 0.2,
            "w": 0.6,
            "h": 0.6,
            "feather": 0.05
        });
        let vf = clip_mask_vf(&mask).unwrap();
        assert!(vf.contains("geq="));
        assert!(vf.contains("hypot"));
        assert!(vf.contains("0.0500") || vf.contains("/0.05"));
    }

    #[test]
    fn clip_mask_rect_uses_feather() {
        let mask = serde_json::json!({
            "kind": "rect",
            "x": 0.1,
            "y": 0.1,
            "w": 0.8,
            "h": 0.8,
            "feather": 0.08
        });
        let vf = clip_mask_vf(&mask).unwrap();
        assert!(vf.contains("geq="));
        assert!(vf.contains("0.0800") || vf.contains("/0.08"));
        assert!(!vf.contains("if(between"));
    }

    #[test]
    fn spherical_v360_vf_builds() {
        let sph = serde_json::json!({
            "enabled": true,
            "yaw": 30.0,
            "pitch": -10.0,
            "fov": 90.0
        });
        let vf = spherical_v360_vf(&sph, 1280, 720).unwrap();
        assert!(vf.contains("v360="));
        assert!(vf.contains("yaw=30"));
    }

    #[test]
    fn canvas_text_fill_color() {
        let canvas = vec![serde_json::json!({
            "kind": "text",
            "text": "Hola",
            "fill": "#ff8800",
            "x": 0.1,
            "y": 0.8
        })];
        let vf = canvas_text_vf_ex(&canvas, 0.0, false, false).unwrap();
        assert!(vf.contains("0xff8800") || vf.contains("ff8800"));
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
        assert_eq!(clip_transition(&fx), Some("fade"));
        assert!(effects_have(&fx, "anim-in"));
    }

    #[test]
    fn xfade_chain_uses_transition_name() {
        let (fc, dur) =
            build_segment_chain_filter(&[5.0, 5.0], &[Some("fade")]).expect("chain");
        assert!(fc.contains("xfade=transition=fade"));
        assert!(fc.contains("acrossfade"));
        assert!((dur - 9.5).abs() < 0.01);
    }

    #[test]
    fn cut_chain_uses_concat() {
        let (fc, dur) = build_segment_chain_filter(&[3.0, 2.0], &[None]).expect("chain");
        assert!(fc.contains("concat=n=2"));
        assert!(!fc.contains("xfade"));
        assert!((dur - 5.0).abs() < 0.01);
    }

    #[test]
    fn fadeblack_and_wipe_map() {
        assert_eq!(
            clip_transition(&[serde_json::json!("fadeblack")]),
            Some("fadeblack")
        );
        assert_eq!(
            clip_transition(&[serde_json::json!("wipe")]),
            Some("wipeleft")
        );
    }

    #[test]
    fn canvas_text_style_shadow() {
        let canvas = vec![serde_json::json!({
            "kind": "text",
            "text": "Hola",
            "style": "shadow",
            "x": 0.1,
            "y": 0.8
        })];
        let vf = canvas_text_vf_ex(&canvas, 5.0, false, false).unwrap();
        assert!(vf.contains("shadowx="));
    }

    #[test]
    fn sanitize_fontcolor_allowlist() {
        assert_eq!(sanitize_fontcolor("white"), "white");
        assert_eq!(sanitize_fontcolor("#FF00aa"), "0xff00aa");
        assert_eq!(sanitize_fontcolor("0xAABBCC"), "0xaabbcc");
        assert_eq!(
            sanitize_fontcolor("white:fontsize=99"),
            "white"
        );
        // Named colors that aren't exact allowlist names fall back — injection rejected.
        assert_eq!(
            sanitize_fontcolor("red':x=0:enable='1"),
            "white"
        );
        let canvas = vec![serde_json::json!({
            "kind": "text",
            "text": "Hi",
            "fill": "evil':fontsize=1:fontcolor=white",
            "x": 0.1,
            "y": 0.1
        })];
        let vf = canvas_text_vf_ex(&canvas, 5.0, false, false).unwrap();
        assert!(vf.contains("fontcolor=white"));
        assert!(!vf.contains("evil"));
    }

    #[test]
    fn unknown_style_defaults_plain() {
        assert_eq!(sanitize_text_style("weird"), "plain");
        assert_eq!(sanitize_text_style("bold"), "bold");
    }

    #[test]
    fn canvas_text_anim_adds_alpha() {
        let canvas = vec![serde_json::json!({
            "kind": "text",
            "text": "Hola",
            "x": 0.1,
            "y": 0.8
        })];
        let vf = canvas_text_vf_ex(&canvas, 10.0, true, false).unwrap();
        assert!(vf.contains("alpha="));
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
