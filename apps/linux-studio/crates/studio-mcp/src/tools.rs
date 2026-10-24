//! Tool handlers. They call `studio-engine` in-process. Nothing here opens a port.

use crate::catalog;
use crate::deliver;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use studio_domain::PresetId;
use studio_engine::Engine;

pub struct Studio {
    pub engine: Engine,
    pub agent_dir: PathBuf,
    pub worker_leader: bool,
}

pub fn definitions() -> Vec<Value> {
    vec![
        tool(
            "doctor",
            "Comprueba ffmpeg, ffprobe, whisper, face y el data root local. No llama a ningún servidor.",
            json!({}),
            &[],
        ),
        tool(
            "list_presets",
            "Presets de Automatizar que el engine puede encolar.",
            json!({}),
            &[],
        ),
        tool(
            "list_projects",
            "Proyectos .vstudio recientes y los de data_root/projects.",
            json!({}),
            &[],
        ),
        tool(
            "create_project",
            "Crea un .vstudio en data_root/projects.",
            json!({"name": {"type": "string"}}),
            &["name"],
        ),
        tool(
            "open_project",
            "Abre un proyecto por id o por ruta .vstudio. Las tools de timeline usan esa sesión.",
            json!({"project": {"type": "string"}}),
            &["project"],
        ),
        tool(
            "list_assets",
            "Assets del proyecto abierto.",
            json!({"project": {"type": "string"}}),
            &["project"],
        ),
        tool(
            "import_asset",
            "Importa un archivo local al proyecto. copy=false deja una referencia, sin copiar el máster.",
            json!({
                "project": {"type": "string"},
                "path": {"type": "string"},
                "copy": {"type": "boolean"}
            }),
            &["project", "path"],
        ),
        tool(
            "enqueue_job",
            "Encola un preset sobre un asset. Si la app o el daemon tienen worker.lock, ellos corren FFmpeg. Si no, lo corre este proceso.",
            json!({
                "project": {"type": "string"},
                "asset_id": {"type": "string"},
                "preset": {"type": "string"},
                "language": {"type": "string"},
                "skip_bed": {"type": "boolean"}
            }),
            &["project", "asset_id", "preset"],
        ),
        tool(
            "job",
            "Detalle de un job (estado, pasos, error).",
            json!({"job_id": {"type": "string"}}),
            &["job_id"],
        ),
        tool(
            "list_jobs",
            "Jobs del proyecto.",
            json!({"project": {"type": "string"}}),
            &["project"],
        ),
        tool(
            "cancel_job",
            "Cancela un job.",
            json!({"job_id": {"type": "string"}}),
            &["job_id"],
        ),
        tool(
            "get_timeline",
            "JSON de la línea de tiempo del proyecto.",
            json!({"project": {"type": "string"}}),
            &["project"],
        ),
        tool(
            "save_timeline",
            "Sustituye el timeline del .vstudio abierto. El usuario puede deshacerlo en la app si la tiene abierta sobre el mismo archivo.",
            json!({
                "project": {"type": "string"},
                "timeline": {}
            }),
            &["project", "timeline"],
        ),
        tool(
            "project_captions",
            "SRT más reciente del proyecto.",
            json!({"project": {"type": "string"}}),
            &["project"],
        ),
        tool(
            "export_timeline",
            "Exporta el timeline actual con FFmpeg y bloquea hasta terminar. height por defecto 1080.",
            json!({
                "project": {"type": "string"},
                "height": {"type": "integer"},
                "captions_srt": {"type": "string"}
            }),
            &["project"],
        ),
        tool(
            "list_channels",
            "Canales locales de ~/Videos/canales.",
            json!({}),
            &[],
        ),
        tool(
            "deliver_to_channel",
            "Copia un archivo a canales/<canal>/projects/<slug>/exports/ y marca notes.md como exportado.",
            json!({
                "channel": {"type": "string"},
                "slug": {"type": "string"},
                "path": {"type": "string"}
            }),
            &["channel", "slug", "path"],
        ),
        tool(
            "list_agent_files",
            "Briefs y notas de canal que vivían en video-agent.",
            json!({}),
            &[],
        ),
        tool(
            "read_agent_file",
            "Lee un brief o una nota de canal. path es relativo a agent/, por ejemplo channels/perspectiva-noticias.md.",
            json!({"path": {"type": "string"}}),
            &["path"],
        ),
    ]
}

