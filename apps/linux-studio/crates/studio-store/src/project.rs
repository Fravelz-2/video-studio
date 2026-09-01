use crate::paths::{ensure_vstudio_path, relativize_media_path, resolve_media_path, write_atomic};
use crate::StoreError;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use studio_domain::ProjectMeta;

pub const FORMAT: &str = "video-studio";
pub const SCHEMA_VERSION: u32 = 2;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssetRecord {
    pub id: String,
    pub original_name: String,
    pub master_path: String,
    #[serde(default)]
    pub proxy_path: Option<String>,
    #[serde(default)]
    pub source_path: Option<String>,
    #[serde(default)]
    pub bytes: u64,
}

impl AssetRecord {
    pub fn to_row(&self) -> super::AssetRow {
        (
            self.id.clone(),
            self.original_name.clone(),
            self.master_path.clone(),
            self.proxy_path.clone(),
            self.bytes,
            self.source_path.clone(),
        )
    }

    pub fn resolved_master(&self, project_dir: Option<&Path>) -> PathBuf {
        match project_dir {
            Some(dir) => resolve_media_path(dir, &self.master_path),
            None => PathBuf::from(&self.master_path),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TranscriptRecord {
    pub id: String,
    #[serde(default)]
    pub asset_id: Option<String>,
    #[serde(default)]
    pub words_json: String,
}

#[derive(Debug, Clone)]
pub struct ProjectFile {
    pub path: Option<PathBuf>,
    pub meta: ProjectMeta,
    pub assets: Vec<AssetRecord>,
    pub document: Value,
    pub transcripts: Vec<TranscriptRecord>,
}

impl ProjectFile {
    pub fn untitled(name: &str) -> Self {
        let mut meta = ProjectMeta::new_untitled();
        if !name.trim().is_empty() {
            meta.name = name.trim().to_string();
        }
        Self {
            path: None,
            meta,
            assets: Vec::new(),
            document: json!({"schemaVersion": 1, "clips": []}),
            transcripts: Vec::new(),
        }
    }

    pub fn create_at(path: impl AsRef<Path>, name: &str) -> Result<Self, StoreError> {
        let path = ensure_vstudio_path(path.as_ref());
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let mut pf = Self::untitled(name);
        if pf.meta.name == "Proyecto sin título" && !name.trim().is_empty() {
            pf.meta.name = name.trim().to_string();
        }
        pf.path = Some(path.clone());
        pf.save_self()?;
        Ok(pf)
    }

    pub fn open(path: impl AsRef<Path>) -> Result<Self, StoreError> {
        let path = path.as_ref().to_path_buf();
        let raw = std::fs::read_to_string(&path)?;
        let v: Value = serde_json::from_str(&raw)?;
        let format = v.get("format").and_then(|x| x.as_str()).unwrap_or("");
        if format != FORMAT {
            return Err(StoreError::Msg(
                "no es un proyecto Video Studio (.vstudio)".into(),
            ));
        }
        let ver = v.get("schemaVersion").and_then(|x| x.as_u64()).unwrap_or(0);
        if ver != 1 && ver != 2 {
            return Err(StoreError::Msg(format!(
                "schemaVersion no soportado: {ver}"
            )));
        }
        let id = v
            .get("id")
            .and_then(|x| x.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        let name = v
            .get("name")
            .and_then(|x| x.as_str())
            .unwrap_or("Proyecto local")
            .to_string();
        let width = v.get("width").and_then(|x| x.as_u64()).unwrap_or(1920) as u32;
        let height = v.get("height").and_then(|x| x.as_u64()).unwrap_or(1080) as u32;
        let fps = v.get("fps").and_then(|x| x.as_f64()).unwrap_or(30.0);
        let assets: Vec<AssetRecord> = v
            .get("assets")
            .cloned()
            .and_then(|a| serde_json::from_value(a).ok())
            .unwrap_or_default();
        let transcripts: Vec<TranscriptRecord> = v
            .get("transcripts")
            .cloned()
            .and_then(|a| serde_json::from_value(a).ok())
            .unwrap_or_default();
        Ok(Self {
            path: Some(path),
            meta: ProjectMeta {
                id,
                name,
                width,
                height,
                fps,
            },
            assets,
            document: v,
            transcripts,
        })
    }

    pub fn project_dir(&self) -> Option<PathBuf> {
        self.path
            .as_ref()
            .and_then(|p| p.parent().map(|d| d.to_path_buf()))
    }

    pub fn timeline_json(&self) -> String {
        serde_json::to_string(&self.document).unwrap_or_else(|_| "{}".into())
    }

    pub fn apply_timeline(&mut self, timeline_json: &str) -> Result<(), StoreError> {
        let incoming: Value = serde_json::from_str(timeline_json)?;
        self.document = incoming;
        Ok(())
    }

    fn envelope_value(&self) -> Value {
        let mut v = if self.document.is_object() {
            self.document.clone()
        } else {
            json!({})
        };
        let obj = v.as_object_mut().unwrap();
        obj.insert("format".into(), json!(FORMAT));
        obj.insert("schemaVersion".into(), json!(SCHEMA_VERSION));
        obj.insert("id".into(), json!(self.meta.id));
        obj.insert("name".into(), json!(self.meta.name));
        obj.insert("width".into(), json!(self.meta.width));
        obj.insert("height".into(), json!(self.meta.height));
        obj.insert("fps".into(), json!(self.meta.fps));
        let dir = self.project_dir();
        let assets: Vec<AssetRecord> = self
            .assets
            .iter()
            .map(|a| {
                let mut a = a.clone();
                if let Some(ref d) = dir {
                    let abs = resolve_media_path(d, &a.master_path);
                    a.master_path = relativize_media_path(d, &abs);
                }
                a
            })
            .collect();
        obj.insert(
            "assets".into(),
            serde_json::to_value(&assets).unwrap_or(json!([])),
        );
        obj.insert(
            "transcripts".into(),
            serde_json::to_value(&self.transcripts).unwrap_or(json!([])),
        );
        v
    }

    pub fn save_self(&mut self) -> Result<(), StoreError> {
        let path = self
            .path
            .clone()
            .ok_or_else(|| StoreError::Msg("Usa Guardar como".into()))?;
        let v = self.envelope_value();
        let body = serde_json::to_vec_pretty(&v)?;
        write_atomic(&path, &body)?;
        self.document = v;
        Ok(())
    }

    pub fn save_as(&mut self, path: impl AsRef<Path>) -> Result<(), StoreError> {
        self.path = Some(ensure_vstudio_path(path.as_ref()));
        self.save_self()
    }

    pub fn save_timeline(&mut self, timeline_json: &str) -> Result<(), StoreError> {
        self.apply_timeline(timeline_json)?;
        self.save_self()
    }

    pub fn upsert_asset(&mut self, rec: AssetRecord) {
        if let Some(existing) = self.assets.iter_mut().find(|a| a.id == rec.id) {
            *existing = rec;
        } else {
            self.assets.push(rec);
        }
    }

    pub fn get_asset(&self, id: &str) -> Option<&AssetRecord> {
        self.assets.iter().find(|a| a.id == id)
    }

    pub fn get_asset_mut(&mut self, id: &str) -> Option<&mut AssetRecord> {
        self.assets.iter_mut().find(|a| a.id == id)
    }

    pub fn delete_asset(&mut self, id: &str) -> bool {
        let n = self.assets.len();
        self.assets.retain(|a| a.id != id);
        self.assets.len() != n
    }

    pub fn list_assets(&self) -> Vec<AssetRecord> {
        let mut v = self.assets.clone();
        v.sort_by(|a, b| a.original_name.cmp(&b.original_name));
        v
    }

    pub fn insert_transcript(&mut self, rec: TranscriptRecord) {
        self.transcripts.push(rec);
    }

    pub fn latest_transcript(&self) -> Option<&str> {
        self.transcripts.last().map(|t| t.words_json.as_str())
    }

    pub fn relink_asset(&mut self, id: &str, new_path: &Path) -> Result<(), StoreError> {
        if !new_path.is_file() {
            return Err(StoreError::Msg(format!(
                "no es un archivo: {}",
                new_path.display()
            )));
        }
        let canon = new_path
            .canonicalize()
            .unwrap_or_else(|_| new_path.to_path_buf());
        let bytes = std::fs::metadata(&canon).map(|m| m.len()).unwrap_or(0);
        let name = canon
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("media.bin")
            .to_string();
        let stored = if let Some(dir) = self.project_dir() {
            relativize_media_path(&dir, &canon)
        } else {
            canon.to_string_lossy().into_owned()
        };
        let old_paths = {
            let Some(asset) = self.get_asset(id) else {
                return Err(StoreError::Msg("asset not found".into()));
            };
            let mut v = vec![
                asset.master_path.clone(),
                asset
                    .resolved_master(self.project_dir().as_deref())
                    .to_string_lossy()
                    .into_owned(),
            ];
            if let Some(src) = &asset.source_path {
                v.push(src.clone());
            }
            v
        };
        let Some(asset) = self.get_asset_mut(id) else {
            return Err(StoreError::Msg("asset not found".into()));
        };
        asset.master_path = stored;
        asset.source_path = Some(canon.to_string_lossy().into_owned());
        asset.original_name = name;
        asset.bytes = bytes;
        asset.proxy_path = None;
        let new_abs = canon.to_string_lossy().into_owned();
        rewrite_clip_media_paths(&mut self.document, &old_paths, &new_abs);
        Ok(())
    }
}

fn rewrite_clip_media_paths(doc: &mut Value, olds: &[String], new_path: &str) {
    let Some(clips) = doc.get_mut("clips").and_then(|c| c.as_array_mut()) else {
        return;
    };
    for clip in clips {
        for key in ["masterPath", "path", "master_path"] {
            let matches = clip
                .get(key)
                .and_then(|v| v.as_str())
                .is_some_and(|p| olds.iter().any(|o| o == p));
            if matches {
                clip[key] = Value::String(new_path.to_string());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_create_open() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("vs-pf-{stamp}"));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("demo.vstudio");
        let mut pf = ProjectFile::create_at(&path, "Demo").unwrap();
        pf.upsert_asset(AssetRecord {
            id: "a1".into(),
            original_name: "clip.mp4".into(),
            master_path: "/tmp/clip.mp4".into(),
            proxy_path: None,
            source_path: Some("/tmp/clip.mp4".into()),
            bytes: 12,
        });
        pf.save_timeline(r#"{"clips":[{"id":"c1","path":"/tmp/clip.mp4"}]}"#)
            .unwrap();
        let loaded = ProjectFile::open(&path).unwrap();
        assert_eq!(loaded.meta.name, "Demo");
        assert_eq!(loaded.assets.len(), 1);
        assert!(loaded.timeline_json().contains("c1"));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn rejects_missing_format() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("vs-bad-{stamp}"));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("x.vstudio");
        std::fs::write(&path, r#"{"clips":[]}"#).unwrap();
        assert!(ProjectFile::open(&path).is_err());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn untitled_save_fails() {
        let mut pf = ProjectFile::untitled("x");
        let err = pf.save_self().unwrap_err().to_string();
        assert!(err.contains("Guardar como"), "{err}");
    }

    #[test]
    fn relink_updates_path() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("vs-relink-{stamp}"));
        std::fs::create_dir_all(&dir).unwrap();
        let media = dir.join("new.mp4");
        std::fs::write(&media, b"abc").unwrap();
        let mut pf = ProjectFile::create_at(dir.join("p.vstudio"), "P").unwrap();
        pf.upsert_asset(AssetRecord {
            id: "a1".into(),
            original_name: "old.mp4".into(),
            master_path: "/missing/old.mp4".into(),
            proxy_path: None,
            source_path: None,
            bytes: 0,
        });
        pf.document = json!({
            "clips": [{
                "id": "c1",
                "masterPath": "/missing/old.mp4",
                "path": "/missing/old.mp4"
            }]
        });
        pf.relink_asset("a1", &media).unwrap();
        assert_eq!(pf.get_asset("a1").unwrap().original_name, "new.mp4");
        assert!(pf.get_asset("a1").unwrap().proxy_path.is_none());
        assert!(!crate::paths::media_missing(
            pf.project_dir().as_deref(),
            &pf.get_asset("a1").unwrap().master_path
        ));
        let clip = &pf.document["clips"][0];
        assert_eq!(
            clip["masterPath"].as_str().unwrap(),
            media.canonicalize().unwrap().to_string_lossy()
        );
        let _ = std::fs::remove_dir_all(dir);
    }
}
