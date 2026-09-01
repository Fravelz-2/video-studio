//! REST `/v1` for n8n.

use axum::extract::{DefaultBodyLimit, FromRequest, Multipart, Path, Request, State};
use axum::http::{header, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use studio_domain::PresetId;
use studio_engine::Engine;
use tokio::io::AsyncWriteExt;
use uuid::Uuid;

#[derive(Clone, Debug, serde::Serialize)]
pub struct ExportEntry {
    pub status: String,
    pub path: Option<String>,
    pub error: Option<String>,
}

#[derive(Clone)]
pub struct AppState {
    pub engine: Engine,
    pub token: String,
    pub exports: Arc<Mutex<HashMap<String, ExportEntry>>>,
    pub export_busy: Arc<AtomicBool>,
    /// Unix seconds of last HTTP activity (idle exit).
    pub last_activity_unix: Arc<AtomicU64>,
}

impl AppState {
    pub fn new(engine: Engine, token: impl Into<String>) -> Self {
        Self {
            engine,
            token: token.into(),
            exports: Arc::new(Mutex::new(HashMap::new())),
            export_busy: Arc::new(AtomicBool::new(false)),
            last_activity_unix: Arc::new(AtomicU64::new(now_unix())),
        }
    }

    pub fn touch_activity(&self) {
        self.last_activity_unix.store(now_unix(), Ordering::Relaxed);
    }

    pub fn has_busy_work(&self) -> bool {
        if self.export_busy.load(Ordering::Relaxed) {
            return true;
        }
        self.engine.has_active_jobs().unwrap_or(false)
    }
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn router(state: AppState) -> Router {
    let authed = Router::new()
        .route("/v1/health", get(health))
        .route("/v1/doctor", get(doctor))
        .route("/v1/projects", get(list_projects).post(create_project))
        .route(
            "/v1/projects/{id}/assets",
            get(list_assets).post(import_asset),
        )
        .route("/v1/projects/{id}/jobs", get(list_jobs).post(enqueue_job))
        .route(
            "/v1/projects/{id}/timeline",
            get(get_timeline).put(put_timeline),
        )
        .route("/v1/projects/{id}/export", post(start_export))
        .route("/v1/jobs/{id}", get(job_detail))
        .route("/v1/jobs/{id}/cancel", post(job_cancel))
        .route("/v1/jobs/{id}/retry", post(job_retry))
        .route("/v1/jobs/{id}/resume", post(job_resume))
        .route("/v1/jobs/{id}/captions", get(job_captions))
        .route("/v1/jobs/{id}/review", post(job_review))
        .route("/v1/projects/{id}/captions", get(project_captions))
        .route("/v1/exports/{id}", get(export_status))
        .route("/v1/exports/{id}/cancel", post(export_cancel))
        .layer(DefaultBodyLimit::max(64 * 1024 * 1024))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            require_bearer,
        ))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            touch_activity,
        ));
    authed.with_state(state)
}

async fn touch_activity(State(st): State<AppState>, req: Request, next: Next) -> Response {
    st.touch_activity();
    next.run(req).await
}

async fn require_bearer(State(st): State<AppState>, req: Request, next: Next) -> Response {
    let header = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if !crate::auth::bearer_matches(header, &st.token) {
        return err(StatusCode::UNAUTHORIZED, "unauthorized");
    }
    next.run(req).await
}

fn err(status: StatusCode, msg: &str) -> Response {
    (status, Json(json!({ "error": msg }))).into_response()
}

fn map_engine(e: studio_engine::EngineError) -> Response {
    let msg = e.to_string();
    if msg.contains("not found") || msg.contains("no está") {
        return err(StatusCode::NOT_FOUND, &msg);
    }
    err(StatusCode::BAD_REQUEST, &msg)
}

#[allow(clippy::result_large_err)]
fn join_engine<T>(
    res: Result<Result<T, studio_engine::EngineError>, tokio::task::JoinError>,
) -> Result<T, Response> {
    match res {
        Ok(Ok(v)) => Ok(v),
        Ok(Err(e)) => Err(map_engine(e)),
        Err(e) => Err(err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string())),
    }
}

async fn json_string(s: String, fallback: Value) -> Response {
    let v: Value = serde_json::from_str(&s).unwrap_or(fallback);
    Json(v).into_response()
}