pub fn call(studio: &Studio, name: &str, args: &Value) -> Result<Value, String> {
    match name {
        "doctor" => doctor(studio),
        "list_presets" => Ok(list_presets()),
        "list_projects" => json_string(studio.engine.list_projects_json()),
        "create_project" => create_project(studio, args),
        "open_project" => open_project(studio, args),
        "list_assets" => list_assets(studio, args),
        "import_asset" => import_asset(studio, args),
        "enqueue_job" => enqueue_job(studio, args),
        "job" => job(studio, args),
        "list_jobs" => list_jobs(studio, args),
        "cancel_job" => cancel_job(studio, args),
        "get_timeline" => get_timeline(studio, args),
        "save_timeline" => save_timeline(studio, args),
        "project_captions" => project_captions(studio, args),
        "export_timeline" => export_timeline(studio, args),
        "list_channels" => list_channels(studio),
        "deliver_to_channel" => deliver_to_channel(studio, args),
        "list_agent_files" => list_agent_files(studio),
        "read_agent_file" => read_agent_file(studio, args),
        _ => Err(format!("unknown tool {name}")),
    }
}

fn tool(name: &str, description: &str, properties: Value, required: &[&str]) -> Value {
    json!({
        "name": name,
        "description": description,
        "inputSchema": {
            "type": "object",
            "properties": properties,
            "required": required,
            "additionalProperties": false,
        }
    })
}

fn doctor(studio: &Studio) -> Result<Value, String> {
    let mut v: Value =
        serde_json::from_str(&studio.engine.doctor_json()).unwrap_or_else(|_| json!({}));
    if let Some(obj) = v.as_object_mut() {
        obj.insert("mcp_worker_leader".into(), json!(studio.worker_leader));
    }
    Ok(v)
}

fn list_presets() -> Value {
    let presets = [
        PresetId::SilenceOnly,
        PresetId::CaptionsOnly,
        PresetId::TalkingHeadShortMvp,
        PresetId::TalkingHeadShort,
        PresetId::PodcastClips,
        PresetId::LongHighlights,
    ];
    json!({
        "presets": presets.iter().map(|p| json!({
            "id": p.as_str(),
            "steps": p.steps(),
        })).collect::<Vec<_>>()
    })
}

fn create_project(studio: &Studio, args: &Value) -> Result<Value, String> {
    let name = req(args, "name")?;
    let meta = studio
        .engine
        .create_project_file(name)
        .map_err(|e| e.to_string())?;
    let listed = json_string(studio.engine.list_projects_json())?;
    let path = listed.as_array().and_then(|items| {
        items.iter().find_map(|item| {
            let id = item.get("id").and_then(Value::as_str)?;
            if id == meta.id {
                item.get("path").and_then(Value::as_str).map(str::to_string)
            } else {
                None
            }
        })
    });
    Ok(json!({
        "id": meta.id,
        "name": meta.name,
        "width": meta.width,
        "height": meta.height,
        "fps": meta.fps,
        "path": path,
    }))
}

fn open_project(studio: &Studio, args: &Value) -> Result<Value, String> {
    let project = req(args, "project")?;
    let meta = studio
        .engine
        .open_project_id_or_path(project)
        .map_err(|e| e.to_string())?;
    Ok(json!({"id": meta.id, "name": meta.name}))
}

fn list_assets(studio: &Studio, args: &Value) -> Result<Value, String> {
    let project = req(args, "project")?;
    open(studio, project)?;
    json_string(studio.engine.list_assets_json(project))
}

fn import_asset(studio: &Studio, args: &Value) -> Result<Value, String> {
    let project = req(args, "project")?;
    let path = req(args, "path")?;
    let copy = args.get("copy").and_then(Value::as_bool).unwrap_or(false);
    open(studio, project)?;
    let (asset, mode) = studio
        .engine
        .import_master(project, Path::new(path), copy)
        .map_err(|e| e.to_string())?;
    Ok(json!({
        "id": asset.id,
        "original_name": asset.original_name,
        "master_path": asset.master_path,
        "bytes": asset.bytes,
        "mode": mode.as_str(),
    }))
}

