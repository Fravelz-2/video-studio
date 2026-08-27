//! Timeline Studio export compositing (scale, text overlays).

use serde_json::Value;
use std::path::Path;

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
    let w = mask
        .get("w")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.7)
        .max(0.01);
    let h = mask
        .get("h")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.7)
        .max(0.01);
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

/// Subset of clip effects (Inspector FX toggles + structured filters).
/// Transitions (fade/slide) are not clip filters.
pub fn clip_effects_vf(effects: &[Value]) -> Option<String> {
    let mut parts: Vec<String> = Vec::new();
    for e in effects {
        if let Some(obj) = e.as_object() {
            if let Some(seg) = filter_object_vf(obj, None) {
                parts.push(seg);
            }
            continue;
        }
        let name = e.as_str().unwrap_or("");
        match name {
            "Desenfoque" | "blur" => parts.push("boxblur=4:1".into()),
            "Viñeta" | "vignette" => parts.push("vignette=PI/4".into()),
            "Nitidez" | "sharpen" => parts.push("unsharp=3:3:0.8".into()),
            "Contraste" | "contrast" => parts.push("eq=contrast=1.25".into()),
            "Brillo" | "brightness" => parts.push("eq=brightness=0.06".into()),
            n if n.eq_ignore_ascii_case("B/N") || n.contains("B/N") || n == "bw" => {
                parts.push("hue=s=0".into())
            }
            _ => {}
        }
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts.join(","))
    }
}

fn lut_path_safe(path: &str) -> bool {
    let p = path.trim();
    if !p.to_ascii_lowercase().ends_with(".cube") {
        return false;
    }
    !p.contains(':')
        && !p.contains(',')
        && !p.contains('\'')
        && !p.contains(';')
        && !p.contains('[')
}

fn sanitize_hex_color(fill: &str) -> String {
    let t = fill.trim().trim_start_matches('#');
    if t.len() == 6 && t.chars().all(|c| c.is_ascii_hexdigit()) {
        t.to_ascii_lowercase()
    } else {
        "00ff00".into()
    }
}

fn despill_type(hex: &str) -> &'static str {
    if hex.len() < 6 {
        return "green";
    }
    let g = u8::from_str_radix(&hex[2..4], 16).unwrap_or(0);
    let b = u8::from_str_radix(&hex[4..6], 16).unwrap_or(0);
    if b > g {
        "blue"
    } else {
        "green"
    }
}

fn filter_object_vf(
    obj: &serde_json::Map<String, Value>,
    data_root: Option<&Path>,
) -> Option<String> {
    let id = obj.get("id").and_then(|v| v.as_str()).unwrap_or("");
    let enabled = obj.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true);
    if !enabled || id.is_empty() {
        return None;
    }
    let amount = obj
        .get("amount")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.4)
        .clamp(0.0, 1.0);
    match id {
        "blur" => {
            let r = ((amount * 8.0).round() as i32).max(1);
            Some(format!("boxblur={r}:1"))
        }
        "sharpen" => Some(format!("unsharp=3:3:{:.2}", 0.3 + amount * 1.2)),
        "vignette" => Some(format!("vignette=PI/4*{:.2}", 0.35 + amount * 0.9)),
        "grain" => Some(format!(
            "noise=alls={}:allf=t",
            (4.0 + amount * 28.0) as i32
        )),
        "bw" => Some("hue=s=0".into()),
        "contrast" => Some(format!("eq=contrast={:.2}", 0.8 + amount * 0.8)),
        "brightness" => Some(format!("eq=brightness={:.3}", (amount - 0.5) * 0.24)),
        "lut3d" => {
            let path = obj.get("path").and_then(|v| v.as_str()).unwrap_or("");
            if !lut_path_safe(path) {
                return None;
            }
            let resolved = if let Some(root) = data_root {
                match crate::fs_guard::validate_media_path(root, Path::new(path)) {
                    Ok(p) => p.to_string_lossy().replace('\\', "\\\\"),
                    Err(_) => return None,
                }
            } else {
                path.replace('\\', "\\\\")
            };
            Some(format!("lut3d=file={resolved}"))
        }
        "chromakey" => {
            let hex = sanitize_hex_color(obj.get("color").and_then(|v| v.as_str()).unwrap_or(""));
            let sim = obj
                .get("similarity")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.3)
                .clamp(0.02, 0.8);
            let blend = obj
                .get("blend")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.1)
                .clamp(0.0, 0.5);
            let key = despill_type(&hex);
            Some(format!(
                "chromakey=0x{hex}:{sim:.3}:{blend:.3},despill=type={key}:mix=0.5"
            ))
        }
        _ => None,
    }
}

