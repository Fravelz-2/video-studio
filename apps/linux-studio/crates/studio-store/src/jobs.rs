use crate::flock::FileLock;
use crate::StoreError;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

pub type JobRow = (String, String, String, String, f64, String, Option<String>);
pub type JobListRow = (String, Option<String>, String, f64, Option<String>);

#[derive(Debug, Clone, Serialize, Deserialize)]
struct JobStepRec {
    key: String,
    status: String,
    #[serde(default)]
    progress: f64,
    #[serde(default)]
    error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct JobRec {
    id: String,
    project_id: String,
    #[serde(default)]
    preset: String,
    status: String,
    #[serde(default)]
    progress: f64,
    #[serde(default)]
    payload_json: String,
    #[serde(default)]
    result_json: Option<String>,
    created_at: String,
    updated_at: String,
    #[serde(default)]
    steps: Vec<JobStepRec>,
}

pub struct JobStore {
    root: PathBuf,
}

impl JobStore {
    pub fn open(root: impl AsRef<Path>) -> Result<Self, StoreError> {
        let root = root.as_ref().to_path_buf();
        std::fs::create_dir_all(root.join("jobs"))?;
        Ok(Self { root })
    }

    fn jobs_dir(&self) -> PathBuf {
        self.root.join("jobs")
    }

    fn lock_path(&self) -> PathBuf {
        self.root.join("jobs.lock")
    }

    fn with_lock<T>(&self, f: impl FnOnce() -> Result<T, StoreError>) -> Result<T, StoreError> {
        let _lock = FileLock::exclusive(&self.lock_path())?;
        f()
    }

    fn job_path(&self, id: &str) -> PathBuf {
        self.jobs_dir().join(format!("{id}.json"))
    }

    fn read_job(&self, id: &str) -> Result<Option<JobRec>, StoreError> {
        let path = self.job_path(id);
        if !path.is_file() {
            return Ok(None);
        }
        let raw = std::fs::read_to_string(&path)?;
        Ok(Some(serde_json::from_str(&raw)?))
    }

    fn write_job(&self, job: &JobRec) -> Result<(), StoreError> {
        let body = serde_json::to_vec_pretty(job)?;
        crate::paths::write_atomic(&self.job_path(&job.id), &body)?;
        Ok(())
    }

    fn list_all(&self) -> Result<Vec<JobRec>, StoreError> {
        let mut out = Vec::new();
        let dir = self.jobs_dir();
        if !dir.is_dir() {
            return Ok(out);
        }
        for ent in std::fs::read_dir(&dir)? {
            let ent = ent?;
            let path = ent.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            if let Ok(raw) = std::fs::read_to_string(&path) {
                if let Ok(j) = serde_json::from_str::<JobRec>(&raw) {
                    out.push(j);
                }
            }
        }
        Ok(out)
    }

    pub fn insert_job(
        &self,
        id: &str,
        project_id: &str,
        preset: &str,
        payload_json: &str,
    ) -> Result<(), StoreError> {
        self.with_lock(|| {
            let now = chrono::Utc::now().to_rfc3339();
            self.write_job(&JobRec {
                id: id.to_string(),
                project_id: project_id.to_string(),
                preset: preset.to_string(),
                status: "queued".into(),
                progress: 0.0,
                payload_json: payload_json.to_string(),
                result_json: None,
                created_at: now.clone(),
                updated_at: now,
                steps: Vec::new(),
            })
        })
    }

    pub fn insert_job_steps(&self, job_id: &str, keys: &[&str]) -> Result<(), StoreError> {
        self.with_lock(|| {
            let mut job = self
                .read_job(job_id)?
                .ok_or_else(|| StoreError::Msg("job not found".into()))?;
            job.steps = keys
                .iter()
                .map(|k| JobStepRec {
                    key: (*k).to_string(),
                    status: "queued".into(),
                    progress: 0.0,
                    error: None,
                })
                .collect();
            self.write_job(&job)
        })
    }

