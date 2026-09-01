//! C ABI for the Qt shell.
//!
//! Estas funciones reciben punteros crudos de C++ y los desreferencian: el
//! contrato (no nulo, UTF-8, con vida durante la llamada) lo cumple
//! `EngineBridge`, no el compilador. Un panic se atrapa en `ffi_catch` /
//! `with_engine` y se reporta en `last_error` en vez de abortar Qt.
//! Marcarlas `unsafe extern "C"` cambiaría todas las firmas del ABI; hasta
//! entonces la suppression de clippy queda documentada aquí.
#![allow(clippy::not_unsafe_ptr_arg_deref)]

use crate::engine::Engine;
use crate::jobs::{enqueue_proxy, proxy_pending_count, proxy_pending_ids};
use crate::EngineError;
use std::ffi::{CStr, CString};
use std::os::raw::{c_char, c_int};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use studio_domain::PresetId;
use studio_store::{JobStore, ProjectFile};

struct GlobalState {
    jobs: Arc<Mutex<JobStore>>,
    session: Arc<Mutex<ProjectFile>>,
    data_root: PathBuf,
    _worker_lock: Option<crate::lock::WorkerLock>,
}

static STATE: Mutex<Option<GlobalState>> = Mutex::new(None);
static CURRENT_PROJECT: Mutex<Option<String>> = Mutex::new(None);
static LAST_ERROR: Mutex<Option<String>> = Mutex::new(None);
fn set_last_error(msg: impl Into<String>) {
    let mut s = msg.into();
    if s.trim().is_empty() {
        s = "unknown engine error".into();
    }
    if let Ok(mut g) = LAST_ERROR.lock() {
        *g = Some(s);
    }
}

fn engine_from_global() -> Option<Engine> {
    let g = STATE.lock().ok()?;
    let st = g.as_ref()?;
    Some(Engine::from_parts(
        st.jobs.clone(),
        st.session.clone(),
        st.data_root.clone(),
    ))
}

fn current_project_id() -> Option<String> {
    CURRENT_PROJECT.lock().ok()?.clone()
}

fn set_current_project(id: Option<String>) {
    if let Ok(mut g) = CURRENT_PROJECT.lock() {
        *g = id;
    }
}

fn with_engine<T>(f: impl FnOnce(&Engine) -> Result<T, EngineError>) -> Option<T> {
    ffi_catch(|| {
        let engine = match engine_from_global() {
            Some(e) => e,
            None => {
                set_last_error("engine not initialized");
                return None;
            }
        };
        match f(&engine) {
            Ok(v) => Some(v),
            Err(e) => {
                set_last_error(e.to_string());
                None
            }
        }
    })
}

fn ffi_catch<T: Default>(f: impl FnOnce() -> T) -> T {
    match std::panic::catch_unwind(std::panic::AssertUnwindSafe(f)) {
        Ok(v) => v,
        Err(_) => {
            set_last_error("engine panic");
            T::default()
        }
    }
}

fn ffi_catch_i32(f: impl FnOnce() -> i32) -> i32 {
    match std::panic::catch_unwind(std::panic::AssertUnwindSafe(f)) {
        Ok(v) => v,
        Err(_) => {
            set_last_error("engine panic");
            1
        }
    }
}