fn open_project(
    engine: &studio_engine::Engine,
    id: &str,
) -> Result<bool, studio_engine::EngineError> {
    if !engine.has_project(id)? {
        return Ok(false);
    }
    engine.ensure_session_project(id)?;
    Ok(true)
}

async fn health(State(st): State<AppState>) -> impl IntoResponse {
    Json(json!({
        "ok": true,
        "version": env!("CARGO_PKG_VERSION"),
        "encoder": st.engine.detect_hw_encoder(),
        "data_root": st.engine.data_root().to_string_lossy(),
    }))
}

async fn doctor(State(st): State<AppState>) -> Response {
    let engine = st.engine.clone();
    match tokio::task::spawn_blocking(move || engine.doctor_json()).await {
        Ok(raw) => json_string(raw, json!({})).await,
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string()),
    }
}

async fn list_projects(State(st): State<AppState>) -> Response {
    let engine = st.engine.clone();
    match join_engine(tokio::task::spawn_blocking(move || engine.list_projects_json()).await) {
        Ok(s) => json_string(s, json!([])).await,
        Err(r) => r,
    }
}

#[derive(Deserialize)]
struct CreateProjectBody {
    name: Option<String>,
    path: Option<String>,
}

async fn create_project(
    State(st): State<AppState>,
    Json(body): Json<CreateProjectBody>,
) -> Response {
    let name = body.name.unwrap_or_default();
    let path = body.path.filter(|s| !s.trim().is_empty());
    let engine = st.engine.clone();
    match join_engine(
        tokio::task::spawn_blocking(move || {
            let p = if let Some(p) = path {
                engine.create_project_at(std::path::Path::new(&p), &name)?
            } else {
                engine.create_project_file(&name)?
            };
            let file_path = engine
                .current_path()?
                .map(|x| x.to_string_lossy().into_owned())
                .unwrap_or_default();
            Ok((p, file_path))
        })
        .await,
    ) {
        Ok((p, file_path)) => (
            StatusCode::CREATED,
            Json(json!({
                "id": p.id,
                "name": p.name,
                "width": p.width,
                "height": p.height,
                "fps": p.fps,
                "path": file_path
            })),
        )
            .into_response(),
        Err(resp) => resp,
    }
}

#[allow(clippy::result_large_err)]
async fn require_project(st: &AppState, id: String) -> Result<(), Response> {
    let engine = st.engine.clone();
    join_engine(tokio::task::spawn_blocking(move || engine.ensure_session_project(&id)).await)
}

async fn list_assets(State(st): State<AppState>, Path(id): Path<String>) -> Response {
    let engine = st.engine.clone();
    match join_engine(
        tokio::task::spawn_blocking(move || {
            if open_project(&engine, &id)? {
                engine.list_assets_json(&id).map(Some)
            } else {
                Ok(None)
            }
        })
        .await,
    ) {
        Ok(Some(s)) => json_string(s, json!([])).await,
        Ok(None) => err(StatusCode::NOT_FOUND, "project not found"),
        Err(r) => r,
    }
}

#[derive(Deserialize)]
struct ImportBody {
    path: String,
    prefer_copy: Option<bool>,
}

async fn import_asset(
    State(st): State<AppState>,
    Path(id): Path<String>,
    req: Request,
) -> Response {
    if let Err(r) = require_project(&st, id.clone()).await {
        return r;
    }
    let ct = req
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let engine = st.engine.clone();
    if ct.starts_with("multipart/") {
        let mut mp = match Multipart::from_request(req, &st).await {
            Ok(m) => m,
            Err(e) => return err(StatusCode::BAD_REQUEST, &e.to_string()),
        };
        return import_multipart(engine, id, &mut mp).await;
    }
    let Json(body) = match Json::<ImportBody>::from_request(req, &st).await {
        Ok(j) => j,
        Err(e) => return err(StatusCode::BAD_REQUEST, &e.to_string()),
    };
    let prefer = body.prefer_copy.unwrap_or(false);
    let path = body.path.clone();
    match tokio::task::spawn_blocking(move || {
        // Import por path: referencia (prefer_copy=false) o copia junto al proyecto.
        engine.import_master_ex(&id, std::path::Path::new(&path), prefer, false)
    })
    .await
    {
        Ok(Ok((asset, mode))) => {
            studio_engine::enqueue_proxy(asset.id.clone());
            (
                StatusCode::CREATED,
                Json(json!({
                    "id": asset.id,
                    "original_name": asset.original_name,
                    "master_path": asset.master_path,
                    "mode": mode.as_str(),
                    "bytes": asset.bytes,
                })),
            )
                .into_response()
        }
        Ok(Err(e)) => map_engine(e),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string()),
    }
}