    pub fn update_job_step(
        &self,
        job_id: &str,
        key: &str,
        status: &str,
        error: Option<&str>,
    ) -> Result<(), StoreError> {
        self.with_lock(|| {
            let mut job = self
                .read_job(job_id)?
                .ok_or_else(|| StoreError::Msg("job not found".into()))?;
            if let Some(step) = job.steps.iter_mut().find(|s| s.key == key) {
                step.status = status.to_string();
                step.error = error.map(|s| s.to_string());
            }
            self.write_job(&job)
        })
    }

    pub fn fail_running_steps(&self, job_id: &str, error: &str) -> Result<(), StoreError> {
        self.with_lock(|| {
            let mut job = match self.read_job(job_id)? {
                Some(j) => j,
                None => return Ok(()),
            };
            for step in &mut job.steps {
                if step.status == "running" {
                    step.status = "failed".into();
                    step.error = Some(error.to_string());
                }
            }
            self.write_job(&job)
        })
    }

    fn steps_json_inner(job: &JobRec) -> String {
        let arr: Vec<Value> = job
            .steps
            .iter()
            .map(|s| {
                json!({
                    "key": s.key,
                    "status": s.status,
                    "error": s.error,
                })
            })
            .collect();
        serde_json::to_string(&arr).unwrap_or_else(|_| "[]".into())
    }

    pub fn job_steps_json(&self, job_id: &str) -> Result<String, StoreError> {
        self.with_lock(|| {
            let job = self.read_job(job_id)?;
            Ok(job
                .as_ref()
                .map(Self::steps_json_inner)
                .unwrap_or_else(|| "[]".into()))
        })
    }

    pub fn get_job(&self, id: &str) -> Result<Option<JobRow>, StoreError> {
        self.with_lock(|| {
            Ok(self.read_job(id)?.map(|j| {
                (
                    j.id,
                    j.project_id,
                    j.preset,
                    j.status,
                    j.progress,
                    j.payload_json,
                    j.result_json,
                )
            }))
        })
    }

    pub fn retry_job(&self, id: &str) -> Result<bool, StoreError> {
        self.with_lock(|| {
            let mut job = match self.read_job(id)? {
                Some(j) => j,
                None => return Ok(false),
            };
            if job.status != "failed" && job.status != "cancelled" {
                return Ok(false);
            }
            job.status = "queued".into();
            job.progress = 0.0;
            job.result_json = None;
            job.updated_at = chrono::Utc::now().to_rfc3339();
            let mut reset = false;
            for step in &mut job.steps {
                if !reset
                    && (step.status == "failed"
                        || step.status == "cancelled"
                        || step.status == "running")
                {
                    reset = true;
                }
                if reset {
                    step.status = "queued".into();
                    step.progress = 0.0;
                    step.error = None;
                }
            }
            if !reset {
                for step in &mut job.steps {
                    step.status = "queued".into();
                    step.progress = 0.0;
                    step.error = None;
                }
            }
            self.write_job(&job)?;
            Ok(true)
        })
    }

    pub fn reclaim_orphaned_jobs(&self) -> Result<u64, StoreError> {
        self.with_lock(|| {
            let now = chrono::Utc::now().to_rfc3339();
            let result = json!({"error": "La tarea se interrumpió"}).to_string();
            let mut n = 0u64;
            for mut job in self.list_all()? {
                if job.status != "running" {
                    continue;
                }
                job.status = "failed".into();
                job.result_json = Some(result.clone());
                job.updated_at = now.clone();
                for step in &mut job.steps {
                    if step.status == "running" {
                        step.status = "failed".into();
                        step.error = Some("La tarea se interrumpió".into());
                    }
                }
                self.write_job(&job)?;
                n += 1;
            }
            Ok(n)
        })
    }

    pub fn claim_next_job(&self) -> Result<Option<(String, String, String, String)>, StoreError> {
        self.with_lock(|| {
            let mut jobs = self.list_all()?;
            jobs.retain(|j| j.status == "queued");
            jobs.sort_by(|a, b| a.created_at.cmp(&b.created_at));
            let Some(mut job) = jobs.into_iter().next() else {
                return Ok(None);
            };
            job.status = "running".into();
            job.updated_at = chrono::Utc::now().to_rfc3339();
            let out = (
                job.id.clone(),
                job.project_id.clone(),
                job.preset.clone(),
                job.payload_json.clone(),
            );
            self.write_job(&job)?;
            Ok(Some(out))
        })
    }