#[allow(dead_code)]
pub fn clip_filters_from_clip(clip: &Value) -> Option<String> {
    clip_filters_from_clip_ex(clip, None)
}

pub fn clip_filters_from_clip_ex(clip: &Value, data_root: Option<&Path>) -> Option<String> {
    if let Some(arr) = clip.get("filters").and_then(|v| v.as_array()) {
        let mut parts: Vec<String> = Vec::new();
        for e in arr {
            if let Some(obj) = e.as_object() {
                if let Some(seg) = filter_object_vf(obj, data_root) {
                    parts.push(seg);
                }
            }
        }
        if !parts.is_empty() {
            return Some(parts.join(","));
        }
    }
    clip.get("effects")
        .and_then(|e| e.as_array())
        .and_then(|a| clip_effects_vf(a))
}

/// Sampled clip transform (static JSON + keyframe tracks).
#[derive(Clone, Copy, Debug)]
pub struct SampledTransform {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub rotation: f64,
    pub opacity: f64,
    pub scale: f64,
}

impl Default for SampledTransform {
    fn default() -> Self {
        Self {
            x: 0.0,
            y: 0.0,
            w: 1.0,
            h: 1.0,
            rotation: 0.0,
            opacity: 1.0,
            scale: 1.0,
        }
    }
}

fn apply_easing(u: f64, easing: &str) -> f64 {
    let t = u.clamp(0.0, 1.0);
    match easing {
        "hold" => 0.0,
        "easeIn" => t * t,
        "easeOut" => 1.0 - (1.0 - t) * (1.0 - t),
        "easeInOut" => {
            if t < 0.5 {
                2.0 * t * t
            } else {
                let u2 = t - 1.0;
                1.0 - 2.0 * u2 * u2
            }
        }
        _ => t,
    }
}

fn sample_key_track(keys: &[(f64, f64, String)], t: f64) -> Option<f64> {
    if keys.is_empty() {
        return None;
    }
    let mut keys = keys.to_vec();
    keys.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    if t <= keys[0].0 {
        return Some(keys[0].1);
    }
    if t >= keys.last().unwrap().0 {
        return Some(keys.last().unwrap().1);
    }
    for w in keys.windows(2) {
        if t >= w[0].0 && t <= w[1].0 {
            let span = w[1].0 - w[0].0;
            let u = if span > 1e-9 {
                (t - w[0].0) / span
            } else {
                1.0
            };
            let e = apply_easing(u, &w[0].2);
            return Some(w[0].1 + (w[1].1 - w[0].1) * e);
        }
    }
    Some(keys.last().unwrap().1)
}

fn parse_key_track(clip: &Value, property: &str) -> Vec<(f64, f64, String)> {
    let Some(arr) = clip.get("keyframes").and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    for tr in arr {
        if tr.get("property").and_then(|v| v.as_str()) != Some(property) {
            continue;
        }
        let Some(keys) = tr.get("keys").and_then(|v| v.as_array()) else {
            continue;
        };
        return keys
            .iter()
            .filter_map(|k| {
                let t = k.get("t").and_then(|v| v.as_f64())?;
                let value = k.get("value").and_then(|v| v.as_f64())?;
                let easing = k
                    .get("easing")
                    .and_then(|v| v.as_str())
                    .unwrap_or("linear")
                    .to_string();
                Some((t, value, easing))
            })
            .collect();
    }
    Vec::new()
}

