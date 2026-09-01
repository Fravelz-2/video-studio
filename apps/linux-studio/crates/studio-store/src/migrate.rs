use crate::paths::{sanitize_file_stem, unique_vstudio_path};
use crate::project::{AssetRecord, ProjectFile, FORMAT, SCHEMA_VERSION};
use crate::recents::{self, RecentEntry};
use crate::StoreError;
use rusqlite::Connection;
use serde_json::json;
use std::path::{Path, PathBuf};

pub const MIGRATED_MARK: &str = ".migrated-vstudio";

pub fn migrated_mark(data_root: &Path) -> PathBuf {
    data_root.join(MIGRATED_MARK)
}

/// One-shot: copy SQLite projects into `.vstudio` files. Does not delete the db.
pub fn migrate_sqlite(
    sqlite_path: &Path,
    dest_dir: &Path,
    data_root: &Path,
) -> Result<Vec<PathBuf>, StoreError> {
    if !sqlite_path.is_file() {
        return Ok(Vec::new());
    }
    std::fs::create_dir_all(dest_dir)?;
    let conn = Connection::open(sqlite_path)?;
    let mut stmt = conn.prepare(
        "SELECT id, name, width, height, fps, timeline_json, updated_at FROM projects ORDER BY updated_at",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, i64>(2)? as u32,
            r.get::<_, i64>(3)? as u32,
            r.get::<_, f64>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, String>(6)?,
        ))
    })?;
    let mut written = Vec::new();
    for row in rows {
        let (id, name, width, height, fps, timeline_json, updated_at) = row?;
        let stem = if name.trim().is_empty() {
            sanitize_file_stem(&id)
        } else {
            sanitize_file_stem(&name)
        };
        let path = unique_vstudio_path(dest_dir, &stem);
        let mut pf = ProjectFile::untitled(&name);
        pf.meta.id = id.clone();
        pf.meta.width = width;
        pf.meta.height = height;
        pf.meta.fps = fps;
        pf.path = Some(path.clone());
        let doc: serde_json::Value =
            serde_json::from_str(&timeline_json).unwrap_or_else(|_| json!({}));
        pf.document = doc;
        let mut astmt = conn.prepare(
            "SELECT id, original_name, master_path, proxy_path, bytes, source_path FROM assets WHERE project_id = ?1",
        )?;
        let assets = astmt.query_map([&id], |r| {
            Ok(AssetRecord {
                id: r.get(0)?,
                original_name: r.get(1)?,
                master_path: r.get(2)?,
                proxy_path: r.get(3)?,
                bytes: r.get::<_, i64>(4)? as u64,
                source_path: r.get(5)?,
            })
        })?;
        for a in assets {
            pf.upsert_asset(a?);
        }
        if let Ok(mut tstmt) = conn.prepare(
            "SELECT id, asset_id, words_json FROM transcripts WHERE project_id = ?1 ORDER BY rowid",
        ) {
            if let Ok(trows) = tstmt.query_map([&id], |r| {
                Ok(crate::project::TranscriptRecord {
                    id: r.get(0)?,
                    asset_id: r.get(1)?,
                    words_json: r.get(2)?,
                })
            }) {
                for t in trows.flatten() {
                    pf.insert_transcript(t);
                }
            }
        }
        pf.save_self()?;
        recents::add(
            data_root,
            RecentEntry {
                path: path.to_string_lossy().into_owned(),
                name: pf.meta.name.clone(),
                id: pf.meta.id.clone(),
                updated_at,
            },
        )?;
        written.push(path);
    }
    std::fs::write(migrated_mark(data_root), FORMAT)?;
    let _ = SCHEMA_VERSION;
    Ok(written)
}

pub fn default_migrate_dest() -> PathBuf {
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    let docs = home.join("Documentos").join("Video Studio");
    if home.join("Documentos").is_dir() || !home.join("Documents").is_dir() {
        docs
    } else {
        home.join("Documents").join("Video Studio")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::params;

    #[test]
    fn migrate_sqlite_writes_vstudio() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("vs-mig-{stamp}"));
        std::fs::create_dir_all(&dir).unwrap();
        let sqlite = dir.join("studio.sqlite");
        let conn = Connection::open(&sqlite).unwrap();
        conn.execute_batch(
            "CREATE TABLE projects (
               id TEXT PRIMARY KEY, name TEXT, width INTEGER, height INTEGER, fps REAL,
               timeline_json TEXT, created_at TEXT, updated_at TEXT
             );
             CREATE TABLE assets (
               id TEXT, project_id TEXT, original_name TEXT, master_path TEXT,
               proxy_path TEXT, bytes INTEGER, source_path TEXT
             );
             CREATE TABLE transcripts (
               id TEXT, project_id TEXT, asset_id TEXT, words_json TEXT
             );",
        )
        .unwrap();
        conn.execute(
            "INSERT INTO projects VALUES ('p1','Alpha',1920,1080,30,'{\"clips\":[{\"id\":\"c\"}]}','t','t')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO assets VALUES ('a1','p1','clip.mp4','/m/clip.mp4',NULL,10,'/src/clip.mp4')",
            params![],
        )
        .unwrap();
        drop(conn);
        let dest = dir.join("out");
        let data = dir.join("data");
        let paths = migrate_sqlite(&sqlite, &dest, &data).unwrap();
        assert_eq!(paths.len(), 1);
        let pf = ProjectFile::open(&paths[0]).unwrap();
        assert_eq!(pf.meta.name, "Alpha");
        assert_eq!(pf.assets.len(), 1);
        assert!(pf.timeline_json().contains("clips"));
        assert!(migrated_mark(&data).is_file());
        let rec = recents::existing(&data).unwrap();
        assert_eq!(rec.len(), 1);
        let _ = std::fs::remove_dir_all(dir);
    }
}