    pub fn update_job(
        &self,
        id: &str,
        status: &str,
        progress: f64,
        result_json: Option<&str>,
    ) -> Result<(), StoreError> {
        self.with_lock(|| {
            let mut job = self
                .read_job(id)?
                .ok_or_else(|| StoreError::Msg("job not found".into()))?;
            job.status = status.to_string();
            job.progress = progress;
            if result_json.is_some() {
                job.result_json = result_json.map(|s| s.to_string());
            }
            job.updated_at = chrono::Utc::now().to_rfc3339();
            self.write_job(&job)
        })
    }

    pub fn cancel_job(&self, id: &str) -> Result<(), StoreError> {
        self.with_lock(|| {
            let mut job = match self.read_job(id)? {
                Some(j) => j,
                None => return Ok(()),
            };
            if matches!(
                job.status.as_str(),
                "queued" | "running" | "awaiting_review"
            ) {
                job.status = "cancelled".into();
                job.updated_at = chrono::Utc::now().to_rfc3339();
                for step in &mut job.steps {
                    if step.status == "queued" || step.status == "running" {
                        step.status = "cancelled".into();
                    }
                }
                self.write_job(&job)?;
            }
            Ok(())
        })
    }

    pub fn count_active_jobs(&self) -> Result<u64, StoreError> {
        self.with_lock(|| {
            Ok(self
                .list_all()?
                .iter()
                .filter(|j| j.status == "queued" || j.status == "running")
                .count() as u64)
        })
    }

    pub fn job_status(&self, id: &str) -> Result<Option<(String, f64)>, StoreError> {
        self.with_lock(|| Ok(self.read_job(id)?.map(|j| (j.status, j.progress))))
    }