fn base_transform(clip: &Value) -> SampledTransform {
    let xf = clip.get("transform");
    SampledTransform {
        x: xf
            .and_then(|t| t.get("x"))
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0),
        y: xf
            .and_then(|t| t.get("y"))
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0),
        w: xf
            .and_then(|t| t.get("w"))
            .and_then(|v| v.as_f64())
            .unwrap_or(1.0),
        h: xf
            .and_then(|t| t.get("h"))
            .and_then(|v| v.as_f64())
            .unwrap_or(1.0),
        rotation: xf
            .and_then(|t| t.get("rotation"))
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0),
        opacity: xf
            .and_then(|t| t.get("opacity"))
            .and_then(|v| v.as_f64())
            .unwrap_or(1.0),
        scale: xf
            .and_then(|t| t.get("scale"))
            .and_then(|v| v.as_f64())
            .unwrap_or(1.0),
    }
}

pub fn clip_has_keyframes(clip: &Value) -> bool {
    clip.get("keyframes")
        .and_then(|v| v.as_array())
        .map(|a| {
            a.iter().any(|tr| {
                tr.get("keys")
                    .and_then(|k| k.as_array())
                    .map(|k| !k.is_empty())
                    .unwrap_or(false)
            })
        })
        .unwrap_or(false)
}

pub fn resolve_transform_at(clip: &Value, t_local: f64) -> SampledTransform {
    let mut xf = base_transform(clip);
    let pick = |prop: &str, base: f64| {
        sample_key_track(&parse_key_track(clip, prop), t_local).unwrap_or(base)
    };
    xf.x = pick("x", xf.x);
    xf.y = pick("y", xf.y);
    xf.w = pick("w", xf.w);
    xf.h = pick("h", xf.h);
    xf.scale = pick("scale", xf.scale);
    xf.rotation = pick("rotation", xf.rotation);
    xf.opacity = pick("opacity", xf.opacity);
    xf
}

/// Keyframe bake step (seconds). Longer clips coarsen so concat stays bounded.
pub const KEYFRAME_BAKE_SECS: f64 = 0.1;

#[derive(Clone, Copy, Debug)]
pub struct BakeSpan {
    pub t0: f64,
    pub dur: f64,
}

pub fn bake_spans(clip: &Value, duration: f64) -> Vec<BakeSpan> {
    let dur = duration.max(0.05);
    if !clip_has_keyframes(clip) {
        return vec![BakeSpan { t0: 0.0, dur }];
    }
    let mut step = KEYFRAME_BAKE_SECS;
    const MAX_PIECES: usize = 200;
    let n = (dur / step).ceil() as usize;
    if n > MAX_PIECES {
        step = dur / MAX_PIECES as f64;
    }
    let mut out = Vec::new();
    let mut t = 0.0;
    while t < dur - 1e-6 {
        let chunk = (dur - t).min(step);
        out.push(BakeSpan { t0: t, dur: chunk });
        t += chunk;
    }
    if out.is_empty() {
        out.push(BakeSpan { t0: 0.0, dur });
    }
    out
}

pub fn sampled_transform_vf(xf: SampledTransform, out_w: i32, out_h: i32) -> Option<String> {
    let identity = xf.x.abs() < 1e-4
        && xf.y.abs() < 1e-4
        && (xf.w - 1.0).abs() < 1e-4
        && (xf.h - 1.0).abs() < 1e-4
        && xf.rotation.abs() < 1e-3
        && (xf.opacity - 1.0).abs() < 1e-3
        && (xf.scale - 1.0).abs() < 1e-3;
    if identity {
        return None;
    }
    let ow = if out_w > 0 { out_w } else { 1920 };
    let oh = if out_h > 0 { out_h } else { 1080 };
    let tw = ((xf.w * xf.scale).clamp(0.02, 2.0) * ow as f64).round() as i32;
    let th = ((xf.h * xf.scale).clamp(0.02, 2.0) * oh as f64).round() as i32;
    let px = (xf.x.clamp(-1.0, 1.0) * ow as f64).round() as i32;
    let py = (xf.y.clamp(-1.0, 1.0) * oh as f64).round() as i32;
    let mut parts = vec![format!(
        "scale={tw}:{th}:force_original_aspect_ratio=decrease"
    )];
    if xf.rotation.abs() >= 0.05 {
        let rad = xf.rotation.clamp(-180.0, 180.0) * std::f64::consts::PI / 180.0;
        parts.push(format!("rotate={rad:.4}:ow=rotw:oh=roth:c=black@0"));
    }
    parts.push(format!("pad={ow}:{oh}:{px}:{py}:black"));
    if (xf.opacity - 1.0).abs() >= 0.01 {
        parts.push(format!(
            "format=yuva420p,colorchannelmixer=aa={:.3}",
            xf.opacity.clamp(0.0, 1.0)
        ));
    }
    Some(parts.join(","))
}

