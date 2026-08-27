//! SQLite store with WAL and schema migrations (PRAGMA user_version).

use rusqlite::{params, params_from_iter, Connection};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use thiserror::Error;

pub const SCHEMA_VERSION: i32 = 4;

/// Fila de `assets`: id, nombre original, master, proxy, bytes, source_path.
pub type AssetRow = (String, String, String, Option<String>, u64, Option<String>);
/// Fila de `jobs`: id, proyecto, preset, estado, progreso, payload, resultado.
pub type JobRow = (String, String, String, String, f64, String, Option<String>);
/// Listado de jobs: id, preset, estado, progreso, result_json.
pub type JobListRow = (String, Option<String>, String, f64, Option<String>);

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
        for sub in [
            "uploads", "exports", "thumbs", "tmp", "music", "proxies", "library",
        ] {
            std::fs::create_dir_all(root.join(sub))?;
        }
        let db_path = root.join("studio.sqlite");
        let conn = Connection::open(&db_path)?;
        conn.busy_timeout(std::time::Duration::from_millis(5000))?;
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
            self.conn.pragma_update(None, "user_version", 1)?;
        }
        let ver: i32 = self
            .conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))?;
        if ver < 2 {
            self.conn.execute_batch(
                "
                CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
                CREATE INDEX IF NOT EXISTS idx_job_steps_job_id ON job_steps(job_id);
                ",
            )?;
            self.conn.pragma_update(None, "user_version", 2)?;
        }
        let ver: i32 = self
            .conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))?;
        if ver < 3 {
            // Los tres listados de la app filtran por project_id y hacían SCAN.
            // Las columnas extra cubren el ORDER BY, así que se evita el sort.
            self.conn.execute_batch(
                "
                CREATE INDEX IF NOT EXISTS idx_assets_project
                    ON assets(project_id, original_name);
                CREATE INDEX IF NOT EXISTS idx_jobs_project
                    ON jobs(project_id, created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_transcripts_project
                    ON transcripts(project_id);
                ",
            )?;
            self.conn.pragma_update(None, "user_version", 3)?;
        }
        let ver: i32 = self
            .conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))?;
        if ver < 4 {
            // Ruta del archivo importado (fuera de data_root) para «Eliminar de disco».
            let has_source = {
                let mut stmt = self.conn.prepare("PRAGMA table_info(assets)")?;
                let cols = stmt.query_map([], |r| r.get::<_, String>(1))?;
                let names: Vec<String> = cols.filter_map(|r| r.ok()).collect();
                names.iter().any(|n| n == "source_path")
            };
            if !has_source {
                self.conn
                    .execute("ALTER TABLE assets ADD COLUMN source_path TEXT", [])?;
            }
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

    pub fn wal_checkpoint(&self) -> Result<(), DbError> {
        self.conn
            .execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;
        Ok(())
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
            params![
                id,
                project_id,
                original_name,
                master_path,
                proxy_path,
                bytes as i64
            ],
        )?;
        Ok(())
    }

    pub fn set_asset_source_path(&self, id: &str, source_path: &str) -> Result<(), DbError> {
        self.conn.execute(
            "UPDATE assets SET source_path = ?1 WHERE id = ?2",
            params![source_path, id],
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

    pub fn list_assets(&self, project_id: &str) -> Result<Vec<AssetRow>, DbError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, original_name, master_path, proxy_path, bytes, source_path FROM assets WHERE project_id = ?1 ORDER BY original_name",
        )?;
        let rows = stmt.query_map(params![project_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, i64>(4)? as u64,
                r.get::<_, Option<String>>(5)?,
            ))
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }

    pub fn list_asset_proxy_rows(&self) -> Result<Vec<(String, String, Option<String>)>, DbError> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, master_path, proxy_path FROM assets ORDER BY original_name")?;
        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
            ))
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }

    pub fn get_asset(&self, id: &str) -> Result<Option<AssetRow>, DbError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, original_name, master_path, proxy_path, bytes, source_path FROM assets WHERE id = ?1",
        )?;
        let mut rows = stmt.query_map(params![id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, i64>(4)? as u64,
                r.get::<_, Option<String>>(5)?,
            ))
        })?;
        Ok(rows.next().transpose()?)
    }

    pub fn delete_asset(&self, id: &str) -> Result<bool, DbError> {
        let n = self
            .conn
            .execute("DELETE FROM assets WHERE id = ?1", params![id])?;
        Ok(n > 0)
    }

    pub fn project_name(&self, id: &str) -> Result<Option<String>, DbError> {
        let mut stmt = self
            .conn
            .prepare("SELECT name FROM projects WHERE id = ?1")?;
        let mut rows = stmt.query_map(params![id], |r| r.get::<_, String>(0))?;
        Ok(rows.next().transpose()?)
    }

    pub fn latest_project_id(&self) -> Result<Option<(String, String)>, DbError> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, name FROM projects ORDER BY updated_at DESC LIMIT 1")?;
        let mut rows =
            stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        Ok(rows.next().transpose()?)
    }

    pub fn save_timeline(&self, project_id: &str, timeline_json: &str) -> Result<(), DbError> {
        let now = chrono::Utc::now().to_rfc3339();
        self.conn.execute(
            "UPDATE projects SET timeline_json = ?1, updated_at = ?2 WHERE id = ?3",
            params![timeline_json, now, project_id],
        )?;
        Ok(())
    }

    pub fn load_timeline(&self, project_id: &str) -> Result<String, DbError> {
        let mut stmt = self
            .conn
            .prepare("SELECT timeline_json FROM projects WHERE id = ?1")?;
        let mut rows = stmt.query_map(params![project_id], |r| r.get::<_, String>(0))?;
        Ok(rows.next().transpose()?.unwrap_or_else(|| "{}".into()))
    }

    pub fn latest_transcript(&self, project_id: &str) -> Result<Option<String>, DbError> {
        let mut stmt = self.conn.prepare(
            "SELECT words_json FROM transcripts WHERE project_id = ?1 ORDER BY rowid DESC LIMIT 1",
        )?;
        let mut rows = stmt.query_map(params![project_id], |r| r.get::<_, String>(0))?;
        Ok(rows.next().transpose()?)
    }

    pub fn insert_job(
        &self,
        id: &str,
        project_id: &str,
        preset: &str,
        payload_json: &str,
    ) -> Result<(), DbError> {
        let now = chrono::Utc::now().to_rfc3339();
        self.conn.execute(
            "INSERT INTO jobs (id, project_id, preset, status, progress, payload_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, 'queued', 0, ?4, ?5, ?5)",
            params![id, project_id, preset, payload_json, now],
        )?;
        Ok(())
    }

    pub fn insert_job_steps(&self, job_id: &str, keys: &[&str]) -> Result<(), DbError> {
        for key in keys {
            let sid = format!("{job_id}:{key}");
            self.conn.execute(
                "INSERT OR REPLACE INTO job_steps (id, job_id, key, status, progress, error)
                 VALUES (?1, ?2, ?3, 'queued', 0, NULL)",
                params![sid, job_id, *key],
            )?;
        }
        Ok(())
    }

    pub fn update_job_step(
        &self,
        job_id: &str,
        key: &str,
        status: &str,
        error: Option<&str>,
    ) -> Result<(), DbError> {
        self.conn.execute(
            "UPDATE job_steps SET status = ?1, error = ?2 WHERE job_id = ?3 AND key = ?4",
            params![status, error, job_id, key],
        )?;
        Ok(())
    }

    pub fn job_steps_json(&self, job_id: &str) -> Result<String, DbError> {
        let map = self.job_steps_for_ids(&[job_id.to_string()])?;
        let empty: Vec<serde_json::Value> = Vec::new();
        Ok(
            serde_json::to_string(map.get(job_id).unwrap_or(&empty))
                .unwrap_or_else(|_| "[]".into()),
        )
    }

    /// Una consulta para todos los `job_id` (evita N+1 en `list_jobs_json`).
    fn job_steps_for_ids(
        &self,
        job_ids: &[String],
    ) -> Result<HashMap<String, Vec<serde_json::Value>>, DbError> {
        let mut map: HashMap<String, Vec<serde_json::Value>> = HashMap::new();
        if job_ids.is_empty() {
            return Ok(map);
        }
        let placeholders = vec!["?"; job_ids.len()].join(",");
        let sql = format!(
            "SELECT job_id, key, status, error FROM job_steps WHERE job_id IN ({placeholders}) ORDER BY rowid"
        );
        let mut stmt = self.conn.prepare(&sql)?;
        let rows = stmt.query_map(params_from_iter(job_ids.iter()), |r| {
            Ok((
                r.get::<_, String>(0)?,
                serde_json::json!({
                    "key": r.get::<_, String>(1)?,
                    "status": r.get::<_, String>(2)?,
                    "error": r.get::<_, Option<String>>(3)?,
                }),
            ))
        })?;
        for row in rows {
            let (job_id, step) = row?;
            map.entry(job_id).or_default().push(step);
        }
        Ok(map)
    }

    pub fn get_job(&self, id: &str) -> Result<Option<JobRow>, DbError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, project_id, preset, status, progress, payload_json, result_json FROM jobs WHERE id = ?1",
        )?;
        let mut rows = stmt.query_map(params![id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                r.get::<_, String>(3)?,
                r.get::<_, f64>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, Option<String>>(6)?,
            ))
        })?;
        Ok(rows.next().transpose()?)
    }

    pub fn retry_job(&self, id: &str) -> Result<bool, DbError> {
        let now = chrono::Utc::now().to_rfc3339();
        let n = self.conn.execute(
            "UPDATE jobs SET status = 'queued', progress = 0, result_json = NULL, updated_at = ?1
             WHERE id = ?2 AND status IN ('failed','cancelled')",
            params![now, id],
        )?;
        if n > 0 {
            self.reset_job_steps_for_retry(id)?;
        }
        Ok(n > 0)
    }

    /// Re-queue only the failed step and everything after it; keep `done` steps.
    fn reset_job_steps_for_retry(&self, job_id: &str) -> Result<(), DbError> {
        let keys: Vec<(String, String)> = {
            let mut stmt = self
                .conn
                .prepare("SELECT key, status FROM job_steps WHERE job_id = ?1 ORDER BY rowid")?;
            let rows = stmt.query_map(params![job_id], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
            })?;
            rows.collect::<Result<Vec<_>, _>>()?
        };
        let mut reset = false;
        for (key, status) in keys {
            if !reset && (status == "failed" || status == "cancelled" || status == "running") {
                reset = true;
            }
            if reset {
                self.conn.execute(
                    "UPDATE job_steps SET status = 'queued', progress = 0, error = NULL
                     WHERE job_id = ?1 AND key = ?2",
                    params![job_id, key],
                )?;
            }
        }
        if !reset {
            self.conn.execute(
                "UPDATE job_steps SET status = 'queued', progress = 0, error = NULL WHERE job_id = ?1",
                params![job_id],
            )?;
        }
        Ok(())
    }

    /// Crash/kill left jobs in `running`. Mark them failed so the UI can retry.
    pub fn reclaim_orphaned_jobs(&self) -> Result<u64, DbError> {
        let now = chrono::Utc::now().to_rfc3339();
        let result = serde_json::json!({"error": "La tarea se interrumpió"}).to_string();
        let n = self.conn.execute(
            "UPDATE jobs SET status = 'failed', result_json = ?1, updated_at = ?2
             WHERE status = 'running'",
            params![result, now],
        )?;
        self.conn.execute(
            "UPDATE job_steps SET status = 'failed', error = ?1 WHERE status = 'running'",
            params!["La tarea se interrumpió"],
        )?;
        Ok(n as u64)
    }

    pub fn claim_next_job(&self) -> Result<Option<(String, String, String, String)>, DbError> {
        self.conn.execute_batch("BEGIN IMMEDIATE")?;
        let result = self.claim_next_job_inner();
        match result {
            Ok(v) => {
                self.conn.execute_batch("COMMIT")?;
                Ok(v)
            }
            Err(e) => {
                let _ = self.conn.execute_batch("ROLLBACK");
                Err(e)
            }
        }
    }

    fn claim_next_job_inner(&self) -> Result<Option<(String, String, String, String)>, DbError> {
        let row = {
            let mut stmt = self.conn.prepare(
                "SELECT id, project_id, preset, payload_json FROM jobs
                 WHERE status = 'queued' ORDER BY created_at LIMIT 1",
            )?;
            let mut rows = stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                    r.get::<_, String>(3)?,
                ))
            })?;
            let row = rows.next().transpose()?;
            drop(rows);
            drop(stmt);
            row
        };
        if let Some((id, project_id, preset, payload)) = row {
            let now = chrono::Utc::now().to_rfc3339();
            let n = self.conn.execute(
                "UPDATE jobs SET status = 'running', updated_at = ?1 WHERE id = ?2 AND status = 'queued'",
                params![now, id],
            )?;
            if n == 0 {
                return Ok(None);
            }
            return Ok(Some((id, project_id, preset, payload)));
        }
        Ok(None)
    }

    pub fn update_job(
        &self,
        id: &str,
        status: &str,
        progress: f64,
        result_json: Option<&str>,
    ) -> Result<(), DbError> {
        let now = chrono::Utc::now().to_rfc3339();
        self.conn.execute(
            "UPDATE jobs SET status = ?1, progress = ?2, result_json = COALESCE(?3, result_json), updated_at = ?4 WHERE id = ?5",
            params![status, progress, result_json, now, id],
        )?;
        Ok(())
    }

    pub fn cancel_job(&self, id: &str) -> Result<(), DbError> {
        let now = chrono::Utc::now().to_rfc3339();
        self.conn.execute(
            "UPDATE jobs SET status = 'cancelled', updated_at = ?1 WHERE id = ?2 AND status IN ('queued','running','awaiting_review')",
            params![now, id],
        )?;
        self.conn.execute(
            "UPDATE job_steps SET status = 'cancelled' WHERE job_id = ?1 AND status IN ('queued','running')",
            params![id],
        )?;
        Ok(())
    }

    /// Jobs still consuming CPU / holding the worker (queued or running).
    pub fn count_active_jobs(&self) -> Result<u64, DbError> {
        let n: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM jobs WHERE status IN ('queued','running')",
            [],
            |r| r.get(0),
        )?;
        Ok(n as u64)
    }

    pub fn list_jobs_json(&self, project_id: &str) -> Result<String, DbError> {
        let jobs: Vec<JobListRow> = {
            let mut stmt = self.conn.prepare(
                "SELECT id, preset, status, progress, result_json FROM jobs WHERE project_id = ?1 ORDER BY created_at DESC LIMIT 50",
            )?;
            let rows = stmt.query_map(params![project_id], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, f64>(3)?,
                    r.get::<_, Option<String>>(4)?,
                ))
            })?;
            rows.collect::<Result<Vec<_>, _>>()?
        };
        let ids: Vec<String> = jobs.iter().map(|(id, _, _, _, _)| id.clone()).collect();
        let steps_by_job = self.job_steps_for_ids(&ids)?;
        let mut items = Vec::new();
        for (id, preset, status, progress, result_json) in jobs {
            let empty: Vec<serde_json::Value> = Vec::new();
            let step_list = steps_by_job.get(&id).unwrap_or(&empty);
            let step = step_list
                .iter()
                .find(|s| s.get("status") == Some(&serde_json::json!("running")))
                .or_else(|| {
                    step_list
                        .iter()
                        .rev()
                        .find(|s| s.get("status") == Some(&serde_json::json!("done")))
                })
                .and_then(|s| s.get("key").and_then(|k| k.as_str()))
                .unwrap_or("")
                .to_string();
            let error = result_json
                .as_ref()
                .and_then(|j| serde_json::from_str::<serde_json::Value>(j).ok())
                .and_then(|v| {
                    v.get("error")
                        .and_then(|e| e.as_str())
                        .map(|s| s.to_string())
                });
            items.push(serde_json::json!({
                "id": id,
                "preset": preset,
                "status": status,
                "progress": progress,
                "result_json": result_json,
                "step": step,
                "steps": step_list,
                "error": error,
            }));
        }
        Ok(serde_json::to_string(&items).unwrap_or_else(|_| "[]".into()))
    }

    pub fn list_projects_json(&self) -> Result<String, DbError> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, name, updated_at FROM projects ORDER BY updated_at DESC")?;
        let rows = stmt.query_map([], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "name": r.get::<_, String>(1)?,
                "updated_at": r.get::<_, String>(2)?,
            }))
        })?;
        let mut items = Vec::new();
        for row in rows {
            items.push(row?);
        }
        Ok(serde_json::to_string(&items).unwrap_or_else(|_| "[]".into()))
    }

    pub fn job_status(&self, id: &str) -> Result<Option<(String, f64)>, DbError> {
        let mut stmt = self
            .conn
            .prepare("SELECT status, progress FROM jobs WHERE id = ?1")?;
        let mut rows = stmt.query_map(params![id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, f64>(1)?))
        })?;
        Ok(rows.next().transpose()?)
    }
}