async fn import_multipart(engine: Engine, project_id: String, mp: &mut Multipart) -> Response {
    let mut filename = format!("upload-{}", Uuid::new_v4());
    let tmp_dir = engine.data_root().join("tmp");
    if let Err(e) = tokio::fs::create_dir_all(&tmp_dir).await {
        return err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string());
    }
    let mut tmp: Option<std::path::PathBuf> = None;
    while let Ok(Some(mut field)) = mp.next_field().await {
        let name = field.name().unwrap_or("").to_string();
        if name == "file" || name == "upload" || name.is_empty() || tmp.is_none() {
            if let Some(fname) = field.file_name().map(|s| s.to_string()) {
                if !fname.is_empty() {
                    filename = std::path::Path::new(&fname)
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or(&fname)
                        .to_string();
                }
            }
            let path = tmp_dir.join(format!("{}-{}", Uuid::new_v4(), filename));
            if let Some(old) = tmp.take() {
                let _ = tokio::fs::remove_file(&old).await;
            }
            let mut file = match tokio::fs::File::create(&path).await {
                Ok(f) => f,
                Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string()),
            };
            loop {
                match field.chunk().await {
                    Ok(Some(data)) => {
                        if let Err(e) = file.write_all(&data).await {
                            let _ = tokio::fs::remove_file(&path).await;
                            return err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string());
                        }
                    }
                    Ok(None) => break,
                    Err(e) => {
                        let _ = tokio::fs::remove_file(&path).await;
                        return err(StatusCode::BAD_REQUEST, &e.to_string());
                    }
                }
            }
            if let Err(e) = file.flush().await {
                let _ = tokio::fs::remove_file(&path).await;
                return err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string());
            }
            tmp = Some(path);
        }
    }
    let Some(tmp) = tmp else {
        return err(StatusCode::BAD_REQUEST, "falta campo file");
    };
    let tmp_cleanup = tmp.clone();
    let result = tokio::task::spawn_blocking(move || {
        engine.import_master_ex(&project_id, &tmp, true, false)
    })
    .await;
    let _ = tokio::fs::remove_file(&tmp_cleanup).await;
    match result {
        Ok(Ok((asset, mode))) => {
            studio_engine::enqueue_proxy(asset.id.clone());
            (
                StatusCode::CREATED,
                Json(json!({
                    "id": asset.id,
                    "original_name": asset.original_name,
                    "master_path": asset.master_path,
                    "mode": mode.as_str(),
                    "bytes": asset.bytes,
                })),
            )
                .into_response()
        }
        Ok(Err(e)) => map_engine(e),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string()),
    }
}

async fn list_jobs(State(st): State<AppState>, Path(id): Path<String>) -> Response {
    let engine = st.engine.clone();
    match join_engine(
        tokio::task::spawn_blocking(move || {
            if open_project(&engine, &id)? {
                engine.list_jobs_json(&id).map(Some)
            } else {
                Ok(None)
            }
        })
        .await,
    ) {
        Ok(Some(s)) => json_string(s, json!([])).await,
        Ok(None) => err(StatusCode::NOT_FOUND, "project not found"),
        Err(r) => r,
    }
}

#[derive(Deserialize)]
struct EnqueueBody {
    asset_id: String,
    preset: String,
    language: Option<String>,
    skip_bed: Option<bool>,
}

async fn enqueue_job(
    State(st): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<EnqueueBody>,
) -> Response {
    if let Err(r) = require_project(&st, id.clone()).await {
        return r;
    }
    let Some(preset) = PresetId::parse(&body.preset) else {
        return err(StatusCode::BAD_REQUEST, "unknown preset");
    };
    let lang = body.language.unwrap_or_else(|| "auto".into());
    let skip = body.skip_bed.unwrap_or(false);
    let engine = st.engine.clone();
    let asset_id = body.asset_id.clone();
    match tokio::task::spawn_blocking(move || {
        engine.enqueue_job(&id, &asset_id, preset, &lang, skip)
    })
    .await
    {
        Ok(Ok(job_id)) => (
            StatusCode::ACCEPTED,
            Json(json!({ "id": job_id, "preset": body.preset })),
        )
            .into_response(),
        Ok(Err(e)) => map_engine(e),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string()),
    }
}