fn enqueue_job(studio: &Studio, args: &Value) -> Result<Value, String> {
    let project = req(args, "project")?;
    let asset_id = req(args, "asset_id")?;
    let preset_name = req(args, "preset")?;
    let preset =
        PresetId::parse(preset_name).ok_or_else(|| format!("unknown preset {preset_name}"))?;
    let preset_id = preset.as_str();
    let language = args
        .get("language")
        .and_then(Value::as_str)
        .unwrap_or("auto");
    let skip_bed = args
        .get("skip_bed")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    open(studio, project)?;
    let id = studio
        .engine
        .enqueue_job(project, asset_id, preset, language, skip_bed)
        .map_err(|e| e.to_string())?;
    Ok(json!({
        "id": id,
        "preset": preset_id,
        "worker": if studio.worker_leader { "mcp" } else { "app-or-daemon" },
    }))
}

fn job(studio: &Studio, args: &Value) -> Result<Value, String> {
    let id = req(args, "job_id")?;
    studio.engine.job_detail_json(id).map_err(|e| e.to_string())
}

fn list_jobs(studio: &Studio, args: &Value) -> Result<Value, String> {
    let project = req(args, "project")?;
    open(studio, project)?;
    json_string(studio.engine.list_jobs_json(project))
}

fn cancel_job(studio: &Studio, args: &Value) -> Result<Value, String> {
    let id = req(args, "job_id")?;
    studio.engine.cancel_job(id).map_err(|e| e.to_string())?;
    Ok(json!({"ok": true, "id": id}))
}

fn get_timeline(studio: &Studio, args: &Value) -> Result<Value, String> {
    let project = req(args, "project")?;
    open(studio, project)?;
    json_string(studio.engine.load_project(project))
}

fn save_timeline(studio: &Studio, args: &Value) -> Result<Value, String> {
    let project = req(args, "project")?;
    let timeline = match args.get("timeline") {
        Some(Value::String(s)) => s.clone(),
        Some(v) if !v.is_null() => v.to_string(),
        _ => return Err("missing timeline".into()),
    };
    open(studio, project)?;
    studio
        .engine
        .save_project(project, &timeline)
        .map_err(|e| e.to_string())?;
    Ok(json!({"ok": true}))
}

fn project_captions(studio: &Studio, args: &Value) -> Result<Value, String> {
    let project = req(args, "project")?;
    open(studio, project)?;
    let srt = studio
        .engine
        .latest_captions(project)
        .map_err(|e| e.to_string())?;
    Ok(json!({"srt": srt}))
}

fn export_timeline(studio: &Studio, args: &Value) -> Result<Value, String> {
    let project = req(args, "project")?;
    open(studio, project)?;
    let timeline = studio
        .engine
        .load_project(project)
        .map_err(|e| e.to_string())?;
    let height = args.get("height").and_then(Value::as_i64).unwrap_or(1080);
    let height = i32::try_from(height).unwrap_or(1080).clamp(144, 2160);
    let captions = args
        .get("captions_srt")
        .and_then(Value::as_str)
        .unwrap_or("");
    let path = studio
        .engine
        .export_timeline(&timeline, height, captions)
        .map_err(|e| e.to_string())?;
    Ok(json!({"path": path}))
}

fn list_channels(studio: &Studio) -> Result<Value, String> {
    let channels = deliver::load_channels(&studio.agent_dir)?;
    Ok(json!({
        "channels": channels.into_iter().map(|c| json!({
            "slug": c.slug,
            "brand": c.brand,
            "path": c.path,
            "note": c.note,
        })).collect::<Vec<_>>()
    }))
}

fn deliver_to_channel(studio: &Studio, args: &Value) -> Result<Value, String> {
    let channel = req(args, "channel")?;
    let slug = req(args, "slug")?;
    let path = req(args, "path")?;
    let dest = deliver::deliver(&studio.agent_dir, channel, slug, Path::new(path))?;
    Ok(json!({"path": dest}))
}

fn list_agent_files(studio: &Studio) -> Result<Value, String> {
    Ok(json!({"files": catalog::list_texts(&studio.agent_dir)?}))
}

fn read_agent_file(studio: &Studio, args: &Value) -> Result<Value, String> {
    let path = req(args, "path")?;
    let text = catalog::read_text(&studio.agent_dir, path)?;
    Ok(json!({"path": path, "text": text}))
}

fn open(studio: &Studio, project: &str) -> Result<(), String> {
    studio
        .engine
        .open_project_id_or_path(project)
        .map(|_| ())
        .map_err(|e| e.to_string())
}

fn json_string(raw: Result<String, studio_engine::EngineError>) -> Result<Value, String> {
    let raw = raw.map_err(|e| e.to_string())?;
    serde_json::from_str(&raw).map_err(|e| format!("json: {e}"))
}

fn req<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    args.get(key)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| format!("missing {key}"))
}