/// Default data root: `VIDEO_STUDIO_DATA_ROOT` or ~/.local/share/video-studio
pub fn default_data_root() -> PathBuf {
    if let Ok(p) = std::env::var("VIDEO_STUDIO_DATA_ROOT") {
        if !p.is_empty() {
            return PathBuf::from(p);
        }
    }
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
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

    #[test]
    fn asset_source_path_roundtrip() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-db-src-{stamp}"));
        let db = StudioDb::open(&dir).expect("open");
        assert_eq!(db.schema_version().unwrap(), SCHEMA_VERSION);
        db.insert_project("p1", "Test", 1920, 1080, 30.0).unwrap();
        db.insert_asset("a1", "p1", "clip.mp4", "/m/clip.mp4", None, 12)
            .unwrap();
        db.set_asset_source_path("a1", "/home/u/Videos/clip.mp4")
            .unwrap();
        let row = db.get_asset("a1").unwrap().unwrap();
        assert_eq!(row.5.as_deref(), Some("/home/u/Videos/clip.mp4"));
        let listed = db.list_assets("p1").unwrap();
        assert_eq!(listed[0].5.as_deref(), Some("/home/u/Videos/clip.mp4"));
        db.wal_checkpoint().unwrap();
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn migrate_v4_source_path_idempotent() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-db-v4-{stamp}"));
        {
            let db = StudioDb::open(&dir).expect("open");
            assert_eq!(db.schema_version().unwrap(), SCHEMA_VERSION);
            db.connection()
                .pragma_update(None, "user_version", 3)
                .unwrap();
        }
        let db = StudioDb::open(&dir).expect("reopen");
        assert_eq!(db.schema_version().unwrap(), SCHEMA_VERSION);
        db.insert_project("p1", "Test", 1920, 1080, 30.0).unwrap();
        db.insert_asset("a1", "p1", "clip.mp4", "/m/clip.mp4", None, 12)
            .unwrap();
        db.set_asset_source_path("a1", "/tmp/in.mp4").unwrap();
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn claim_next_job_two_connections_one_winner() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-db-claim-{stamp}"));
        let setup = StudioDb::open(&dir).expect("open");
        setup
            .insert_project("p1", "Test", 1920, 1080, 30.0)
            .unwrap();
        setup.insert_job("j1", "p1", "silence-only", "{}").unwrap();
        drop(setup);

        let barrier = std::sync::Arc::new(std::sync::Barrier::new(2));
        let dir_a = dir.clone();
        let dir_b = dir.clone();
        let b1 = barrier.clone();
        let b2 = barrier;
        let h1 = std::thread::spawn(move || {
            let db = StudioDb::open(&dir_a).unwrap();
            b1.wait();
            db.claim_next_job().unwrap()
        });
        let h2 = std::thread::spawn(move || {
            let db = StudioDb::open(&dir_b).unwrap();
            b2.wait();
            db.claim_next_job().unwrap()
        });
        let a = h1.join().expect("join a");
        let b = h2.join().expect("join b");
        let somes = [a.is_some(), b.is_some()]
            .into_iter()
            .filter(|x| *x)
            .count();
        assert_eq!(somes, 1, "exactly one connection must claim the job");
        let id = a.or(b).unwrap().0;
        assert_eq!(id, "j1");
        let check = StudioDb::open(&dir).unwrap();
        let (_, _, _, status, _, _, _) = check.get_job("j1").unwrap().unwrap();
        assert_eq!(status, "running");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn list_jobs_json_two_jobs_includes_steps() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-db-jobs-{stamp}"));
        let db = StudioDb::open(&dir).expect("open");
        db.insert_project("p1", "Test", 1920, 1080, 30.0).unwrap();
        db.insert_job("j1", "p1", "silence-only", "{}").unwrap();
        db.insert_job("j2", "p1", "highlights", "{}").unwrap();
        db.insert_job_steps("j1", &["probe", "export"]).unwrap();
        db.insert_job_steps("j2", &["probe"]).unwrap();
        db.update_job_step("j2", "probe", "running", None).unwrap();
        db.update_job_step("j1", "probe", "done", None).unwrap();

        let parsed: serde_json::Value =
            serde_json::from_str(&db.list_jobs_json("p1").unwrap()).unwrap();
        let arr = parsed.as_array().expect("array");
        assert_eq!(arr.len(), 2, "ambos jobs del proyecto");

        let by_id: HashMap<&str, &serde_json::Value> = arr
            .iter()
            .filter_map(|j| j.get("id").and_then(|id| id.as_str()).map(|id| (id, j)))
            .collect();
        assert!(by_id.contains_key("j1"));
        assert!(by_id.contains_key("j2"));

        let j1 = by_id["j1"];
        let j1_steps = j1["steps"].as_array().expect("j1 steps");
        assert_eq!(j1_steps.len(), 2);
        assert_eq!(j1["step"], "probe");

        let j2 = by_id["j2"];
        let j2_steps = j2["steps"].as_array().expect("j2 steps");
        assert_eq!(j2_steps.len(), 1);
        assert_eq!(j2["step"], "probe");
        assert_eq!(j2_steps[0]["status"], "running");

        let other = db.list_jobs_json("p-missing").unwrap();
        assert_eq!(other, "[]");

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn reclaim_orphaned_running_then_retry() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-db-reclaim-{stamp}"));
        let db = StudioDb::open(&dir).expect("open");
        db.insert_project("p1", "Test", 1920, 1080, 30.0).unwrap();
        db.insert_job("j1", "p1", "silence-only", "{}").unwrap();
        db.insert_job_steps("j1", &["probe", "export"]).unwrap();
        db.update_job("j1", "running", 0.2, None).unwrap();
        db.update_job_step("j1", "probe", "done", None).unwrap();
        db.update_job_step("j1", "export", "running", None).unwrap();

        assert_eq!(db.reclaim_orphaned_jobs().unwrap(), 1);
        let (_, _, _, status, _, _, result) = db.get_job("j1").unwrap().unwrap();
        assert_eq!(status, "failed");
        assert!(
            result
                .as_deref()
                .unwrap_or("")
                .contains("La tarea se interrumpió"),
            "{result:?}"
        );
        let steps: serde_json::Value =
            serde_json::from_str(&db.job_steps_json("j1").unwrap()).unwrap();
        assert_eq!(steps[0]["status"], "done");
        assert_eq!(steps[1]["status"], "failed");

        assert!(db.retry_job("j1").unwrap());
        let (_, _, _, status, progress, _, _) = db.get_job("j1").unwrap().unwrap();
        assert_eq!(status, "queued");
        assert_eq!(progress, 0.0);
        let steps: serde_json::Value =
            serde_json::from_str(&db.job_steps_json("j1").unwrap()).unwrap();
        assert_eq!(steps[0]["status"], "done", "completed steps stay done");
        assert_eq!(steps[1]["status"], "queued");

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn cancel_job_marks_running_steps_cancelled() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-db-cancel-{stamp}"));
        let db = StudioDb::open(&dir).expect("open");
        db.insert_project("p1", "Test", 1920, 1080, 30.0).unwrap();
        db.insert_job("j1", "p1", "silence-only", "{}").unwrap();
        db.insert_job_steps("j1", &["probe", "export"]).unwrap();
        db.update_job("j1", "running", 0.1, None).unwrap();
        db.update_job_step("j1", "probe", "running", None).unwrap();
        db.cancel_job("j1").unwrap();
        let (_, _, _, status, _, _, _) = db.get_job("j1").unwrap().unwrap();
        assert_eq!(status, "cancelled");
        let steps: serde_json::Value =
            serde_json::from_str(&db.job_steps_json("j1").unwrap()).unwrap();
        assert_eq!(steps[0]["status"], "cancelled");
        assert_eq!(steps[1]["status"], "cancelled");
        let _ = std::fs::remove_dir_all(dir);
    }
}