fn to_cstring(s: impl AsRef<str>) -> *mut c_char {
    CString::new(s.as_ref())
        .map(|c| c.into_raw())
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_version() -> *const c_char {
    static V: &str = "0.2.0\0";
    V.as_ptr() as *const c_char
}

#[no_mangle]
pub extern "C" fn studio_engine_last_error() -> *mut c_char {
    let g = LAST_ERROR.lock().ok();
    let Some(g) = g else {
        return std::ptr::null_mut();
    };
    match g.as_ref() {
        Some(s) => to_cstring(s),
        None => std::ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "C" fn studio_engine_string_free(p: *mut c_char) {
    if !p.is_null() {
        unsafe {
            drop(CString::from_raw(p));
        }
    }
}

#[no_mangle]
pub extern "C" fn studio_engine_init() -> i32 {
    ffi_catch_i32(|| match Engine::open_default() {
        Ok(eng) => {
            let jobs = eng.jobs_arc();
            let session = eng.session_arc();
            let data_root = eng.data_root().to_path_buf();
            let current_project = eng
                .latest_project()
                .ok()
                .flatten()
                .map(|(id, _)| id)
                .or_else(|| eng.with_session(|pf| Ok(pf.meta.id.clone())).ok());
            set_current_project(current_project);
            if let Ok(mut g) = STATE.lock() {
                let worker_lock = eng.try_become_worker_leader();
                *g = Some(GlobalState {
                    jobs: jobs.clone(),
                    session: session.clone(),
                    data_root: data_root.clone(),
                    _worker_lock: worker_lock,
                });
                0
            } else {
                set_last_error("engine lock poisoned");
                1
            }
        }
        Err(e) => {
            set_last_error(e.to_string());
            1
        }
    })
}

#[no_mangle]
pub extern "C" fn studio_engine_hw_encoder() -> *mut c_char {
    with_engine(|eng| Ok(eng.detect_hw_encoder()))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_data_root() -> *mut c_char {
    with_engine(|eng| Ok(eng.data_root().to_string_lossy().into_owned()))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_create_project(name: *const c_char) -> *mut c_char {
    let name = unsafe {
        if name.is_null() {
            ""
        } else {
            CStr::from_ptr(name).to_str().unwrap_or("")
        }
    };
    with_engine(|eng| {
        let p = eng.create_project(name)?;
        set_current_project(Some(p.id.clone()));
        Ok(p.id)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_current_project() -> *mut c_char {
    with_engine(|_| Ok(current_project_id().unwrap_or_default()))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_current_project_name() -> *mut c_char {
    with_engine(|eng| {
        let pid = current_project_id().unwrap_or_default();
        if pid.is_empty() {
            return Ok(String::new());
        }
        eng.project_name(&pid)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

/// Import one file. Returns JSON `{id,mode,proxy_queued}` or null.
#[no_mangle]
pub extern "C" fn studio_engine_import_file(path: *const c_char, prefer_copy: i32) -> *mut c_char {
    let path = unsafe {
        if path.is_null() {
            set_last_error("null path");
            return std::ptr::null_mut();
        }
        CStr::from_ptr(path).to_str().unwrap_or("")
    };
    let result = with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        let (asset, mode) = eng.import_master(&pid, Path::new(path), prefer_copy != 0)?;
        let asset_id = asset.id.clone();
        Ok((asset_id, mode.as_str().to_string()))
    });
    let Some((asset_id, mode)) = result else {
        return std::ptr::null_mut();
    };

    enqueue_proxy(asset_id.clone());
    to_cstring(
        serde_json::json!({
            "id": asset_id,
            "mode": mode,
            "proxy_queued": true,
        })
        .to_string(),
    )
}

#[no_mangle]
pub extern "C" fn studio_engine_list_assets_json() -> *mut c_char {
    with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        eng.list_assets_json(&pid)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

/// Path used for scrub (proxy if ready, else master).
#[no_mangle]
pub extern "C" fn studio_engine_scrub_path(asset_id: *const c_char) -> *mut c_char {
    let id = unsafe {
        if asset_id.is_null() {
            return std::ptr::null_mut();
        }
        CStr::from_ptr(asset_id).to_str().unwrap_or("")
    };
    with_engine(|eng| Ok(eng.scrub_path(id)?.to_string_lossy().into_owned()))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_generate_asset_thumb(asset_id: *const c_char) -> *mut c_char {
    let id = unsafe {
        if asset_id.is_null() {
            return std::ptr::null_mut();
        }
        CStr::from_ptr(asset_id).to_str().unwrap_or("")
    };
    with_engine(|eng| {
        Ok(eng
            .generate_asset_thumb_for_id(id)?
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default())
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_extract_frame(
    asset_id: *const c_char,
    at_sec: f64,
    out_path: *const c_char,
) -> *mut c_char {
    let id = unsafe {
        if asset_id.is_null() {
            return std::ptr::null_mut();
        }
        CStr::from_ptr(asset_id).to_str().unwrap_or("")
    };
    let out = unsafe {
        if out_path.is_null() {
            None
        } else {
            Some(CStr::from_ptr(out_path).to_str().unwrap_or(""))
        }
    };
    with_engine(|eng| {
        let path = match out {
            Some(p) if !p.is_empty() => {
                eng.extract_frame_at(id, at_sec, Some(std::path::Path::new(p)))?
            }
            _ => eng.extract_frame_at(id, at_sec, None)?,
        };
        Ok(path.to_string_lossy().into_owned())
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_asset_duration(asset_id: *const c_char) -> f64 {
    let id = unsafe {
        if asset_id.is_null() {
            return 0.0;
        }
        CStr::from_ptr(asset_id).to_str().unwrap_or("")
    };
    with_engine(|eng| eng.asset_duration_sec(id)).unwrap_or(0.0)
}

#[no_mangle]
pub extern "C" fn studio_engine_delete_asset(asset_id: *const c_char) -> i32 {
    let id = unsafe {
        if asset_id.is_null() {
            return 1;
        }
        CStr::from_ptr(asset_id).to_str().unwrap_or("")
    };
    with_engine(|eng| {
        eng.delete_asset(id)?;
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_delete_asset_local(
    asset_id: *const c_char,
    source_hint: *const c_char,
) -> i32 {
    let id = unsafe {
        if asset_id.is_null() {
            return 1;
        }
        CStr::from_ptr(asset_id).to_str().unwrap_or("")
    };
    let hint = unsafe {
        if source_hint.is_null() {
            None
        } else {
            Some(CStr::from_ptr(source_hint).to_str().unwrap_or(""))
        }
    };
    with_engine(|eng| {
        eng.delete_asset_local_hint(id, hint.filter(|s| !s.is_empty()))?;
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_proxy_pending_count() -> i32 {
    ffi_catch_i32(proxy_pending_count)
}

#[no_mangle]
pub extern "C" fn studio_engine_proxy_pending_json() -> *mut c_char {
    let ids = proxy_pending_ids();
    let names: Vec<String> = with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        let json = eng.list_assets_json(&pid)?;
        let v: serde_json::Value = serde_json::from_str(&json).unwrap_or(serde_json::json!([]));
        let mut out = Vec::new();
        for id in &ids {
            let label = v
                .as_array()
                .and_then(|arr| {
                    arr.iter()
                        .find(|a| a.get("id").and_then(|x| x.as_str()) == Some(id.as_str()))
                })
                .and_then(|a| a.get("original_name").and_then(|n| n.as_str()))
                .unwrap_or(id.as_str());
            out.push(format!("{label} ({id})"));
        }
        Ok(out)
    })
    .unwrap_or_else(|| ids.clone());
    to_cstring(serde_json::json!({"count": ids.len(), "items": names}).to_string())
}

/// Estimate free space on data volume (bytes). Negative on error.
#[no_mangle]
pub extern "C" fn studio_engine_free_space_bytes() -> i64 {
    with_engine(|eng| {
        let root = eng.data_root();
        let out = Command::new("df")
            .args(["-B1", "--output=avail", root.to_str().unwrap_or(".")])
            .output()
            .map_err(|e| EngineError::Msg(e.to_string()))?;
        let text = String::from_utf8_lossy(&out.stdout);
        let avail = text
            .lines()
            .nth(1)
            .and_then(|l| l.trim().parse::<i64>().ok())
            .unwrap_or(-1);
        Ok(avail)
    })
    .unwrap_or(-1)
}

#[no_mangle]
pub extern "C" fn studio_engine_enqueue_job(
    asset_id: *const c_char,
    preset: *const c_char,
    language: *const c_char,
    skip_bed: c_int,
) -> *mut c_char {
    let asset_id = unsafe {
        if asset_id.is_null() {
            return std::ptr::null_mut();
        }
        CStr::from_ptr(asset_id).to_str().unwrap_or("")
    };
    let preset = unsafe {
        if preset.is_null() {
            "silence-only"
        } else {
            CStr::from_ptr(preset).to_str().unwrap_or("silence-only")
        }
    };
    let language = unsafe {
        if language.is_null() {
            "auto"
        } else {
            CStr::from_ptr(language).to_str().unwrap_or("auto")
        }
    };
    let Some(preset_id) = PresetId::parse(preset) else {
        set_last_error(format!("unknown preset: {preset}"));
        return std::ptr::null_mut();
    };
    with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        eng.enqueue_job(&pid, asset_id, preset_id, language, skip_bed != 0)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_cancel_job(job_id: *const c_char) -> i32 {
    let id = unsafe {
        if job_id.is_null() {
            return 1;
        }
        CStr::from_ptr(job_id).to_str().unwrap_or("")
    };
    with_engine(|eng| {
        eng.cancel_job(id)?;
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_list_jobs_json() -> *mut c_char {
    with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        eng.list_jobs_json(&pid)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_job_status(job_id: *const c_char) -> *mut c_char {
    let id = unsafe {
        if job_id.is_null() {
            return std::ptr::null_mut();
        }
        CStr::from_ptr(job_id).to_str().unwrap_or("")
    };
    with_engine(|eng| Ok(eng.job_detail_json(id)?.to_string()))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

fn cstr_owned(p: *const c_char, fallback: &str) -> String {
    if p.is_null() {
        return fallback.to_string();
    }
    unsafe { CStr::from_ptr(p).to_str().unwrap_or(fallback).to_string() }
}

#[no_mangle]
pub extern "C" fn studio_engine_retry_job(job_id: *const c_char) -> i32 {
    let id = cstr_owned(job_id, "");
    if id.is_empty() {
        return 1;
    }
    with_engine(|eng| {
        eng.retry_job(&id)?;
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_resume_job(
    job_id: *const c_char,
    clips_json: *const c_char,
) -> *mut c_char {
    let id = cstr_owned(job_id, "");
    let clips = cstr_owned(clips_json, "[]");
    with_engine(|eng| eng.resume_review(&id, &clips))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_save_project(timeline_json: *const c_char) -> i32 {
    let json = cstr_owned(timeline_json, "{}");
    with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        eng.save_project(&pid, &json)?;
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_load_project() -> *mut c_char {
    with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        eng.load_project(&pid)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_export_timeline(
    timeline_json: *const c_char,
    height: i32,
    captions_srt: *const c_char,
) -> *mut c_char {
    let json = cstr_owned(timeline_json, "{}");
    let srt = cstr_owned(captions_srt, "");
    with_engine(|eng| {
        Ok(eng
            .export_timeline(&json, height, &srt)?
            .to_string_lossy()
            .into_owned())
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_export_progress() -> f64 {
    crate::proc::export_progress()
}

#[no_mangle]
pub extern "C" fn studio_engine_export_still(
    timeline_json: *const c_char,
    at_sec: f64,
) -> *mut c_char {
    let json = cstr_owned(timeline_json, "{}");
    with_engine(|eng| {
        Ok(eng
            .export_playhead_still(&json, at_sec)?
            .to_string_lossy()
            .into_owned())
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_cancel_export() -> i32 {
    ffi_catch_i32(|| {
        crate::proc::request_cancel();
        0
    })
}

#[no_mangle]
pub extern "C" fn studio_engine_doctor_json() -> *mut c_char {
    with_engine(|eng| Ok(eng.doctor_json()))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_latest_captions() -> *mut c_char {
    with_engine(|eng| {
        let pid = current_project_id().ok_or_else(|| EngineError::Msg("no project".into()))?;
        eng.latest_captions(&pid)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_job_captions(
    job_id: *const c_char,
    preset: *const c_char,
) -> *mut c_char {
    let id = cstr_owned(job_id, "");
    let preset = cstr_owned(preset, "");
    with_engine(|eng| eng.job_captions_srt(&id, &preset))
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_update_job_review(
    job_id: *const c_char,
    clips_json: *const c_char,
) -> i32 {
    let id = cstr_owned(job_id, "");
    let clips = cstr_owned(clips_json, "[]");
    with_engine(|eng| {
        eng.update_job_review(&id, &clips)?;
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_open_project(project_id: *const c_char) -> i32 {
    ffi_catch_i32(|| {
        let id = cstr_owned(project_id, "");
        match with_engine(|eng| {
            let meta = eng.open_project_id_or_path(&id)?;
            Ok(meta.id)
        }) {
            Some(pid) => {
                set_current_project(Some(pid));
                0
            }
            None => 1,
        }
    })
}

#[no_mangle]
pub extern "C" fn studio_engine_list_projects_json() -> *mut c_char {
    with_engine(|eng| eng.list_projects_json())
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_create_project_at(
    path: *const c_char,
    name: *const c_char,
) -> *mut c_char {
    let path = cstr_owned(path, "");
    let name = cstr_owned(name, "");
    with_engine(|eng| {
        let p = eng.create_project_at(Path::new(&path), &name)?;
        set_current_project(Some(p.id.clone()));
        Ok(p.id)
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_open_project_path(path: *const c_char) -> i32 {
    let path = cstr_owned(path, "");
    with_engine(|eng| {
        let meta = eng.open_project_path(Path::new(&path))?;
        set_current_project(Some(meta.id));
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_save_project_as(
    path: *const c_char,
    timeline_json: *const c_char,
) -> i32 {
    let path = cstr_owned(path, "");
    let json = cstr_owned(timeline_json, "{}");
    with_engine(|eng| {
        eng.save_project_as(Path::new(&path), &json)?;
        if let Ok(Some(id)) = eng.with_session(|pf| Ok(Some(pf.meta.id.clone()))) {
            set_current_project(Some(id));
        }
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_current_project_path() -> *mut c_char {
    with_engine(|eng| {
        Ok(eng
            .current_path()?
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default())
    })
    .map(to_cstring)
    .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_list_recents_json() -> *mut c_char {
    with_engine(|eng| eng.list_recents_json())
        .map(to_cstring)
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "C" fn studio_engine_add_recent(path: *const c_char) -> i32 {
    let path = cstr_owned(path, "");
    with_engine(|eng| {
        eng.add_recent(Path::new(&path))?;
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[no_mangle]
pub extern "C" fn studio_engine_migrate_sqlite_if_needed() -> i32 {
    with_engine(|eng| Ok(eng.migrate_sqlite_if_needed()? as i32)).unwrap_or(-1)
}

#[no_mangle]
pub extern "C" fn studio_engine_relink_asset(
    asset_id: *const c_char,
    new_path: *const c_char,
) -> i32 {
    let id = cstr_owned(asset_id, "");
    let path = cstr_owned(new_path, "");
    with_engine(|eng| {
        eng.relink_asset(&id, Path::new(&path))?;
        Ok(())
    })
    .map(|_| 0)
    .unwrap_or(1)
}

#[cfg(test)]
mod error_tests {
    use super::*;
    use std::sync::Mutex;

    static ERROR_TEST_LOCK: Mutex<()> = Mutex::new(());

    #[test]
    fn set_last_error_rejects_empty() {
        let _guard = ERROR_TEST_LOCK.lock().unwrap();
        set_last_error("   ");
        let g = LAST_ERROR.lock().unwrap();
        assert_eq!(g.as_deref(), Some("unknown engine error"));
    }

    #[test]
    fn with_engine_sets_error_when_uninitialized() {
        let _guard = ERROR_TEST_LOCK.lock().unwrap();
        // Ensure global state cleared for this process slice.
        if let Ok(mut g) = STATE.lock() {
            *g = None;
        }
        let out: Option<i32> = with_engine(|_| Ok(1));
        assert!(out.is_none());
        let g = LAST_ERROR.lock().unwrap();
        assert_eq!(g.as_deref(), Some("engine not initialized"));
    }

    #[test]
    fn ffi_catch_swallows_panic_and_sets_error() {
        let _guard = ERROR_TEST_LOCK.lock().unwrap();
        let v: Option<i32> = ffi_catch(|| panic!("boom"));
        assert!(v.is_none());
        let g = LAST_ERROR.lock().unwrap();
        assert_eq!(g.as_deref(), Some("engine panic"));
    }
}
