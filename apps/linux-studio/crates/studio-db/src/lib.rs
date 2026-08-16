//! SQLite store with WAL and schema migrations (PRAGMA user_version).

use rusqlite::{params, Connection};
use std::path::{Path, PathBuf};
use thiserror::Error;

pub const SCHEMA_VERSION: i32 = 1;

#[derive(Debug, Error)]
pub enum DbError {
    #[error("sqlite: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Msg(String),
}

pub struct StudioDb {
    conn: Connection,
    root: PathBuf,
}

impl StudioDb {
    pub fn open(root: impl AsRef<Path>) -> Result<Self, DbError> {
        let root = root.as_ref().to_path_buf();
        std::fs::create_dir_all(&root)?;
        for sub in ["uploads", "exports", "thumbs", "tmp", "music", "proxies", "library"] {
            std::fs::create_dir_all(root.join(sub))?;
        }
        let db_path = root.join("studio.sqlite");
        let conn = Connection::open(&db_path)?;
        conn.execute_batch(
            "PRAGMA journal_mode=WAL;
             PRAGMA synchronous=NORMAL;
             PRAGMA foreign_keys=ON;",
        )?;
        let mut db = Self { conn, root };
        db.migrate()?;
        Ok(db)
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn connection(&self) -> &Connection {
        &self.conn
    }

    fn migrate(&mut self) -> Result<(), DbError> {
        let ver: i32 = self
            .conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))?;
        if ver < 1 {
            self.conn.execute_batch(
                "
                CREATE TABLE IF NOT EXISTS projects (
                  id TEXT PRIMARY KEY,
                  name TEXT NOT NULL,
                  width INTEGER NOT NULL,
                  height INTEGER NOT NULL,
                  fps REAL NOT NULL,
                  timeline_json TEXT NOT NULL DEFAULT '{}',
                  created_at TEXT NOT NULL,
                  updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS assets (
                  id TEXT PRIMARY KEY,
                  project_id TEXT NOT NULL,
                  original_name TEXT NOT NULL,
                  master_path TEXT NOT NULL,
                  proxy_path TEXT,
                  bytes INTEGER NOT NULL DEFAULT 0,
                  FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS jobs (
                  id TEXT PRIMARY KEY,
                  project_id TEXT NOT NULL,
                  preset TEXT,
                  status TEXT NOT NULL,
                  progress REAL NOT NULL DEFAULT 0,
                  payload_json TEXT NOT NULL DEFAULT '{}',
                  result_json TEXT,
                  created_at TEXT NOT NULL,
                  updated_at TEXT NOT NULL,
                  FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS job_steps (
                  id TEXT PRIMARY KEY,
                  job_id TEXT NOT NULL,
                  key TEXT NOT NULL,
                  status TEXT NOT NULL,
                  progress REAL NOT NULL DEFAULT 0,
                  error TEXT,
                  FOREIGN KEY(job_id) REFERENCES jobs(id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS transcripts (
                  id TEXT PRIMARY KEY,
                  project_id TEXT NOT NULL,
                  asset_id TEXT,
                  words_json TEXT NOT NULL DEFAULT '[]',
                  FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
                );
                ",
            )?;
            self.conn
                .pragma_update(None, "user_version", SCHEMA_VERSION)?;
        }
        Ok(())
    }

    pub fn schema_version(&self) -> Result<i32, DbError> {
        Ok(self
            .conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))?)
    }

    pub fn insert_project(
        &self,
        id: &str,
        name: &str,
        width: u32,
        height: u32,
        fps: f64,
    ) -> Result<(), DbError> {
        let now = chrono::Utc::now().to_rfc3339();
        self.conn.execute(
            "INSERT INTO projects (id, name, width, height, fps, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
            params![id, name, width, height, fps, now],
        )?;
        Ok(())
    }

    pub fn insert_asset(
        &self,
        id: &str,
        project_id: &str,
        original_name: &str,
        master_path: &str,
        proxy_path: Option<&str>,
        bytes: u64,
    ) -> Result<(), DbError> {
        self.conn.execute(
            "INSERT INTO assets (id, project_id, original_name, master_path, proxy_path, bytes)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![id, project_id, original_name, master_path, proxy_path, bytes as i64],
        )?;
        Ok(())
    }

    pub fn set_proxy_path(&self, asset_id: &str, proxy_path: &str) -> Result<(), DbError> {
        self.conn.execute(
            "UPDATE assets SET proxy_path = ?1 WHERE id = ?2",
            params![proxy_path, asset_id],
        )?;
        Ok(())
    }

    pub fn list_assets(&self, project_id: &str) -> Result<Vec<(String, String, String, Option<String>, u64)>, DbError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, original_name, master_path, proxy_path, bytes FROM assets WHERE project_id = ?1 ORDER BY original_name",
        )?;
        let rows = stmt.query_map(params![project_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, i64>(4)? as u64,
            ))
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }

    pub fn get_asset(&self, id: &str) -> Result<Option<(String, String, String, Option<String>, u64)>, DbError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, original_name, master_path, proxy_path, bytes FROM assets WHERE id = ?1",
        )?;
        let mut rows = stmt.query_map(params![id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, i64>(4)? as u64,
            ))
        })?;
        Ok(rows.next().transpose()?)
    }
}

/// Default data root: ~/.local/share/video-studio
pub fn default_data_root() -> PathBuf {
    let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("."));
    home.join(".local/share/video-studio")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn opens_and_migrates() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-db-test-{stamp}"));
        let db = StudioDb::open(&dir).expect("open");
        assert_eq!(db.schema_version().unwrap(), SCHEMA_VERSION);
        db.insert_project("p1", "Test", 1920, 1080, 30.0).unwrap();
        let _ = std::fs::remove_dir_all(dir);
    }
}