async fn job_detail(State(st): State<AppState>, Path(id): Path<String>) -> Response {
    let engine = st.engine.clone();
    match join_engine(tokio::task::spawn_blocking(move || engine.job_detail_json(&id)).await) {
        Ok(v) => Json(v).into_response(),
        Err(r) => r,
    }
}

async fn job_cancel(State(st): State<AppState>, Path(id): Path<String>) -> Response {
    match st.engine.cancel_job(&id) {
        Ok(()) => Json(json!({ "ok": true, "id": id })).into_response(),
        Err(e) => map_engine(e),
    }
}

async fn job_retry(State(st): State<AppState>, Path(id): Path<String>) -> Response {
    match st.engine.retry_job(&id) {
        Ok(()) => Json(json!({ "ok": true, "id": id })).into_response(),
        Err(e) => map_engine(e),
    }
}

#[derive(Deserialize)]
struct ResumeBody {
    clips: Value,
}

async fn job_resume(
    State(st): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<ResumeBody>,
) -> Response {
    let clips = body.clips.to_string();
    let engine = st.engine.clone();
    match tokio::task::spawn_blocking(move || engine.resume_review(&id, &clips)).await {
        Ok(Ok(out)) => Json(json!({ "ok": true, "result": out })).into_response(),
        Ok(Err(e)) => map_engine(e),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string()),
    }
}

async fn job_captions(State(st): State<AppState>, Path(id): Path<String>) -> Response {
    let engine = st.engine.clone();
    match tokio::task::spawn_blocking(move || {
        let detail = engine.job_detail_json(&id)?;
        let preset = detail
            .get("preset")
            .and_then(|p| p.as_str())
            .unwrap_or("")
            .to_string();
        engine.job_captions_srt(&id, &preset)
    })
    .await
    {
        Ok(Ok(srt)) => Json(json!({ "srt": srt })).into_response(),
        Ok(Err(e)) => map_engine(e),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string()),
    }
}

#[derive(Deserialize)]
struct ReviewBody {
    clips: Value,
}

async fn job_review(
    State(st): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<ReviewBody>,
) -> Response {
    let clips = body.clips.to_string();
    let engine = st.engine.clone();
    let job_id = id.clone();
    match tokio::task::spawn_blocking(move || engine.update_job_review(&job_id, &clips)).await {
        Ok(Ok(())) => Json(json!({ "ok": true, "id": id })).into_response(),
        Ok(Err(e)) => map_engine(e),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string()),
    }
}

async fn project_captions(State(st): State<AppState>, Path(id): Path<String>) -> Response {
    let engine = st.engine.clone();
    match join_engine(
        tokio::task::spawn_blocking(move || {
            if open_project(&engine, &id)? {
                engine.latest_captions(&id).map(Some)
            } else {
                Ok(None)
            }
        })
        .await,
    ) {
        Ok(Some(srt)) => Json(json!({ "srt": srt })).into_response(),
        Ok(None) => err(StatusCode::NOT_FOUND, "project not found"),
        Err(r) => r,
    }
}

async fn get_timeline(State(st): State<AppState>, Path(id): Path<String>) -> Response {
    let engine = st.engine.clone();
    match join_engine(
        tokio::task::spawn_blocking(move || {
            if open_project(&engine, &id)? {
                engine.load_project(&id).map(Some)
            } else {
                Ok(None)
            }
        })
        .await,
    ) {
        Ok(Some(s)) => json_string(s, json!({})).await,
        Ok(None) => err(StatusCode::NOT_FOUND, "project not found"),
        Err(r) => r,
    }
}

async fn put_timeline(
    State(st): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<Value>,
) -> Response {
    let engine = st.engine.clone();
    let raw = body.to_string();
    match join_engine(
        tokio::task::spawn_blocking(move || {
            if !open_project(&engine, &id)? {
                return Err(studio_engine::EngineError::Msg("project not found".into()));
            }
            engine.save_project(&id, &raw)
        })
        .await,
    ) {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(r) => r,
    }
}

