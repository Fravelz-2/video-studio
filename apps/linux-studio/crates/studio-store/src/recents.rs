use crate::StoreError;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RecentEntry {
    pub path: String,
    pub name: String,
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub updated_at: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct RecentsFile {
    #[serde(default)]
    items: Vec<RecentEntry>,
}

pub fn recents_path(data_root: &Path) -> PathBuf {
    data_root.join("recents.json")
}

pub fn load(data_root: &Path) -> Result<Vec<RecentEntry>, StoreError> {
    let path = recents_path(data_root);
    if !path.is_file() {
        return Ok(Vec::new());
    }
    let raw = std::fs::read_to_string(&path)?;
    let parsed: RecentsFile = serde_json::from_str(&raw).unwrap_or_default();
    Ok(parsed.items)
}

pub fn save(data_root: &Path, items: &[RecentEntry]) -> Result<(), StoreError> {
    std::fs::create_dir_all(data_root)?;
    let body = serde_json::to_vec_pretty(&RecentsFile {
        items: items.to_vec(),
    })?;
    crate::paths::write_atomic(&recents_path(data_root), &body)?;
    Ok(())
}

pub fn add(data_root: &Path, entry: RecentEntry) -> Result<Vec<RecentEntry>, StoreError> {
    let mut items = load(data_root)?;
    items.retain(|e| e.path != entry.path && (entry.id.is_empty() || e.id != entry.id));
    items.insert(0, entry);
    items.truncate(30);
    save(data_root, &items)?;
    Ok(items)
}

/// Recents whose `.vstudio` still exists, newest first.
pub fn existing(data_root: &Path) -> Result<Vec<RecentEntry>, StoreError> {
    let items = load(data_root)?;
    Ok(items
        .into_iter()
        .filter(|e| Path::new(&e.path).is_file())
        .collect())
}

pub fn find_path_for_id(data_root: &Path, id: &str) -> Result<Option<PathBuf>, StoreError> {
    if id.is_empty() {
        return Ok(None);
    }
    for e in existing(data_root)? {
        if e.id == id {
            return Ok(Some(PathBuf::from(e.path)));
        }
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn add_and_drop_missing() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("vs-rec-{stamp}"));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("a.vstudio");
        std::fs::write(&file, b"{}").unwrap();
        add(
            &dir,
            RecentEntry {
                path: file.to_string_lossy().into_owned(),
                name: "A".into(),
                id: "id-a".into(),
                updated_at: "t".into(),
            },
        )
        .unwrap();
        assert_eq!(existing(&dir).unwrap().len(), 1);
        std::fs::remove_file(&file).unwrap();
        assert!(existing(&dir).unwrap().is_empty());
        let _ = std::fs::remove_dir_all(dir);
    }
}