#[allow(dead_code)]
pub fn clip_transform_vf(clip: &Value, out_w: i32, out_h: i32) -> Option<String> {
    clip_transform_vf_at(clip, 0.0, out_w, out_h)
}

pub fn clip_transform_vf_at(clip: &Value, t_local: f64, out_w: i32, out_h: i32) -> Option<String> {
    sampled_transform_vf(resolve_transform_at(clip, t_local), out_w, out_h)
}

/// Crossfade duration between concat segments (seconds).
pub const XFADE_SECS: f64 = 0.5;

pub fn clamp_transition_duration(d: f64) -> f64 {
    if !d.is_finite() || d <= 0.0 {
        XFADE_SECS
    } else {
        d.clamp(0.15, 2.0)
    }
}

pub fn xfade_name(id: &str) -> Option<&'static str> {
    match id {
        "fade" => Some("fade"),
        "fadeblack" => Some("fadeblack"),
        "fadewhite" => Some("fadewhite"),
        "dissolve" => Some("dissolve"),
        "slide" | "slideleft" => Some("slideleft"),
        "slideright" => Some("slideright"),
        "slideup" => Some("slideup"),
        "slidedown" => Some("slidedown"),
        "wipe" | "wipeleft" => Some("wipeleft"),
        "wiperight" => Some("wiperight"),
        "wipeup" => Some("wipeup"),
        "wipedown" => Some("wipedown"),
        "circleopen" => Some("circleopen"),
        "circleclose" => Some("circleclose"),
        "pixelize" => Some("pixelize"),
        "zoomin" => Some("zoomin"),
        _ => None,
    }
}

/// Transition stored on the outgoing clip → FFmpeg `xfade` name.
pub fn clip_transition(effects: &[Value]) -> Option<&'static str> {
    for e in effects {
        if let Some(name) = e.as_str().and_then(xfade_name) {
            return Some(name);
        }
    }
    None
}

pub fn clip_transition_from_clip(clip: &Value) -> (Option<&'static str>, f64) {
    if let Some(tr) = clip.get("transition").and_then(|v| v.as_object()) {
        let id = tr.get("id").and_then(|v| v.as_str()).unwrap_or("");
        let dur = clamp_transition_duration(
            tr.get("duration")
                .and_then(|v| v.as_f64())
                .unwrap_or(XFADE_SECS),
        );
        if let Some(name) = xfade_name(id) {
            return (Some(name), dur);
        }
        return (None, dur);
    }
    let effects = clip
        .get("effects")
        .and_then(|e| e.as_array())
        .cloned()
        .unwrap_or_default();
    (clip_transition(&effects), XFADE_SECS)
}

pub fn effects_have(effects: &[Value], name: &str) -> bool {
    effects.iter().any(|e| e.as_str() == Some(name))
}

/// Build `-filter_complex` chaining N inputs with xfade/acrossfade or concat cuts.
/// `transition_after[i]` applies between segment i and i+1 (outgoing clip's effect).
/// Returns (filter_complex, output duration seconds).
#[allow(dead_code)]
pub fn build_segment_chain_filter(
    durations: &[f64],
    transition_after: &[Option<&str>],
) -> Option<(String, f64)> {
    let mapped: Vec<Option<(&str, f64)>> = transition_after
        .iter()
        .map(|t| t.map(|name| (name, XFADE_SECS)))
        .collect();
    build_segment_chain_filter_dur(durations, &mapped)
}