#[derive(Deserialize)]
struct ExportBody {
    timeline: Option<Value>,
    height: Option<i32>,
    captions_srt: Option<String>,
}

async fn start_export(
    State(st): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<ExportBody>,
) -> Response {
    if let Err(r) = require_project(&st, id.clone()).await {
        return r;
    }
    if st.export_busy.swap(true, Ordering::SeqCst) {
        st.export_busy.store(true, Ordering::SeqCst);
        return err(StatusCode::CONFLICT, "export ya en curso");
    }
    let timeline = match body.timeline {
        Some(v) => v.to_string(),
        None => {
            let engine = st.engine.clone();
            let pid = id.clone();
            match join_engine(tokio::task::spawn_blocking(move || engine.load_project(&pid)).await)
            {
                Ok(s) => s,
                Err(r) => {
                    st.export_busy.store(false, Ordering::SeqCst);
                    return r;
                }
            }
        }
    };
    let height = body.height.unwrap_or(1080);
    let captions = body.captions_srt.unwrap_or_default();
    let export_id = Uuid::new_v4().to_string();
    if let Ok(mut g) = st.exports.lock() {
        g.insert(
            export_id.clone(),
            ExportEntry {
                status: "running".into(),
                path: None,
                error: None,
            },
        );
    }
    studio_engine::clear_cancel();
    let engine = st.engine.clone();
    let exports = st.exports.clone();
    let busy = st.export_busy.clone();
    let eid = export_id.clone();
    tokio::task::spawn_blocking(move || {
        let result = engine.export_timeline(&timeline, height, &captions);
        if let Ok(mut g) = exports.lock() {
            match result {
                Ok(path) => {
                    g.insert(
                        eid,
                        ExportEntry {
                            status: "done".into(),
                            path: Some(path.to_string_lossy().into_owned()),
                            error: None,
                        },
                    );
                }
                Err(e) => {
                    let msg = e.to_string();
                    let status = if msg.contains("cancel") {
                        "cancelled"
                    } else {
                        "error"
                    };
                    g.insert(
                        eid,
                        ExportEntry {
                            status: status.into(),
                            path: None,
                            error: Some(msg),
                        },
                    );
                }
            }
        }
        busy.store(false, Ordering::SeqCst);
    });
    (
        StatusCode::ACCEPTED,
        Json(json!({ "id": export_id, "status": "running" })),
    )
        .into_response()
}

async fn export_status(State(st): State<AppState>, Path(id): Path<String>) -> Response {
    let entry = st.exports.lock().ok().and_then(|g| g.get(&id).cloned());
    match entry {
        Some(e) => Json(e).into_response(),
        None => err(StatusCode::NOT_FOUND, "export not found"),
    }
}

