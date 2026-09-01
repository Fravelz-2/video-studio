//! On-disk persistence: `.vstudio` files, JSON job queue, recents.

mod error;
mod flock;
mod jobs;
mod migrate;
mod paths;
mod project;
mod recents;

pub use error::StoreError;
pub use jobs::{JobListRow, JobRow, JobStore};
pub use migrate::{default_migrate_dest, migrate_sqlite, migrated_mark};
pub use paths::{
    ensure_vstudio_path, media_missing, relativize_media_path, resolve_media_path,
    sanitize_file_stem, unique_vstudio_path,
};
pub use project::{AssetRecord, ProjectFile, TranscriptRecord, FORMAT, SCHEMA_VERSION};
pub use recents::{
    add as recents_add, existing as recents_existing, find_path_for_id, load as recents_load,
    RecentEntry,
};

/// Fila de asset: id, nombre, master, proxy, bytes, source_path.
pub type AssetRow = (String, String, String, Option<String>, u64, Option<String>);

pub fn default_data_root() -> std::path::PathBuf {
    if let Ok(p) = std::env::var("VIDEO_STUDIO_DATA_ROOT") {
        if !p.is_empty() {
            return std::path::PathBuf::from(p);
        }
    }
    let home = std::env::var_os("HOME")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::path::PathBuf::from("."));
    home.join(".local/share/video-studio")
}

pub fn ensure_data_dirs(root: &std::path::Path) -> std::io::Result<()> {
    for sub in [
        "uploads", "exports", "thumbs", "tmp", "music", "proxies", "library", "jobs", "projects",
        "autosave",
    ] {
        std::fs::create_dir_all(root.join(sub))?;
    }
    Ok(())
}

pub fn list_projects_json(data_root: &std::path::Path) -> Result<String, StoreError> {
    let mut items = recents::existing(data_root)?;
    let proj_dir = data_root.join("projects");
    if proj_dir.is_dir() {
        for ent in std::fs::read_dir(&proj_dir)? {
            let path = ent?.path();
            if path.extension().and_then(|e| e.to_str()) != Some("vstudio") {
                continue;
            }
            let s = path.to_string_lossy().into_owned();
            if items.iter().any(|e| e.path == s) {
                continue;
            }
            if let Ok(pf) = ProjectFile::open(&path) {
                items.push(RecentEntry {
                    path: s,
                    name: pf.meta.name,
                    id: pf.meta.id,
                    updated_at: String::new(),
                });
            }
        }
    }
    let arr: Vec<serde_json::Value> = items
        .into_iter()
        .map(|e| {
            serde_json::json!({
                "id": e.id,
                "name": e.name,
                "path": e.path,
                "updated_at": e.updated_at,
            })
        })
        .collect();
    Ok(serde_json::to_string(&arr).unwrap_or_else(|_| "[]".into()))
}