pub fn build_segment_chain_filter_dur(
    durations: &[f64],
    transition_after: &[Option<(&str, f64)>],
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
            Some((name, want_d)) => {
                let d = clamp_transition_duration(want_d)
                    .min(durations[i - 1] * 0.45)
                    .min(durations[i] * 0.45)
                    .max(0.05);
                let offset = (timeline - d).max(0.0);
                parts.push(format!(
                    "[{v_cur}][{next_v}]xfade=transition={name}:duration={d:.3}:offset={offset:.3}[{v_out}]"
                ));
                parts.push(format!("[{a_cur}][{next_a}]acrossfade=d={d:.3}[{a_out}]"));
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
        let style =
            sanitize_text_style(el.get("style").and_then(|s| s.as_str()).unwrap_or("plain"));
        let fill = el.get("fill").and_then(|v| v.as_str()).unwrap_or("").trim();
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
        let (fc, dur) = build_segment_chain_filter(&[5.0, 5.0], &[Some("fade")]).expect("chain");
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
        assert_eq!(xfade_name("circleopen"), Some("circleopen"));
        assert_eq!(xfade_name("zoomin"), Some("zoomin"));
        let clip = serde_json::json!({
            "transition": { "id": "wipeleft", "duration": 1.0 }
        });
        let (name, d) = clip_transition_from_clip(&clip);
        assert_eq!(name, Some("wipeleft"));
        assert!((d - 1.0).abs() < 1e-9);
        let (fc, dur) =
            build_segment_chain_filter_dur(&[5.0, 5.0], &[Some(("fade", 1.0))]).expect("dur chain");
        assert!(fc.contains("duration=1.000") || fc.contains("duration=1.00"));
        assert!((dur - 9.0).abs() < 0.05);
        let vf = clip_filters_from_clip(&serde_json::json!({
            "filters": [{ "id": "blur", "enabled": true, "amount": 0.5 }]
        }))
        .unwrap();
        assert!(vf.contains("boxblur"));
        let key = clip_filters_from_clip(&serde_json::json!({
            "filters": [{ "id": "chromakey", "color": "#00ff00", "similarity": 0.3, "blend": 0.1 }]
        }))
        .unwrap();
        assert!(key.contains("chromakey"));
        assert!(key.contains("despill"));
        let bad_lut = clip_filters_from_clip(&serde_json::json!({
            "filters": [{ "id": "lut3d", "path": "/tmp/x.cube:evil" }]
        }));
        assert!(bad_lut.is_none());
        let xf = clip_transform_vf(
            &serde_json::json!({
                "transform": { "x": 0.1, "y": 0.1, "w": 0.3, "h": 0.3, "rotation": 15.0, "opacity": 0.8, "scale": 1.0 }
            }),
            1920,
            1080,
        )
        .unwrap();
        assert!(xf.contains("rotate="));
        assert!(xf.contains("pad="));
        let kf = serde_json::json!({
            "keyframes": [{
                "property": "opacity",
                "keys": [
                    { "t": 0.0, "value": 0.0 },
                    { "t": 1.0, "value": 1.0 }
                ]
            }]
        });
        assert!(clip_has_keyframes(&kf));
        assert!((resolve_transform_at(&kf, 0.0).opacity - 0.0).abs() < 1e-9);
        assert!((resolve_transform_at(&kf, 0.5).opacity - 0.5).abs() < 1e-9);
        assert!((resolve_transform_at(&kf, 1.0).opacity - 1.0).abs() < 1e-9);
        let spans = bake_spans(&kf, 1.0);
        assert!(
            spans.len() >= 8,
            "fine bake step on 1s clip, got {}",
            spans.len()
        );
        assert!((spans.iter().map(|s| s.dur).sum::<f64>() - 1.0).abs() < 1e-6);
        let short = bake_spans(&kf, 0.5);
        assert!(
            short.len() >= 5,
            "short clip keeps ~0.1s pieces, got {}",
            short.len()
        );
        let mid = clip_transform_vf_at(&kf, 0.0, 1920, 1080).unwrap();
        assert!(mid.contains("colorchannelmixer=aa=0.000"));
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
        assert_eq!(sanitize_fontcolor("white:fontsize=99"), "white");
        // Named colors that aren't exact allowlist names fall back — injection rejected.
        assert_eq!(sanitize_fontcolor("red':x=0:enable='1"), "white");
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