async fn export_cancel(State(st): State<AppState>, Path(id): Path<String>) -> Response {
    let exists = st
        .exports
        .lock()
        .ok()
        .map(|g| g.contains_key(&id))
        .unwrap_or(false);
    if !exists {
        return err(StatusCode::NOT_FOUND, "export not found");
    }
    studio_engine::request_cancel();
    Json(json!({ "ok": true, "id": id })).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Body;
    use axum::http::Request;
    use http_body_util::BodyExt;
    use std::path::PathBuf;
    use tower::ServiceExt;

    async fn call(app: Router, req: Request<Body>) -> Response {
        ServiceExt::<Request<Body>>::oneshot(app, req)
            .await
            .expect("router")
    }

    fn temp_engine() -> (Engine, PathBuf) {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-api-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        (eng, dir)
    }

    fn authed(token: &str) -> (header::HeaderName, header::HeaderValue) {
        (
            header::AUTHORIZATION,
            header::HeaderValue::from_str(&format!("Bearer {token}")).unwrap(),
        )
    }

    async fn body_json(res: Response) -> Value {
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        serde_json::from_slice(&bytes).unwrap_or(json!({}))
    }

    #[tokio::test]
    async fn health_requires_bearer() {
        let (eng, dir) = temp_engine();
        let app = router(AppState::new(eng, "secret"));
        let res = call(
            app.clone(),
            Request::builder()
                .uri("/v1/health")
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::UNAUTHORIZED);
        let (hk, hv) = authed("secret");
        let res = call(
            app,
            Request::builder()
                .uri("/v1/health")
                .header(hk, hv)
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::OK);
        let v = body_json(res).await;
        assert_eq!(v["ok"], true);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn import_enqueue_silence_only() {
        let (eng, dir) = temp_engine();
        let src = dir.join("clip.bin");
        std::fs::write(&src, b"not-really-video").unwrap();
        let token = "secret";
        let app = router(AppState::new(eng, token));
        let (hk, hv) = authed(token);
        let res = call(
            app.clone(),
            Request::builder()
                .method("POST")
                .uri("/v1/projects")
                .header(hk.clone(), hv.clone())
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(r#"{"name":"api"}"#))
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::CREATED);
        let pid = body_json(res).await["id"].as_str().unwrap().to_string();
        let res = call(
            app.clone(),
            Request::builder()
                .method("POST")
                .uri(format!("/v1/projects/{pid}/assets"))
                .header(hk.clone(), hv.clone())
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(format!(
                    r#"{{"path":"{}","prefer_copy":true}}"#,
                    src.display()
                )))
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::CREATED);
        let asset_id = body_json(res).await["id"].as_str().unwrap().to_string();
        let res = call(
            app.clone(),
            Request::builder()
                .method("POST")
                .uri(format!("/v1/projects/{pid}/jobs"))
                .header(hk.clone(), hv.clone())
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(format!(
                    r#"{{"asset_id":"{asset_id}","preset":"silence-only"}}"#
                )))
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::ACCEPTED);
        let job_id = body_json(res).await["id"].as_str().unwrap().to_string();
        let res = call(
            app.clone(),
            Request::builder()
                .uri(format!("/v1/jobs/{job_id}"))
                .header(hk.clone(), hv.clone())
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::OK);
        let res = call(
            app.clone(),
            Request::builder()
                .method("PUT")
                .uri(format!("/v1/projects/{pid}/timeline"))
                .header(hk.clone(), hv.clone())
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(r#"{"clips":[],"tracks":[]}"#))
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::OK);
        let res = call(
            app.clone(),
            Request::builder()
                .uri(format!("/v1/projects/{pid}/timeline"))
                .header(hk.clone(), hv.clone())
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::OK);
        let res = call(
            app.clone(),
            Request::builder()
                .method("POST")
                .uri(format!("/v1/projects/{pid}/export"))
                .header(hk.clone(), hv.clone())
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(r#"{}"#))
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::ACCEPTED);
        let export_id = body_json(res).await["id"].as_str().unwrap().to_string();
        let mut status = String::new();
        for _ in 0..50 {
            let res = call(
                app.clone(),
                Request::builder()
                    .uri(format!("/v1/exports/{export_id}"))
                    .header(hk.clone(), hv.clone())
                    .body(Body::empty())
                    .unwrap(),
            )
            .await;
            assert_eq!(res.status(), StatusCode::OK);
            status = body_json(res).await["status"]
                .as_str()
                .unwrap_or("")
                .to_string();
            if status != "running" && status != "queued" {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        assert!(
            status == "error" || status == "done" || status == "cancelled",
            "export finished, got {status}"
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn unknown_preset_is_400() {
        let (eng, dir) = temp_engine();
        let p = eng.create_project("x").unwrap();
        let app = router(AppState::new(eng, "t"));
        let (hk, hv) = authed("t");
        let res = call(
            app,
            Request::builder()
                .method("POST")
                .uri(format!("/v1/projects/{}/jobs", p.id))
                .header(hk, hv)
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(r#"{"asset_id":"a","preset":"nope"}"#))
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::BAD_REQUEST);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn captions_and_review_routes_exist() {
        let (eng, dir) = temp_engine();
        let p = eng.create_project("cap").unwrap();
        let src = dir.join("src.bin");
        std::fs::write(&src, b"x").unwrap();
        let (asset, _) = eng.import_master(&p.id, &src, true).unwrap();
        let job = eng
            .enqueue_job(&p.id, &asset.id, PresetId::SilenceOnly, "auto", false)
            .unwrap();
        let app = router(AppState::new(eng, "t"));
        let (hk, hv) = authed("t");
        let res = call(
            app.clone(),
            Request::builder()
                .uri(format!("/v1/jobs/{job}/captions"))
                .header(hk.clone(), hv.clone())
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::OK);
        let v = body_json(res).await;
        assert!(v.get("srt").is_some());
        let res = call(
            app.clone(),
            Request::builder()
                .uri(format!("/v1/projects/{}/captions", p.id))
                .header(hk.clone(), hv.clone())
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::OK);
        let res = call(
            app,
            Request::builder()
                .method("POST")
                .uri(format!("/v1/jobs/{job}/review"))
                .header(hk, hv)
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(r#"{"clips":[]}"#))
                .unwrap(),
        )
        .await;
        // queued jobs are not in review; the route is wired and fail-closed
        assert_eq!(res.status(), StatusCode::BAD_REQUEST);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn export_rejects_outside_master_path() {
        let (eng, dir) = temp_engine();
        let p = eng.create_project("esc").unwrap();
        let outside = dir
            .parent()
            .unwrap()
            .join(format!("studio-http-escape-{}.bin", std::process::id()));
        std::fs::write(&outside, b"x").unwrap();
        let app = router(AppState::new(eng, "t"));
        let (hk, hv) = authed("t");
        let body = serde_json::json!({
            "timeline": {
                "clips": [{
                    "id": "c1",
                    "masterPath": outside.to_string_lossy(),
                    "timelineStart": 0.0,
                    "sourceIn": 0.0,
                    "duration": 1.0,
                    "track": 0
                }]
            }
        });
        let res = call(
            app.clone(),
            Request::builder()
                .method("POST")
                .uri(format!("/v1/projects/{}/export", p.id))
                .header(hk.clone(), hv.clone())
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(body.to_string()))
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::ACCEPTED);
        let export_id = body_json(res).await["id"].as_str().unwrap().to_string();
        let mut status = String::new();
        let mut error = String::new();
        for _ in 0..50 {
            let res = call(
                app.clone(),
                Request::builder()
                    .uri(format!("/v1/exports/{export_id}"))
                    .header(hk.clone(), hv.clone())
                    .body(Body::empty())
                    .unwrap(),
            )
            .await;
            assert_eq!(res.status(), StatusCode::OK);
            let v = body_json(res).await;
            status = v["status"].as_str().unwrap_or("").to_string();
            error = v["error"].as_str().unwrap_or("").to_string();
            if status != "running" && status != "queued" {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        assert_eq!(status, "error");
        assert!(
            error.contains("data_root") || error.contains("fuera"),
            "{error}"
        );
        let _ = std::fs::remove_file(&outside);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn export_rejects_outside_background_path() {
        let (eng, dir) = temp_engine();
        let p = eng.create_project("bgesc").unwrap();
        let outside = dir
            .parent()
            .unwrap()
            .join(format!("studio-http-bg-escape-{}.bin", std::process::id()));
        std::fs::write(&outside, b"x").unwrap();
        let app = router(AppState::new(eng, "t"));
        let (hk, hv) = authed("t");
        let body = serde_json::json!({
            "timeline": {
                "composition": {
                    "background": {
                        "type": "image",
                        "path": outside.to_string_lossy(),
                        "color": "#000000"
                    }
                },
                "clips": [{
                    "id": "c1",
                    "path": "/missing.mp4",
                    "timelineStart": 2.0,
                    "sourceIn": 0.0,
                    "duration": 1.0,
                    "track": 0
                }]
            }
        });
        let res = call(
            app.clone(),
            Request::builder()
                .method("POST")
                .uri(format!("/v1/projects/{}/export", p.id))
                .header(hk.clone(), hv.clone())
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(body.to_string()))
                .unwrap(),
        )
        .await;
        assert_eq!(res.status(), StatusCode::ACCEPTED);
        let export_id = body_json(res).await["id"].as_str().unwrap().to_string();
        let mut status = String::new();
        let mut error = String::new();
        for _ in 0..50 {
            let res = call(
                app.clone(),
                Request::builder()
                    .uri(format!("/v1/exports/{export_id}"))
                    .header(hk.clone(), hv.clone())
                    .body(Body::empty())
                    .unwrap(),
            )
            .await;
            assert_eq!(res.status(), StatusCode::OK);
            let v = body_json(res).await;
            status = v["status"].as_str().unwrap_or("").to_string();
            error = v["error"].as_str().unwrap_or("").to_string();
            if status != "running" && status != "queued" {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        assert_eq!(status, "error");
        assert!(
            error.contains("data_root") || error.contains("fuera"),
            "{error}"
        );
        let _ = std::fs::remove_file(&outside);
        let _ = std::fs::remove_dir_all(dir);
    }
}