    pub fn list_jobs_json(&self, project_id: &str) -> Result<String, StoreError> {
        self.with_lock(|| {
            let mut jobs = self.list_all()?;
            jobs.retain(|j| j.project_id == project_id);
            jobs.sort_by(|a, b| b.created_at.cmp(&a.created_at));
            jobs.truncate(50);
            let mut items = Vec::new();
            for job in jobs {
                let step_list: Vec<Value> = job
                    .steps
                    .iter()
                    .map(|s| {
                        json!({
                            "key": s.key,
                            "status": s.status,
                            "error": s.error,
                        })
                    })
                    .collect();
                let step = step_list
                    .iter()
                    .find(|s| s.get("status") == Some(&json!("running")))
                    .or_else(|| {
                        step_list
                            .iter()
                            .rev()
                            .find(|s| s.get("status") == Some(&json!("done")))
                    })
                    .and_then(|s| s.get("key").and_then(|k| k.as_str()))
                    .unwrap_or("")
                    .to_string();
                let error = job.result_json.as_ref().and_then(|j| {
                    serde_json::from_str::<Value>(j).ok().and_then(|v| {
                        v.get("error")
                            .and_then(|e| e.as_str())
                            .map(|s| s.to_string())
                    })
                });
                items.push(json!({
                    "id": job.id,
                    "preset": job.preset,
                    "status": job.status,
                    "progress": job.progress,
                    "result_json": job.result_json,
                    "step": step,
                    "steps": step_list,
                    "error": error,
                }));
            }
            Ok(serde_json::to_string(&items).unwrap_or_else(|_| "[]".into()))
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;
    use std::sync::{Arc, Barrier};

    fn tmp(name: &str) -> PathBuf {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!("{name}-{stamp}"))
    }

    #[test]
    fn claim_next_job_two_connections_one_winner() {
        let dir = tmp("vs-claim");
        let setup = JobStore::open(&dir).unwrap();
        setup.insert_job("j1", "p1", "silence-only", "{}").unwrap();
        drop(setup);
        let barrier = Arc::new(Barrier::new(2));
        let dir_a = dir.clone();
        let dir_b = dir.clone();
        let b1 = barrier.clone();
        let b2 = barrier;
        let h1 = std::thread::spawn(move || {
            let db = JobStore::open(&dir_a).unwrap();
            b1.wait();
            db.claim_next_job().unwrap()
        });
        let h2 = std::thread::spawn(move || {
            let db = JobStore::open(&dir_b).unwrap();
            b2.wait();
            db.claim_next_job().unwrap()
        });
        let a = h1.join().unwrap();
        let b = h2.join().unwrap();
        let somes = [a.is_some(), b.is_some()]
            .into_iter()
            .filter(|x| *x)
            .count();
        assert_eq!(somes, 1);
        let id = a.or(b).unwrap().0;
        assert_eq!(id, "j1");
        let check = JobStore::open(&dir).unwrap();
        let (_, _, _, status, _, _, _) = check.get_job("j1").unwrap().unwrap();
        assert_eq!(status, "running");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn list_jobs_json_two_jobs_includes_steps() {
        let dir = tmp("vs-jobs");
        let db = JobStore::open(&dir).unwrap();
        db.insert_job("j1", "p1", "silence-only", "{}").unwrap();
        db.insert_job("j2", "p1", "highlights", "{}").unwrap();
        db.insert_job_steps("j1", &["probe", "export"]).unwrap();
        db.insert_job_steps("j2", &["probe"]).unwrap();
        db.update_job_step("j2", "probe", "running", None).unwrap();
        db.update_job_step("j1", "probe", "done", None).unwrap();
        let parsed: Value = serde_json::from_str(&db.list_jobs_json("p1").unwrap()).unwrap();
        let arr = parsed.as_array().unwrap();
        assert_eq!(arr.len(), 2);
        let by_id: HashMap<&str, &Value> = arr
            .iter()
            .filter_map(|j| j.get("id").and_then(|id| id.as_str()).map(|id| (id, j)))
            .collect();
        assert_eq!(by_id["j1"]["steps"].as_array().unwrap().len(), 2);
        assert_eq!(by_id["j1"]["step"], "probe");
        assert_eq!(by_id["j2"]["step"], "probe");
        assert_eq!(db.list_jobs_json("p-missing").unwrap(), "[]");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn reclaim_orphaned_running_then_retry() {
        let dir = tmp("vs-reclaim");
        let db = JobStore::open(&dir).unwrap();
        db.insert_job("j1", "p1", "silence-only", "{}").unwrap();
        db.insert_job_steps("j1", &["probe", "export"]).unwrap();
        db.update_job("j1", "running", 0.2, None).unwrap();
        db.update_job_step("j1", "probe", "done", None).unwrap();
        db.update_job_step("j1", "export", "running", None).unwrap();
        assert_eq!(db.reclaim_orphaned_jobs().unwrap(), 1);
        let (_, _, _, status, _, _, result) = db.get_job("j1").unwrap().unwrap();
        assert_eq!(status, "failed");
        assert!(result.as_deref().unwrap_or("").contains("interrumpió"));
        let steps: Value = serde_json::from_str(&db.job_steps_json("j1").unwrap()).unwrap();
        assert_eq!(steps[0]["status"], "done");
        assert_eq!(steps[1]["status"], "failed");
        assert!(db.retry_job("j1").unwrap());
        let (_, _, _, status, progress, _, _) = db.get_job("j1").unwrap().unwrap();
        assert_eq!(status, "queued");
        assert_eq!(progress, 0.0);
        let steps: Value = serde_json::from_str(&db.job_steps_json("j1").unwrap()).unwrap();
        assert_eq!(steps[0]["status"], "done");
        assert_eq!(steps[1]["status"], "queued");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn cancel_job_marks_running_steps_cancelled() {
        let dir = tmp("vs-cancel");
        let db = JobStore::open(&dir).unwrap();
        db.insert_job("j1", "p1", "silence-only", "{}").unwrap();
        db.insert_job_steps("j1", &["probe", "export"]).unwrap();
        db.update_job("j1", "running", 0.1, None).unwrap();
        db.update_job_step("j1", "probe", "running", None).unwrap();
        db.cancel_job("j1").unwrap();
        let (_, _, _, status, _, _, _) = db.get_job("j1").unwrap().unwrap();
        assert_eq!(status, "cancelled");
        let steps: Value = serde_json::from_str(&db.job_steps_json("j1").unwrap()).unwrap();
        assert_eq!(steps[0]["status"], "cancelled");
        assert_eq!(steps[1]["status"], "cancelled");
        let _ = std::fs::remove_dir_all(dir);
    }
}
