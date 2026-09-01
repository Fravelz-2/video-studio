//! Engine session: import, proxies, persistencia, export.

use crate::{clips, composite, encode, paths, steps, EngineError};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use studio_domain::{AssetRef, ProjectMeta};
use studio_store::{
    default_data_root, ensure_data_dirs, recents_add, AssetRecord, JobStore, ProjectFile,
    RecentEntry,
};
use uuid::Uuid;

fn has_audio_stream(path: &Path) -> bool {
    steps::probe(path)
        .ok()
        .map(|p| encode::probe_has_audio(&p))
        .unwrap_or(false)
}

fn path_looks_like_audio(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .as_deref(),
        Some("mp3" | "wav" | "m4a" | "aac" | "flac" | "ogg" | "opus")
    )
}

fn stream_meta_path(data_root: &Path, asset_id: &str) -> PathBuf {
    data_root
        .join("thumbs")
        .join(format!("{asset_id}.streams.json"))
}

fn read_stream_meta(data_root: &Path, asset_id: &str) -> Option<(bool, bool)> {
    let raw = std::fs::read_to_string(stream_meta_path(data_root, asset_id)).ok()?;
    let v: serde_json::Value = serde_json::from_str(&raw).ok()?;
    Some((
        v.get("has_video")?.as_bool()?,
        v.get("has_audio")?.as_bool()?,
    ))
}

fn install_master_as_proxy(master: &Path, dest: &Path) -> Result<(), EngineError> {
    if dest.exists() {
        let _ = std::fs::remove_file(dest);
    }
    if std::fs::hard_link(master, dest).is_ok() {
        return Ok(());
    }
    std::os::unix::fs::symlink(master, dest).map_err(|e| EngineError::Msg(e.to_string()))
}

/// Track ids with `muted: true` in the timeline JSON.
pub fn muted_track_ids(timeline: &serde_json::Value) -> HashSet<i64> {
    timeline
        .get("tracks")
        .and_then(|t| t.as_array())
        .map(|arr| {
            arr.iter()
                .filter(|tr| tr.get("muted").and_then(|m| m.as_bool()).unwrap_or(false))
                .filter_map(|tr| tr.get("id").and_then(|id| id.as_i64()))
                .collect()
        })
        .unwrap_or_default()
}

/// Extra audio on audio-typed tracks (or ids 2/3 if the JSON has no types).
pub fn audio_track_ids(timeline: &serde_json::Value) -> HashSet<i64> {
    let mut ids = HashSet::new();
    if let Some(arr) = timeline.get("tracks").and_then(|t| t.as_array()) {
        for tr in arr {
            let id = match tr.get("id").and_then(|v| v.as_i64()) {
                Some(v) => v,
                None => continue,
            };
            let ty = tr.get("type").and_then(|v| v.as_str()).unwrap_or("");
            if ty == "audio" || (ty.is_empty() && (id == 2 || id == 3)) {
                ids.insert(id);
            }
        }
    }
    if ids.is_empty() {
        ids.insert(2);
        ids.insert(3);
    }
    ids
}

pub fn extra_audio_exportable(track: i64, muted: &HashSet<i64>) -> bool {
    extra_audio_exportable_in(track, muted, &HashSet::from([2i64, 3i64]))
}

pub fn video_track_ids(timeline: &serde_json::Value) -> HashSet<i64> {
    let mut ids = HashSet::new();
    if let Some(arr) = timeline.get("tracks").and_then(|t| t.as_array()) {
        for tr in arr {
            let id = match tr.get("id").and_then(|v| v.as_i64()) {
                Some(v) => v,
                None => continue,
            };
            let ty = tr.get("type").and_then(|v| v.as_str()).unwrap_or("");
            if ty == "video" || (ty.is_empty() && id == 0) {
                ids.insert(id);
            }
        }
    }
    if ids.is_empty() {
        ids.insert(0);
    }
    ids
}

pub fn extra_audio_exportable_in(
    track: i64,
    muted: &HashSet<i64>,
    audio_ids: &HashSet<i64>,
) -> bool {
    audio_ids.contains(&track) && !muted.contains(&track)
}

/// Mute on video track 0 silences muxed audio; the picture still exports.
pub fn silence_muxed_video_audio(muted: &HashSet<i64>) -> bool {
    muted.contains(&0)
}

/// Voice/music mix as percents (0–150). Legacy JSON stored voice as 0–1.5. Missing music = 100.
pub fn mix_percents(mix: &serde_json::Value) -> (f64, f64) {
    let voice_raw = mix.get("voice").and_then(|x| x.as_f64()).unwrap_or(100.0);
    let voice = if (0.0..=1.5).contains(&voice_raw) && voice_raw != 0.0 {
        voice_raw * 100.0
    } else {
        voice_raw
    };
    let music = mix.get("music").and_then(|x| x.as_f64()).unwrap_or(100.0);
    (voice, music)
}

/// Track-0 clips in timeline order. Extra video tracks are overlays, not concat.
pub fn concat_video_clips(clips: &[serde_json::Value]) -> Vec<&serde_json::Value> {
    let mut video: Vec<&serde_json::Value> = clips
        .iter()
        .filter(|c| c.get("track").and_then(|t| t.as_i64()).unwrap_or(0) == 0)
        .collect();
    video.sort_by(|a, b| {
        let ta = a
            .get("timelineStart")
            .or_else(|| a.get("start"))
            .and_then(|s| s.as_f64())
            .unwrap_or(0.0);
        let tb = b
            .get("timelineStart")
            .or_else(|| b.get("start"))
            .and_then(|s| s.as_f64())
            .unwrap_or(0.0);
        ta.partial_cmp(&tb).unwrap_or(std::cmp::Ordering::Equal)
    });
    video
}

fn require_existing_media(
    raw: &str,
    data_root: &Path,
    allowed: &[PathBuf],
) -> Result<PathBuf, EngineError> {
    if raw.is_empty() {
        return Err(EngineError::Msg(
            "un clip de la línea de tiempo no tiene archivo".into(),
        ));
    }
    let p = Path::new(raw);
    if !p.exists() {
        return Err(EngineError::Msg(format!(
            "falta el archivo del clip: {raw}"
        )));
    }
    crate::fs_guard::validate_media_path_allowed(data_root, p, allowed)
}

fn clip_timeline_start(c: &serde_json::Value) -> f64 {
    c.get("timelineStart")
        .or_else(|| c.get("start"))
        .and_then(|s| s.as_f64())
        .unwrap_or(0.0)
}

fn clip_timeline_duration(c: &serde_json::Value) -> f64 {
    c.get("duration").and_then(|d| d.as_f64()).unwrap_or(1.0)
}

fn clip_source_in(c: &serde_json::Value) -> f64 {
    c.get("sourceIn")
        .or_else(|| c.get("in"))
        .and_then(|s| s.as_f64())
        .unwrap_or(0.0)
}

/// Furthest clip end on any track (audio beds included). Not the UI pad.
pub fn program_content_end(clips: &[serde_json::Value]) -> f64 {
    clips
        .iter()
        .map(|c| clip_timeline_start(c) + clip_timeline_duration(c))
        .fold(0.0_f64, f64::max)
}

/// Map a clip span onto the export timeline. `None` if it does not overlap `range`.
/// Returns (start in export seconds, visible duration, source-time shift).
pub fn shift_span_into_range(
    timeline_start: f64,
    duration: f64,
    range: Option<(f64, f64)>,
) -> Option<(f64, f64, f64)> {
    let (ri, ro) = match range {
        Some((a, b)) if b > a + 0.04 => (a, b),
        _ => (0.0, f64::MAX),
    };
    let end = timeline_start + duration;
    if end <= ri + 0.001 || timeline_start >= ro - 0.001 {
        return None;
    }
    let vis_start = timeline_start.max(ri);
    let vis_end = end.min(ro);
    let vis_dur = vis_end - vis_start;
    if vis_dur <= 0.02 {
        return None;
    }
    Some((vis_start - ri, vis_dur, vis_start - timeline_start))
}

fn clip_plain_for_stream_copy(c: &serde_json::Value) -> bool {
    let speed = c
        .get("speed")
        .and_then(|s| s.as_f64())
        .filter(|s| s.is_finite() && *s > 0.01)
        .unwrap_or(1.0);
    if (speed - 1.0).abs() > 0.01 {
        return false;
    }
    let vol = c
        .get("volume")
        .and_then(|s| s.as_f64())
        .filter(|s| s.is_finite())
        .unwrap_or(1.0);
    if (vol - 1.0).abs() > 0.01 {
        return false;
    }
    let fade_in = c.get("fadeIn").and_then(|s| s.as_f64()).unwrap_or(0.0);
    let fade_out = c.get("fadeOut").and_then(|s| s.as_f64()).unwrap_or(0.0);
    if fade_in > 0.02 || fade_out > 0.02 {
        return false;
    }
    if composite::clip_filters_from_clip_ex(c, None).is_some() {
        return false;
    }
    if c.get("mask").and_then(composite::clip_mask_vf).is_some() {
        return false;
    }
    if c.get("spherical")
        .and_then(|s| composite::spherical_v360_vf(s, 1920, 1080))
        .is_some()
    {
        return false;
    }
    if composite::clip_has_keyframes(c) {
        return false;
    }
    if composite::clip_transition_from_clip(c).0.is_some() {
        return false;
    }
    let xf = composite::resolve_transform_at(c, 0.0);
    xf.x.abs() < 1e-3
        && xf.y.abs() < 1e-3
        && (xf.w - 1.0).abs() < 1e-3
        && (xf.h - 1.0).abs() < 1e-3
        && xf.rotation.abs() < 0.05
        && (xf.opacity - 1.0).abs() < 1e-3
        && (xf.scale - 1.0).abs() < 1e-3
}

/// Concat `-c copy` only when every piece is untouched media (no gaps/look/text/fx).
pub fn export_allows_stream_copy(
    pieces: &[ConcatPiece],
    look: &serde_json::Value,
    canvas: &[serde_json::Value],
) -> bool {
    if pieces.is_empty() {
        return false;
    }
    if composite::look_vf(look).is_some() {
        return false;
    }
    if composite::canvas_text_vf_ex(canvas, 1.0, false, false).is_some() {
        return false;
    }
    pieces.iter().all(|p| match p {
        ConcatPiece::Background { .. } => false,
        ConcatPiece::Media { clip, .. } => clip_plain_for_stream_copy(clip),
    })
}

fn try_stream_copy_concat(
    pieces: &[ConcatPiece],
    data_root: &Path,
    work: &Path,
    concat_out: &Path,
    allowed: &[PathBuf],
) -> Result<(), EngineError> {
    let list = work.join("copy-list.txt");
    let mut lines = String::new();
    for p in pieces {
        let ConcatPiece::Media {
            clip: c,
            source_in,
            duration,
        } = p
        else {
            return Err(EngineError::Msg("concat copy no admite huecos".into()));
        };
        let path = c
            .get("masterPath")
            .or_else(|| c.get("path"))
            .and_then(|p| p.as_str())
            .unwrap_or("");
        let path = require_existing_media(path, data_root, allowed)?;
        lines.push_str(&paths::concat_file_line(&path));
        lines.push_str(&format!("inpoint {source_in:.3}\n"));
        lines.push_str(&format!("outpoint {:.3}\n", source_in + duration));
    }
    std::fs::write(&list, &lines)?;
    let mut cmd =
        crate::proc::command(std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into()));
    cmd.args([
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        list.to_str().unwrap_or(""),
        "-c",
        "copy",
        concat_out.to_str().unwrap_or(""),
    ]);
    let status = crate::proc::run_status(cmd)?;
    if !status.success() {
        let _ = std::fs::remove_file(concat_out);
        return Err(EngineError::Msg("concat stream-copy falló".into()));
    }
    Ok(())
}

#[derive(Debug, Clone)]
pub enum ConcatPiece<'a> {
    Background {
        duration: f64,
    },
    Media {
        clip: &'a serde_json::Value,
        source_in: f64,
        duration: f64,
    },
}

/// Track-0 export: media with **background-filled gaps** (empty timeline time is encoded).
/// Optional `range` trims to I/O; gaps inside the range are filled. `tail_end` may extend past
/// the last clip when a caller wants a longer program; export itself passes `None`.
pub fn concat_pieces_with_gaps<'a>(
    clips: &'a [serde_json::Value],
    range: Option<(f64, f64)>,
    tail_end: Option<f64>,
) -> Vec<ConcatPiece<'a>> {
    let video = concat_video_clips(clips);
    let (range_in, range_out) = match range {
        Some((ri, ro)) if ro > ri + 0.04 => (ri, ro),
        _ => {
            let last_end = video
                .last()
                .map(|c| clip_timeline_start(c) + clip_timeline_duration(c))
                .unwrap_or(0.0);
            let content_end = program_content_end(clips);
            let end = tail_end.unwrap_or(last_end).max(last_end).max(content_end);
            (0.0, end)
        }
    };
    if range_out <= range_in + 0.02 {
        return Vec::new();
    }

    let mut out = Vec::new();
    let mut cursor = range_in;
    for c in video {
        let clip_start = clip_timeline_start(c);
        let clip_dur = clip_timeline_duration(c);
        let clip_end = clip_start + clip_dur;
        if clip_end <= range_in + 0.001 || clip_start >= range_out - 0.001 {
            continue;
        }
        let visible_start = clip_start.max(range_in);
        let visible_end = clip_end.min(range_out);
        if visible_start > cursor + 0.02 {
            out.push(ConcatPiece::Background {
                duration: visible_start - cursor,
            });
        }
        if visible_end > visible_start + 0.02 {
            let source_in = clip_source_in(c) + (visible_start - clip_start);
            out.push(ConcatPiece::Media {
                clip: c,
                source_in,
                duration: visible_end - visible_start,
            });
            cursor = visible_end;
        }
    }
    if range_out > cursor + 0.02 {
        out.push(ConcatPiece::Background {
            duration: range_out - cursor,
        });
    }
    out
}

/// Legacy: media only, gaps closed (kept for tests / callers that want closed concat).
#[allow(dead_code)]
pub fn concat_pieces_closed<'a>(
    clips: &'a [serde_json::Value],
    range: Option<(f64, f64)>,
) -> Vec<ConcatPiece<'a>> {
    concat_pieces_with_gaps(clips, range, None)
        .into_iter()
        .filter(|p| matches!(p, ConcatPiece::Media { .. }))
        .collect()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ImportMode {
    Hardlink,
    Symlink,
    Copy,
    Reference,
}

impl ImportMode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Hardlink => "hardlink",
            Self::Symlink => "symlink",
            Self::Copy => "copy",
            Self::Reference => "reference",
        }
    }
}

pub fn sanitize_file_stem(raw: &str) -> String {
    let mut s = String::new();
    for c in raw.chars() {
        if s.len() >= 80 {
            break;
        }
        if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
            s.push(c);
        } else if c == ' ' || c == '.' {
            s.push('_');
        }
    }
    let s = s.trim_matches('_').to_string();
    if s.is_empty() {
        "studio".into()
    } else {
        s
    }
}

fn unique_export_path(dir: &Path, stem: &str, ext: &str) -> PathBuf {
    let p = dir.join(format!("{stem}.{ext}"));
    if !p.exists() {
        return p;
    }
    let tag: String = Uuid::new_v4()
        .simple()
        .to_string()
        .chars()
        .take(8)
        .collect();
    dir.join(format!("{stem}_{tag}.{ext}"))
}

fn piece_duration(p: &ConcatPiece) -> f64 {
    match p {
        ConcatPiece::Background { duration } => *duration,
        ConcatPiece::Media { duration, .. } => *duration,
    }
}

fn clip_speed(c: &serde_json::Value) -> f64 {
    c.get("speed")
        .and_then(|s| s.as_f64())
        .filter(|s| s.is_finite() && *s > 0.01)
        .unwrap_or(1.0)
        .clamp(0.25, 4.0)
}

pub struct Engine {
    pub(crate) jobs: Arc<Mutex<JobStore>>,
    pub(crate) session: Arc<Mutex<ProjectFile>>,
    pub(crate) data_root: PathBuf,
}

impl Clone for Engine {
    fn clone(&self) -> Self {
        Self {
            jobs: self.jobs.clone(),
            session: self.session.clone(),
            data_root: self.data_root.clone(),
        }
    }
}

impl Engine {
    pub fn open_default() -> Result<Self, EngineError> {
        let root = default_data_root();
        let tmp = root.join("tmp");
        if !crate::lock::worker_lock_held_by_other(&root) && tmp.is_dir() {
            let _ = std::fs::remove_dir_all(&tmp);
        }
        let _ = std::fs::create_dir_all(&tmp);
        Self::open(root)
    }

    pub fn open(path: impl AsRef<Path>) -> Result<Self, EngineError> {
        let data_root = path.as_ref().to_path_buf();
        ensure_data_dirs(&data_root)?;
        crate::proc::set_pgid_file(data_root.join("tmp").join("live-ffmpeg.pgid"));
        let jobs = JobStore::open(&data_root)?;
        let mut session = ProjectFile::untitled("");
        let sqlite = data_root.join("studio.sqlite");
        if sqlite.is_file() && !studio_store::migrated_mark(&data_root).is_file() {
            let dest = studio_store::default_migrate_dest();
            let _ = studio_store::migrate_sqlite(&sqlite, &dest, &data_root);
        }
        if let Some(entry) = studio_store::recents_existing(&data_root)
            .ok()
            .and_then(|v| v.into_iter().next())
        {
            if let Ok(pf) = ProjectFile::open(&entry.path) {
                session = pf;
            }
        }
        Ok(Self {
            jobs: Arc::new(Mutex::new(jobs)),
            session: Arc::new(Mutex::new(session)),
            data_root,
        })
    }

    pub fn from_parts(
        jobs: Arc<Mutex<JobStore>>,
        session: Arc<Mutex<ProjectFile>>,
        data_root: PathBuf,
    ) -> Self {
        crate::proc::set_pgid_file(data_root.join("tmp").join("live-ffmpeg.pgid"));
        Self {
            jobs,
            session,
            data_root,
        }
    }

    fn write_stream_meta(&self, asset_id: &str, has_video: bool, has_audio: bool) {
        let path = stream_meta_path(&self.data_root, asset_id);
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let body = serde_json::json!({
            "has_video": has_video,
            "has_audio": has_audio,
        });
        let _ = std::fs::write(path, body.to_string());
    }

    /// Start job+proxy threads if this process wins `worker.lock`. Keep the guard alive.
    ///
    /// Returns without touching disk: the initial proxy sweep runs ffprobe twice per
    /// asset, so it must never sit between the caller and its first frame of UI.
    pub fn try_become_worker_leader(&self) -> Option<crate::lock::WorkerLock> {
        let lock = crate::lock::try_acquire_worker_lock(&self.data_root)?;
        Self::start_job_worker_background(
            self.jobs.clone(),
            self.session.clone(),
            self.data_root.clone(),
        );
        crate::jobs::start_proxy_worker_background(
            self.jobs.clone(),
            self.session.clone(),
            self.data_root.clone(),
        );
        crate::jobs::start_proxy_backfill_background(
            self.jobs.clone(),
            self.session.clone(),
            self.data_root.clone(),
        );
        Some(lock)
    }

    pub fn jobs_arc(&self) -> Arc<Mutex<JobStore>> {
        self.jobs.clone()
    }

    pub fn session_arc(&self) -> Arc<Mutex<ProjectFile>> {
        self.session.clone()
    }

    pub(crate) fn with_jobs<T>(
        &self,
        f: impl FnOnce(&JobStore) -> Result<T, EngineError>,
    ) -> Result<T, EngineError> {
        let guard = self
            .jobs
            .lock()
            .map_err(|_| EngineError::Msg("jobs lock poisoned".into()))?;
        f(&guard)
    }

    pub(crate) fn with_session<T>(
        &self,
        f: impl FnOnce(&mut ProjectFile) -> Result<T, EngineError>,
    ) -> Result<T, EngineError> {
        let mut guard = self
            .session
            .lock()
            .map_err(|_| EngineError::Msg("session lock poisoned".into()))?;
        f(&mut guard)
    }

    fn remember_session(&self) -> Result<(), EngineError> {
        self.with_session(|pf| {
            if let Some(path) = pf.path.as_ref() {
                recents_add(
                    &self.data_root,
                    RecentEntry {
                        path: path.to_string_lossy().into_owned(),
                        name: pf.meta.name.clone(),
                        id: pf.meta.id.clone(),
                        updated_at: chrono::Utc::now().to_rfc3339(),
                    },
                )?;
            }
            Ok(())
        })
    }

    pub fn checkpoint_wal(&self) -> Result<(), EngineError> {
        Ok(())
    }

    pub fn data_root(&self) -> &Path {
        &self.data_root
    }

    pub fn current_path(&self) -> Result<Option<PathBuf>, EngineError> {
        self.with_session(|pf| Ok(pf.path.clone()))
    }

    pub fn latest_project(&self) -> Result<Option<(String, String)>, EngineError> {
        self.with_session(|pf| {
            if pf.meta.id.is_empty() {
                return Ok(None);
            }
            Ok(Some((pf.meta.id.clone(), pf.meta.name.clone())))
        })
    }

    pub fn project_name(&self, id: &str) -> Result<String, EngineError> {
        self.with_session(|pf| {
            if pf.meta.id == id {
                return Ok(pf.meta.name.clone());
            }
            Ok(String::new())
        })
    }

    pub fn has_project(&self, id: &str) -> Result<bool, EngineError> {
        if Path::new(id).is_file() {
            return Ok(true);
        }
        let in_session = self.with_session(|pf| Ok(pf.meta.id == id))?;
        if in_session {
            return Ok(true);
        }
        Ok(studio_store::find_path_for_id(&self.data_root, id)?.is_some())
    }

    pub fn create_project(&self, name: &str) -> Result<ProjectMeta, EngineError> {
        let pf = ProjectFile::untitled(name);
        let meta = pf.meta.clone();
        let mut g = self
            .session
            .lock()
            .map_err(|_| EngineError::Msg("session lock poisoned".into()))?;
        *g = pf;
        Ok(meta)
    }

    pub fn create_project_at(&self, path: &Path, name: &str) -> Result<ProjectMeta, EngineError> {
        let pf = ProjectFile::create_at(path, name)?;
        let meta = pf.meta.clone();
        {
            let mut g = self
                .session
                .lock()
                .map_err(|_| EngineError::Msg("session lock poisoned".into()))?;
            *g = pf;
        }
        self.remember_session()?;
        Ok(meta)
    }

    /// Crea un `.vstudio` bajo `data_root/projects/` (API local / n8n).
    pub fn create_project_file(&self, name: &str) -> Result<ProjectMeta, EngineError> {
        let dir = self.data_root.join("projects");
        std::fs::create_dir_all(&dir)?;
        let stem = if name.trim().is_empty() {
            "proyecto"
        } else {
            name.trim()
        };
        let path = studio_store::unique_vstudio_path(&dir, stem);
        self.create_project_at(&path, stem)
    }

    pub(crate) fn with_project<T>(
        &self,
        project_id: &str,
        f: impl FnOnce(&ProjectFile) -> Result<T, EngineError>,
    ) -> Result<T, EngineError> {
        let use_session = self.with_session(|pf| Ok(pf.meta.id == project_id))?;
        if use_session {
            return self.with_session(|pf| f(pf));
        }
        let path = studio_store::find_path_for_id(&self.data_root, project_id)?
            .ok_or_else(|| EngineError::Msg("project not found".into()))?;
        let pf = ProjectFile::open(&path)?;
        f(&pf)
    }

    pub(crate) fn with_project_mut<T>(
        &self,
        project_id: &str,
        f: impl FnOnce(&mut ProjectFile) -> Result<T, EngineError>,
    ) -> Result<T, EngineError> {
        let use_session = self.with_session(|pf| Ok(pf.meta.id == project_id))?;
        if use_session {
            return self.with_session(f);
        }
        let path = studio_store::find_path_for_id(&self.data_root, project_id)?
            .ok_or_else(|| EngineError::Msg("project not found".into()))?;
        let mut pf = ProjectFile::open(&path)?;
        let out = f(&mut pf)?;
        if pf.path.is_some() {
            pf.save_self()?;
        }
        Ok(out)
    }

    pub fn open_project_path(&self, path: &Path) -> Result<ProjectMeta, EngineError> {
        let pf = ProjectFile::open(path)?;
        let meta = pf.meta.clone();
        {
            let mut g = self
                .session
                .lock()
                .map_err(|_| EngineError::Msg("session lock poisoned".into()))?;
            *g = pf;
        }
        self.remember_session()?;
        Ok(meta)
    }

    pub fn open_project_id_or_path(&self, id_or_path: &str) -> Result<ProjectMeta, EngineError> {
        let p = Path::new(id_or_path);
        if p.is_file()
            || id_or_path.ends_with(".vstudio")
            || id_or_path.contains('/')
            || id_or_path.contains('\\')
        {
            return self.open_project_path(p);
        }
        if let Some(path) = studio_store::find_path_for_id(&self.data_root, id_or_path)? {
            return self.open_project_path(&path);
        }
        let in_session = self.with_session(|pf| Ok(pf.meta.id == id_or_path))?;
        if in_session {
            return self.with_session(|pf| Ok(pf.meta.clone()));
        }
        Err(EngineError::Msg("project not found".into()))
    }

    pub fn ensure_session_project(&self, project_id: &str) -> Result<(), EngineError> {
        let ok = self.with_session(|pf| Ok(pf.meta.id == project_id))?;
        if ok {
            return Ok(());
        }
        self.open_project_id_or_path(project_id)?;
        Ok(())
    }

    pub fn allowed_media_paths(&self) -> Result<Vec<PathBuf>, EngineError> {
        self.with_session(|pf| {
            let dir = pf.project_dir();
            Ok(pf
                .assets
                .iter()
                .flat_map(|a| {
                    let mut v = vec![a.resolved_master(dir.as_deref())];
                    if let Some(src) = a.source_path.as_ref() {
                        v.push(PathBuf::from(src));
                    }
                    v
                })
                .collect())
        })
    }

    /// Import: reference by default; `prefer_copy` copies next to the project or into library/.
    pub fn import_master(
        &self,
        project_id: &str,
        source: &Path,
        prefer_copy: bool,
    ) -> Result<(AssetRef, ImportMode), EngineError> {
        self.import_master_ex(project_id, source, prefer_copy, true)
    }

    pub fn import_master_ex(
        &self,
        project_id: &str,
        source: &Path,
        prefer_copy: bool,
        _allow_symlink: bool,
    ) -> Result<(AssetRef, ImportMode), EngineError> {
        let project_id = crate::fs_guard::sanitize_project_id(project_id)?;
        self.ensure_session_project(project_id)?;
        if !source.is_file() {
            return Err(EngineError::Msg(format!(
                "not a file: {}",
                source.display()
            )));
        }
        let meta = std::fs::metadata(source)?;
        let original_name = source
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("media.bin")
            .to_string();
        let id = Uuid::new_v4().to_string();
        let source_canon = source
            .canonicalize()
            .unwrap_or_else(|_| source.to_path_buf());
        let source_path = source_canon.to_string_lossy().into_owned();

        let (master_path, mode) = if prefer_copy {
            let dest_dir = self.with_session(|pf| {
                Ok(match pf.project_dir() {
                    Some(d) => d.join("media"),
                    None => self.data_root.join("library").join(project_id),
                })
            })?;
            std::fs::create_dir_all(&dest_dir)?;
            let dest = dest_dir.join(format!("{id}_{original_name}"));
            std::fs::copy(source, &dest)?;
            (dest, ImportMode::Copy)
        } else {
            (source_canon, ImportMode::Reference)
        };

        let asset = AssetRef {
            id: id.clone(),
            original_name: original_name.clone(),
            master_path: master_path.to_string_lossy().into_owned(),
            proxy_path: None,
            bytes: meta.len(),
        };
        self.with_session(|pf| {
            let stored = match pf.project_dir() {
                Some(dir) => {
                    studio_store::relativize_media_path(&dir, Path::new(&asset.master_path))
                }
                None => asset.master_path.clone(),
            };
            pf.upsert_asset(AssetRecord {
                id: asset.id.clone(),
                original_name: original_name.clone(),
                master_path: stored,
                proxy_path: None,
                source_path: Some(source_path.clone()),
                bytes: asset.bytes,
            });
            if pf.path.is_some() {
                pf.save_self()?;
            }
            Ok(())
        })?;
        if let Ok(probe) = steps::probe(&master_path) {
            self.write_stream_meta(
                &id,
                encode::probe_has_real_video(&probe),
                encode::probe_has_audio(&probe),
            );
        }
        Ok((asset, mode))
    }

    pub(crate) fn asset_master_resolved(&self, asset_id: &str) -> Result<PathBuf, EngineError> {
        self.with_session(|pf| {
            let a = pf
                .get_asset(asset_id)
                .ok_or_else(|| EngineError::Msg("asset not found".into()))?;
            Ok(a.resolved_master(pf.project_dir().as_deref()))
        })
    }

    pub(crate) fn asset_master_in_project(
        &self,
        project_id: &str,
        asset_id: &str,
    ) -> Result<PathBuf, EngineError> {
        self.with_project(project_id, |pf| {
            let a = pf
                .get_asset(asset_id)
                .ok_or_else(|| EngineError::Msg("asset not found".into()))?;
            Ok(a.resolved_master(pf.project_dir().as_deref()))
        })
    }

    fn set_proxy_path(&self, asset_id: &str, proxy: &str) -> Result<(), EngineError> {
        self.with_session(|pf| {
            let Some(a) = pf.get_asset_mut(asset_id) else {
                return Err(EngineError::Msg("asset not found".into()));
            };
            a.proxy_path = Some(proxy.to_string());
            if pf.path.is_some() {
                pf.save_self()?;
            }
            Ok(())
        })
    }

    /// Generate ~540p CFR H.264 proxy with ffmpeg (DB lock only for metadata).
    pub fn generate_proxy(&self, asset_id: &str) -> Result<PathBuf, EngineError> {
        let master_path = self.asset_master_resolved(asset_id)?;
        let master = master_path.to_string_lossy().into_owned();
        let _ = self.generate_asset_thumb(asset_id, &master_path);
        if let Ok(probe) = steps::probe(&master_path) {
            self.write_stream_meta(
                asset_id,
                encode::probe_has_real_video(&probe),
                encode::probe_has_audio(&probe),
            );
            if !encode::probe_has_real_video(&probe) {
                let stale = self
                    .data_root
                    .join("proxies")
                    .join(format!("{asset_id}.mp4"));
                if stale.is_file() {
                    let _ = std::fs::remove_file(&stale);
                }
                self.set_proxy_path(asset_id, master.as_str())?;
                return Ok(master_path);
            }
        }
        let out_dir = self.data_root.join("proxies");
        std::fs::create_dir_all(&out_dir)?;
        let out = out_dir.join(format!("{asset_id}.mp4"));
        let master_dur = steps::duration_sec(&master_path).unwrap_or(0.0);
        if out.is_file() {
            if let Ok(pd) = steps::duration_sec(&out) {
                if encode::proxy_duration_ok(pd, master_dur) {
                    self.set_proxy_path(asset_id, out.to_string_lossy().as_ref())?;
                    return Ok(out);
                }
            }
            let _ = std::fs::remove_file(&out);
        }
        if let Ok(probe) = steps::probe(&master_path) {
            if encode::master_usable_as_proxy(&probe) {
                if install_master_as_proxy(&master_path, &out).is_ok() {
                    self.set_proxy_path(asset_id, out.to_string_lossy().as_ref())?;
                    return Ok(out);
                }
                self.set_proxy_path(asset_id, master.as_str())?;
                return Ok(master_path);
            }
        }
        let mut last_err = String::from("ffmpeg proxy failed");
        for encoder in encode::proxy_encoder_candidates() {
            let accel_passes: &[bool] = if encoder == "libx264" {
                &[false]
            } else {
                &[true, false]
            };
            for use_accel in accel_passes {
                let mut args = vec!["-y".into()];
                if *use_accel {
                    args.extend(encode::proxy_hwaccel_decode_args(&encoder));
                }
                args.extend(["-i".into(), master.clone()]);
                args.extend(encode::video_encode_args(
                    &encoder,
                    Some(encode::proxy_vf()),
                ));
                args.extend([
                    "-c:a".into(),
                    "aac".into(),
                    "-b:a".into(),
                    "96k".into(),
                    "-ac".into(),
                    "2".into(),
                    "-movflags".into(),
                    "+faststart".into(),
                    out.to_string_lossy().into_owned(),
                ]);
                let status = crate::proc::run_status({
                    let mut cmd = crate::proc::ffmpeg();
                    cmd.args(&args);
                    cmd
                })?;
                if !status.success() {
                    let _ = std::fs::remove_file(&out);
                    last_err = format!("ffmpeg proxy failed ({encoder}): {status}");
                    continue;
                }
                let proxy_dur = steps::duration_sec(&out).unwrap_or(0.0);
                if !encode::proxy_duration_ok(proxy_dur, master_dur) {
                    let _ = std::fs::remove_file(&out);
                    last_err =
                        format!("proxy too short ({proxy_dur:.1}s vs {master_dur:.1}s, {encoder})");
                    continue;
                }
                self.set_proxy_path(asset_id, out.to_string_lossy().as_ref())?;
                return Ok(out);
            }
        }
        Err(EngineError::Msg(last_err))
    }

    pub fn ids_needing_proxy(&self) -> Result<Vec<String>, EngineError> {
        let rows: Vec<(String, String, Option<String>)> = self.with_session(|pf| {
            let dir = pf.project_dir();
            Ok(pf
                .assets
                .iter()
                .map(|a| {
                    (
                        a.id.clone(),
                        a.resolved_master(dir.as_deref())
                            .to_string_lossy()
                            .into_owned(),
                        a.proxy_path.clone(),
                    )
                })
                .collect())
        })?;
        let mut out = Vec::new();
        for (id, master, proxy) in rows {
            let master_path = Path::new(&master);
            let (has_v, has_a) = match read_stream_meta(&self.data_root, &id) {
                Some(f) => f,
                None => {
                    if let Ok(probe) = steps::probe(master_path) {
                        let f = (
                            encode::probe_has_real_video(&probe),
                            encode::probe_has_audio(&probe),
                        );
                        self.write_stream_meta(&id, f.0, f.1);
                        f
                    } else if path_looks_like_audio(master_path) {
                        (false, true)
                    } else {
                        (true, true)
                    }
                }
            };
            if !has_v {
                let uses_master = proxy
                    .as_ref()
                    .map(|p| Path::new(p) == master_path)
                    .unwrap_or(false);
                if !uses_master {
                    out.push(id);
                }
                continue;
            }
            let master_dur = steps::duration_sec(Path::new(&master)).unwrap_or(0.0);
            let proxy_ok = proxy
                .as_ref()
                .map(Path::new)
                .filter(|p| p.is_file())
                .map(|p| {
                    let dur_ok = steps::duration_sec(p)
                        .ok()
                        .map(|d| encode::proxy_duration_ok(d, master_dur))
                        .unwrap_or(false);
                    let audio_ok = !has_a || has_audio_stream(p);
                    dur_ok && audio_ok
                })
                .unwrap_or(false);
            if !proxy_ok {
                out.push(id);
            }
        }
        Ok(out)
    }

    /// JPEG thumbnail for catalog rows (~160×90 source frame).
    pub fn generate_asset_thumb(
        &self,
        asset_id: &str,
        master: &Path,
    ) -> Result<Option<PathBuf>, EngineError> {
        let out = self
            .data_root
            .join("thumbs")
            .join(format!("{asset_id}.jpg"));
        if let Some(parent) = out.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if clips::has_video(master)
            && clips::extract_thumbnail(master, 0.5, &out).is_ok()
            && out.is_file()
        {
            return Ok(Some(out));
        }
        Ok(None)
    }

    pub fn generate_asset_thumb_for_id(
        &self,
        asset_id: &str,
    ) -> Result<Option<PathBuf>, EngineError> {
        let master = self.asset_master_resolved(asset_id)?;
        self.generate_asset_thumb(asset_id, &master)
    }

    /// Single frame at `at_sec` for Still Studio. Writes PNG under tmp/ if `out` is None.
    pub fn extract_frame_at(
        &self,
        asset_id: &str,
        at_sec: f64,
        out: Option<&Path>,
    ) -> Result<PathBuf, EngineError> {
        let input = self.scrub_path(asset_id)?;
        if !input.is_file() {
            return Err(EngineError::Msg("asset media not found".into()));
        }
        let dest = match out {
            Some(p) => p.to_path_buf(),
            None => {
                let dir = self.data_root.join("tmp");
                let _ = std::fs::create_dir_all(&dir);
                dir.join(format!(
                    "still-frame-{}-{:.3}.jpg",
                    asset_id.chars().take(8).collect::<String>(),
                    at_sec.max(0.0)
                ))
            }
        };
        if let Some(parent) = dest.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        clips::extract_thumbnail(&input, at_sec.max(0.0), &dest)?;
        if !dest.is_file() {
            return Err(EngineError::Msg("extract frame produced no file".into()));
        }
        Ok(dest)
    }

    pub fn asset_duration_sec(&self, asset_id: &str) -> Result<f64, EngineError> {
        let input = self.scrub_path(asset_id)?;
        steps::duration_sec(&input)
    }

    pub fn thumb_path(&self, asset_id: &str) -> Option<PathBuf> {
        let p = self
            .data_root
            .join("thumbs")
            .join(format!("{asset_id}.jpg"));
        if p.is_file() {
            Some(p)
        } else {
            None
        }
    }

    pub fn scrub_path(&self, asset_id: &str) -> Result<PathBuf, EngineError> {
        self.with_session(|pf| {
            let a = pf
                .get_asset(asset_id)
                .ok_or_else(|| EngineError::Msg("asset not found".into()))?;
            if let Some(p) = a.proxy_path.as_ref() {
                let pb = PathBuf::from(p);
                if pb.is_file() {
                    return Ok(pb);
                }
            }
            Ok(a.resolved_master(pf.project_dir().as_deref()))
        })
    }

    pub fn list_assets_json(&self, project_id: &str) -> Result<String, EngineError> {
        let _ = project_id;
        let data_root = self.data_root.clone();
        self.with_session(|pf| {
            let dir = pf.project_dir();
            let items: Vec<_> = pf
                .list_assets()
                .into_iter()
                .map(|a| {
                    let resolved = a.resolved_master(dir.as_deref());
                    let missing = !resolved.is_file();
                    let thumb = data_root.join("thumbs").join(format!("{}.jpg", a.id));
                    let thumb_path = thumb
                        .is_file()
                        .then(|| thumb.to_string_lossy().into_owned());
                    let mut item = serde_json::json!({
                        "id": a.id,
                        "original_name": a.original_name,
                        "master_path": resolved.to_string_lossy(),
                        "proxy_path": a.proxy_path,
                        "thumb_path": thumb_path,
                        "source_path": a.source_path,
                        "bytes": a.bytes,
                        "missing": missing,
                    });
                    if let Some((has_video, has_audio)) = read_stream_meta(&data_root, &a.id) {
                        item["has_video"] = serde_json::json!(has_video);
                        item["has_audio"] = serde_json::json!(has_audio);
                    }
                    item
                })
                .collect();
            Ok(serde_json::to_string(&items).unwrap_or_else(|_| "[]".into()))
        })
    }

    pub fn relink_asset(&self, asset_id: &str, new_path: &Path) -> Result<(), EngineError> {
        self.with_session(|pf| {
            pf.relink_asset(asset_id, new_path)?;
            if pf.path.is_some() {
                pf.save_self()?;
            }
            Ok(())
        })?;
        if let Ok(probe) = steps::probe(new_path) {
            self.write_stream_meta(
                asset_id,
                encode::probe_has_real_video(&probe),
                encode::probe_has_audio(&probe),
            );
        }
        Ok(())
    }

    pub fn delete_asset(&self, asset_id: &str) -> Result<(), EngineError> {
        self.delete_asset_ex(asset_id, false, None)
    }

    /// Remove from the project and unlink the original imported file.
    pub fn delete_asset_local(&self, asset_id: &str) -> Result<(), EngineError> {
        self.delete_asset_local_hint(asset_id, None)
    }

    pub fn delete_asset_local_hint(
        &self,
        asset_id: &str,
        source_hint: Option<&str>,
    ) -> Result<(), EngineError> {
        self.delete_asset_ex(asset_id, true, source_hint)
    }

    fn delete_asset_ex(
        &self,
        asset_id: &str,
        purge_source: bool,
        source_hint: Option<&str>,
    ) -> Result<(), EngineError> {
        let (id, master, proxy, source) = self.with_session(|pf| {
            let a = pf
                .get_asset(asset_id)
                .ok_or_else(|| EngineError::Msg("asset not found".into()))?;
            Ok((
                a.id.clone(),
                a.resolved_master(pf.project_dir().as_deref())
                    .to_string_lossy()
                    .into_owned(),
                a.proxy_path.clone(),
                a.source_path.clone(),
            ))
        })?;

        self.with_session(|pf| {
            if !pf.delete_asset(&id) {
                return Err(EngineError::Msg("asset not found".into()));
            }
            if pf.path.is_some() {
                pf.save_self()?;
            }
            Ok(())
        })?;

        if purge_source {
            let stored = source.as_deref().filter(|s| !s.is_empty());
            let hint = source_hint.filter(|s| !s.is_empty());
            if let Some(path) =
                crate::fs_guard::local_source_to_remove(stored.or(hint), Path::new(&master))
            {
                let _ = std::fs::remove_file(path);
            }
        }
        let _ = crate::fs_guard::remove_file_under_root(&self.data_root, Path::new(&master));
        if let Some(proxy_path) = proxy {
            let _ =
                crate::fs_guard::remove_file_under_root(&self.data_root, Path::new(&proxy_path));
        }
        let thumb = self.data_root.join("thumbs").join(format!("{id}.jpg"));
        let _ = crate::fs_guard::remove_file_under_root(&self.data_root, &thumb);
        Ok(())
    }

    pub fn detect_hw_encoder(&self) -> String {
        encode::detect_hw_encoder()
    }
    pub fn save_project(&self, project_id: &str, timeline_json: &str) -> Result<(), EngineError> {
        let _ = project_id;
        self.with_session(|pf| {
            if pf.path.is_none() {
                return Err(EngineError::Msg("Usa Guardar como".into()));
            }
            pf.save_timeline(timeline_json)?;
            Ok(())
        })?;
        self.remember_session()?;
        Ok(())
    }

    pub fn save_project_as(&self, path: &Path, timeline_json: &str) -> Result<(), EngineError> {
        self.with_session(|pf| {
            pf.apply_timeline(timeline_json)?;
            pf.save_as(path)?;
            Ok(())
        })?;
        self.remember_session()?;
        Ok(())
    }

    pub fn load_project(&self, project_id: &str) -> Result<String, EngineError> {
        let _ = project_id;
        self.with_session(|pf| Ok(pf.timeline_json()))
    }

    pub fn migrate_sqlite_if_needed(&self) -> Result<u32, EngineError> {
        let sqlite = self.data_root.join("studio.sqlite");
        if !sqlite.is_file() || studio_store::migrated_mark(&self.data_root).is_file() {
            return Ok(0);
        }
        let dest = studio_store::default_migrate_dest();
        let paths = studio_store::migrate_sqlite(&sqlite, &dest, &self.data_root)?;
        Ok(paths.len() as u32)
    }

    pub fn export_timeline(
        &self,
        timeline_json: &str,
        height: i32,
        captions_srt: &str,
    ) -> Result<PathBuf, EngineError> {
        crate::proc::clear_cancel();
        crate::proc::reset_export_progress();
        let allowed = self.allowed_media_paths().unwrap_or_default();
        let _scope = crate::proc::ScopeGuard::push(crate::proc::ProcScope::Export);
        let v: serde_json::Value =
            serde_json::from_str(timeline_json).unwrap_or(serde_json::json!({}));
        let export_opts = v.get("export").and_then(|e| e.as_object());
        let aspect = export_opts
            .and_then(|e| e.get("aspect"))
            .and_then(|a| a.as_str())
            .unwrap_or("16:9");
        let burn = export_opts
            .and_then(|e| e.get("burnCaptions"))
            .and_then(|b| b.as_bool())
            .unwrap_or(false);
        let write_sidecar = export_opts
            .and_then(|e| e.get("writeSidecarSrt"))
            .and_then(|b| b.as_bool())
            .unwrap_or(false);
        let audio_only = export_opts
            .and_then(|e| e.get("audioOnly"))
            .and_then(|b| b.as_bool())
            .unwrap_or(false);
        let quality = encode::EncodeQuality::parse(
            export_opts
                .and_then(|e| e.get("quality"))
                .and_then(|q| q.as_str())
                .unwrap_or("fast"),
        );
        let file_stem = sanitize_file_stem(
            export_opts
                .and_then(|e| e.get("fileStem"))
                .and_then(|s| s.as_str())
                .unwrap_or("studio"),
        );
        let _quality = encode::QualityGuard::push(quality);
        let export_h = export_opts
            .and_then(|e| e.get("height"))
            .and_then(|h| h.as_i64())
            .unwrap_or(height as i64) as i32;

        let clips_v = v
            .get("clips")
            .and_then(|c| c.as_array())
            .cloned()
            .unwrap_or_default();
        let export_range = export_opts.and_then(|e| {
            let ri = e.get("rangeIn")?.as_f64()?;
            let ro = e.get("rangeOut")?.as_f64()?;
            if ro > ri + 0.04 {
                Some((ri, ro))
            } else {
                None
            }
        });
        if audio_only {
            return self.export_timeline_audio(
                &v,
                &clips_v,
                export_range,
                captions_srt,
                write_sidecar,
                &file_stem,
            );
        }
        // Tail is last media/work, not minSpanSeconds (that min is only the empty-canvas ruler).
        let pieces = concat_pieces_with_gaps(&clips_v, export_range, None);
        let (export_w, export_h_dim) = composite::aspect_dimensions(aspect, export_h);
        let background = v
            .get("composition")
            .and_then(|c| c.get("background"))
            .cloned()
            .unwrap_or(serde_json::json!({"type": "color", "color": "#000000"}));

        let mut files: Vec<PathBuf> = Vec::new();
        let mut concat_map: Vec<composite::ConcatClip> = Vec::new();
        let mut seg_durs: Vec<f64> = Vec::new();
        let mut pending_transition: Option<(&'static str, f64)> = None;
        let mut transition_after: Vec<Option<(&'static str, f64)>> = Vec::new();
        let mut legacy_anim_in = false;
        let mut legacy_anim_out = false;
        let mut file_i: usize = 0;
        let data_root = self.data_root.clone();
        let work = data_root
            .join("tmp")
            .join(format!("studio-export-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&work)?;

        let canvas = v
            .get("canvas")
            .and_then(|c| c.as_array())
            .cloned()
            .unwrap_or_default();
        let look = v
            .get("composition")
            .and_then(|c| c.get("look"))
            .cloned()
            .unwrap_or(serde_json::json!({}));
        let canvas_refs: Vec<serde_json::Value> = canvas;
        let mix = v
            .get("mix")
            .cloned()
            .unwrap_or(serde_json::json!({"voice": 100, "music": 100}));
        let (voice_pct, music_pct) = mix_percents(&mix);

        let muted_tracks = muted_track_ids(&v);

        let concat_out = work.join("concat.mp4");
        let mut last_err = String::from("el concat del export falló");
        let mut concat_ok = false;
        let total_piece: f64 = pieces.iter().map(piece_duration).sum::<f64>().max(0.001);
        let mut piece_done = 0.0_f64;
        let used_stream_copy = export_allows_stream_copy(&pieces, &look, &canvas_refs)
            && crate::proc::with_progress_span(0.0, 0.7, total_piece, || {
                try_stream_copy_concat(&pieces, &data_root, &work, &concat_out, &allowed)
            })
            .is_ok();
        if used_stream_copy {
            concat_ok = true;
            for piece in &pieces {
                if let ConcatPiece::Media {
                    source_in,
                    duration,
                    ..
                } = piece
                {
                    concat_map.push(composite::ConcatClip {
                        source_in: *source_in,
                        duration: *duration,
                    });
                    seg_durs.push(*duration);
                }
            }
        }

        if !used_stream_copy {
            for piece in pieces.iter() {
                if crate::proc::is_cancelled() {
                    return Err(crate::proc::cancelled_error());
                }
                match piece {
                    ConcatPiece::Background { duration: dur } => {
                        let seg = work.join(format!("s{file_i}.mp4"));
                        file_i += 1;
                        crate::proc::with_progress_span(
                            0.7 * piece_done / total_piece,
                            0.7 * *dur / total_piece,
                            *dur,
                            || {
                                clips::export_background_segment(
                                    &background,
                                    *dur,
                                    &seg,
                                    export_w,
                                    export_h_dim,
                                    &data_root,
                                )
                            },
                        )?;
                        piece_done += *dur;
                        if !files.is_empty() {
                            // Hard cut into/out of background; keep pending for next media.
                            transition_after.push(None);
                        }
                        files.push(seg);
                        // Sentinel source_in so SRT remap skips this span but advances offset.
                        concat_map.push(composite::ConcatClip {
                            source_in: -1.0,
                            duration: *dur,
                        });
                        seg_durs.push(*dur);
                    }
                    ConcatPiece::Media {
                        clip: c,
                        source_in,
                        duration: dur,
                    } => {
                        let path = c
                            .get("masterPath")
                            .or_else(|| c.get("path"))
                            .and_then(|p| p.as_str())
                            .unwrap_or("");
                        let path = require_existing_media(path, &data_root, &allowed)?;
                        let effects = c
                            .get("effects")
                            .and_then(|e| e.as_array())
                            .cloned()
                            .unwrap_or_default();
                        let effects_refs: Vec<serde_json::Value> = effects;
                        // Sólo migración de proyectos viejos: la animación de
                        // títulos es de composición (composition.titleAnim), no del
                        // clip, y se resuelve más abajo.
                        if composite::effects_have(&effects_refs, "anim-in") {
                            legacy_anim_in = true;
                        }
                        if composite::effects_have(&effects_refs, "anim-out") {
                            legacy_anim_out = true;
                        }
                        let clip_fx = composite::clip_filters_from_clip_ex(c, Some(&data_root));
                        let mask_vf = c.get("mask").and_then(composite::clip_mask_vf);
                        let sph_vf = c
                            .get("spherical")
                            .and_then(|s| composite::spherical_v360_vf(s, export_w, export_h_dim));
                        // Same raster as background gaps so concat is one continuous stream.
                        let fit = format!(
                        "scale={export_w}:{export_h_dim}:force_original_aspect_ratio=decrease,\
                         pad={export_w}:{export_h_dim}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,format=yuv420p"
                    );
                        let speed = c
                            .get("speed")
                            .and_then(|s| s.as_f64())
                            .filter(|s| s.is_finite() && *s > 0.01)
                            .unwrap_or(1.0)
                            .clamp(0.25, 4.0);
                        let volume = c
                            .get("volume")
                            .and_then(|s| s.as_f64())
                            .filter(|s| s.is_finite())
                            .unwrap_or(1.0)
                            .clamp(0.0, 1.5);
                        let fade_in = c
                            .get("fadeIn")
                            .and_then(|s| s.as_f64())
                            .filter(|s| s.is_finite())
                            .unwrap_or(0.0)
                            .max(0.0);
                        let fade_out = c
                            .get("fadeOut")
                            .and_then(|s| s.as_f64())
                            .filter(|s| s.is_finite())
                            .unwrap_or(0.0)
                            .max(0.0);
                        let spans = composite::bake_spans(c, *dur);
                        let span_n = spans.len();
                        for (bi, span) in spans.iter().enumerate() {
                            let xf_vf =
                                composite::clip_transform_vf_at(c, span.t0, export_w, export_h_dim);
                            let clip_vf = composite::chain_vf(&[
                                sph_vf.clone(),
                                Some(fit.clone()),
                                clip_fx.clone(),
                                xf_vf,
                                mask_vf.clone(),
                            ]);
                            let src_in = *source_in + span.t0 * speed;
                            let src_end = src_in + span.dur * speed;
                            let seg = work.join(format!("s{file_i}.mp4"));
                            file_i += 1;
                            let fi = if bi == 0 { fade_in } else { 0.0 };
                            let fo = if bi + 1 == span_n { fade_out } else { 0.0 };
                            crate::proc::with_progress_span(
                                0.7 * piece_done / total_piece,
                                0.7 * span.dur / total_piece,
                                span.dur,
                                || {
                                    clips::export_clip_with_speed_audio(
                                        &path,
                                        src_in,
                                        src_end,
                                        &seg,
                                        Some(clip_vf.as_str()),
                                        speed,
                                        volume,
                                        fi,
                                        fo,
                                    )
                                },
                            )?;
                            piece_done += span.dur;
                            if !files.is_empty() {
                                if bi == 0 {
                                    transition_after.push(pending_transition.take());
                                } else {
                                    transition_after.push(None);
                                }
                            }
                            files.push(seg);
                            concat_map.push(composite::ConcatClip {
                                source_in: src_in,
                                duration: span.dur,
                            });
                            seg_durs.push(span.dur);
                        }
                        pending_transition = {
                            let (name, dur) = composite::clip_transition_from_clip(c);
                            name.map(|n| (n, dur))
                        };
                    }
                }
            }
        } // !used_stream_copy
        if !used_stream_copy && files.is_empty() {
            return Err(EngineError::Msg("timeline sin clips exportables".into()));
        }

        // composition.titleAnim manda; el escaneo por clip es sólo el fallback
        // para proyectos guardados antes de subir el control a composición.
        let title_anim = v
            .get("composition")
            .and_then(|c| c.get("titleAnim"))
            .and_then(|t| t.as_object());
        let (title_anim_in, title_anim_out) = match title_anim {
            Some(t) => (
                t.get("in").and_then(|x| x.as_bool()).unwrap_or(false),
                t.get("out").and_then(|x| x.as_bool()).unwrap_or(false),
            ),
            None => (legacy_anim_in, legacy_anim_out),
        };

        let rough_dur: f64 = seg_durs.iter().sum();
        crate::proc::begin_progress_span(0.70, 0.25, rough_dur.max(0.1));
        crate::proc::set_attach_progress(true);
        let canvas_refs_dup = canvas_refs.clone();
        let text_vf_dup = composite::canvas_text_vf_ex(
            &canvas_refs_dup,
            rough_dur,
            title_anim_in,
            title_anim_out,
        );
        let vf_final = composite::chain_vf(&[
            Some(composite::aspect_scale_vf(aspect, export_h)),
            composite::look_vf(&look),
            text_vf_dup,
        ]);

        if crate::proc::is_cancelled() {
            return Err(crate::proc::cancelled_error());
        }

        let use_xfade = transition_after.iter().any(|t| t.is_some());
        // Multi-segment (incl. black gaps): filter_complex concat → one continuous MP4.
        // Demuxer path is only for a single pre-sized segment.
        let use_filter_chain = use_xfade || files.len() > 1;

        if !concat_ok && use_filter_chain {
            let Some((chain_fc, out_dur)) =
                composite::build_segment_chain_filter_dur(&seg_durs, &transition_after)
            else {
                return Err(EngineError::Msg("concat chain vacío".into()));
            };
            let text_vf = composite::canvas_text_vf_ex(
                &canvas_refs_dup,
                out_dur,
                title_anim_in,
                title_anim_out,
            );
            let post = composite::chain_vf(&[
                // Segments already match export size; keep look + text only.
                composite::look_vf(&look),
                text_vf,
            ]);
            let fc = if post.is_empty() {
                format!("{chain_fc};[vout]copy[vfinal]")
            } else {
                format!("{chain_fc};[vout]{post}[vfinal]")
            };
            for enc in encode::proxy_encoder_candidates() {
                let mut cmd = crate::proc::command(
                    std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into()),
                );
                cmd.arg("-y");
                for f in &files {
                    cmd.arg("-i").arg(f);
                }
                let a_map = if silence_muxed_video_audio(&muted_tracks) {
                    let fc_mute = format!("{fc};[aout]volume=0[aout_m]");
                    cmd.args([
                        "-filter_complex",
                        &fc_mute,
                        "-map",
                        "[vfinal]",
                        "-map",
                        "[aout_m]",
                    ]);
                    true
                } else {
                    cmd.args(["-filter_complex", &fc, "-map", "[vfinal]", "-map", "[aout]"]);
                    false
                };
                let _ = a_map;
                let mut enc_args = Vec::new();
                encode::push_video_encode_args(&mut enc_args, &enc);
                for arg in enc_args {
                    cmd.arg(arg);
                }
                cmd.args([
                    "-c:a",
                    "aac",
                    "-b:a",
                    "128k",
                    concat_out.to_str().unwrap_or(""),
                ]);
                let status = crate::proc::run_status(cmd)?;
                if crate::proc::is_cancelled() {
                    return Err(crate::proc::cancelled_error());
                }
                if status.success() {
                    concat_ok = true;
                    break;
                }
                let _ = std::fs::remove_file(&concat_out);
                last_err = format!("el concat con filtros falló ({enc})");
            }
        } else if !concat_ok {
            let list = work.join("list.txt");
            let mut lines = String::new();
            for f in &files {
                lines.push_str(&paths::concat_file_line(f));
            }
            std::fs::write(&list, lines)?;

            for enc in encode::proxy_encoder_candidates() {
                let mut cmd = crate::proc::command(
                    std::env::var("FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".into()),
                );
                cmd.args([
                    "-y",
                    "-f",
                    "concat",
                    "-safe",
                    "0",
                    "-i",
                    list.to_str().unwrap_or(""),
                ]);
                for arg in encode::video_encode_args(&enc, Some(&vf_final)) {
                    cmd.arg(arg);
                }
                if silence_muxed_video_audio(&muted_tracks) {
                    cmd.args(["-af", "volume=0"]);
                }
                cmd.args([
                    "-c:a",
                    "aac",
                    "-b:a",
                    "128k",
                    concat_out.to_str().unwrap_or(""),
                ]);
                let status = crate::proc::run_status(cmd)?;
                if crate::proc::is_cancelled() {
                    return Err(crate::proc::cancelled_error());
                }
                if status.success() {
                    concat_ok = true;
                    break;
                }
                let _ = std::fs::remove_file(&concat_out);
                last_err = format!("el concat del export falló ({enc})");
            }
        }
        if !concat_ok {
            return Err(EngineError::Msg(last_err));
        }

        let video_ids = video_track_ids(&v);
        let mut overlay_extras: Vec<clips::OverlaySpec> = Vec::new();
        for c in &clips_v {
            let tr = c.get("track").and_then(|t| t.as_i64()).unwrap_or(0);
            if tr == 0 || !video_ids.contains(&tr) || muted_tracks.contains(&tr) {
                continue;
            }
            let path = c
                .get("masterPath")
                .or_else(|| c.get("path"))
                .and_then(|p| p.as_str())
                .unwrap_or("");
            let path = require_existing_media(path, &data_root, &allowed)?;
            let timeline_start = c
                .get("timelineStart")
                .or_else(|| c.get("start"))
                .and_then(|s| s.as_f64())
                .unwrap_or(0.0);
            let source_in = c
                .get("sourceIn")
                .or_else(|| c.get("in"))
                .and_then(|s| s.as_f64())
                .unwrap_or(0.0);
            let dur = c.get("duration").and_then(|d| d.as_f64()).unwrap_or(1.0);
            let speed = c
                .get("speed")
                .and_then(|s| s.as_f64())
                .filter(|s| s.is_finite() && *s > 0.01)
                .unwrap_or(1.0)
                .clamp(0.25, 4.0);
            let fade_in = c
                .get("fadeIn")
                .and_then(|s| s.as_f64())
                .filter(|s| s.is_finite())
                .unwrap_or(0.0)
                .max(0.0);
            let fade_out = c
                .get("fadeOut")
                .and_then(|s| s.as_f64())
                .filter(|s| s.is_finite())
                .unwrap_or(0.0)
                .max(0.0);
            let mut vf_parts: Vec<String> = Vec::new();
            if let Some(fx) = composite::clip_filters_from_clip_ex(c, Some(&data_root)) {
                vf_parts.push(fx);
            }
            if let Some(mask) = c.get("mask").and_then(composite::clip_mask_vf) {
                vf_parts.push(mask);
            }
            if let Some(sph) = c
                .get("spherical")
                .and_then(|s| composite::spherical_v360_vf(s, export_w, export_h_dim))
            {
                vf_parts.push(sph);
            }
            if fade_in > 0.02 {
                vf_parts.push(format!("fade=t=in:st=0:d={fade_in:.3}"));
            }
            if fade_out > 0.02 {
                vf_parts.push(format!(
                    "fade=t=out:st={:.3}:d={fade_out:.3}",
                    (dur - fade_out).max(0.0)
                ));
            }
            let vf_prefix = vf_parts.join(",");
            for span in composite::bake_spans(c, dur) {
                let Some((exp_start, exp_dur, src_shift)) =
                    shift_span_into_range(timeline_start + span.t0, span.dur, export_range)
                else {
                    continue;
                };
                let xf = composite::resolve_transform_at(c, span.t0);
                overlay_extras.push(clips::OverlaySpec {
                    path: path.clone(),
                    start: exp_start,
                    source_in: source_in + (span.t0 + src_shift) * speed,
                    duration: exp_dur,
                    speed,
                    x: xf.x,
                    y: xf.y,
                    w: (xf.w * xf.scale).clamp(0.02, 2.0),
                    h: (xf.h * xf.scale).clamp(0.02, 2.0),
                    rotation: xf.rotation,
                    opacity: xf.opacity,
                    vf_prefix: vf_prefix.clone(),
                });
            }
        }
        overlay_extras.sort_by(|a, b| {
            a.start
                .partial_cmp(&b.start)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        let picture = if overlay_extras.is_empty() {
            concat_out.clone()
        } else {
            let overlaid = work.join("overlaid.mp4");
            clips::overlay_video_clips(&concat_out, &overlay_extras, &overlaid)?;
            overlaid
        };

        let mut sticker_specs: Vec<clips::OverlaySpec> = Vec::new();
        for el in &canvas_refs {
            let kind = el.get("kind").and_then(|k| k.as_str()).unwrap_or("");
            if kind != "image" {
                continue;
            }
            let p = el.get("path").and_then(|s| s.as_str()).unwrap_or("");
            if p.is_empty() {
                continue;
            }
            let raw = Path::new(p);
            if !raw.exists() {
                continue;
            }
            let path = match crate::fs_guard::validate_media_path(&data_root, raw) {
                Ok(p) => p,
                Err(_) => continue,
            };
            sticker_specs.push(clips::OverlaySpec {
                path,
                start: 0.0,
                source_in: 0.0,
                duration: 86400.0,
                speed: 1.0,
                x: el.get("x").and_then(|v| v.as_f64()).unwrap_or(0.2),
                y: el.get("y").and_then(|v| v.as_f64()).unwrap_or(0.2),
                w: el.get("w").and_then(|v| v.as_f64()).unwrap_or(0.2),
                h: el.get("h").and_then(|v| v.as_f64()).unwrap_or(0.2),
                rotation: 0.0,
                opacity: 1.0,
                vf_prefix: String::new(),
            });
        }
        let picture = if sticker_specs.is_empty() {
            picture
        } else {
            let stickered = work.join("stickers.mp4");
            clips::overlay_video_clips(&picture, &sticker_specs, &stickered)?;
            stickered
        };

        let mut audio_extras: Vec<clips::ExtraAudioMix> = Vec::new();
        let mut audio_clips: Vec<&serde_json::Value> = clips_v
            .iter()
            .filter(|c| {
                let tr = c.get("track").and_then(|t| t.as_i64()).unwrap_or(0);
                extra_audio_exportable_in(tr, &muted_tracks, &audio_track_ids(&v))
            })
            .collect();
        audio_clips.sort_by(|a, b| {
            let ta = a
                .get("timelineStart")
                .or_else(|| a.get("start"))
                .and_then(|s| s.as_f64())
                .unwrap_or(0.0);
            let tb = b
                .get("timelineStart")
                .or_else(|| b.get("start"))
                .and_then(|s| s.as_f64())
                .unwrap_or(0.0);
            ta.partial_cmp(&tb).unwrap_or(std::cmp::Ordering::Equal)
        });
        let video_paths: std::collections::HashSet<String> = concat_video_clips(&clips_v)
            .iter()
            .filter_map(|c| {
                c.get("masterPath")
                    .or_else(|| c.get("path"))
                    .and_then(|p| p.as_str())
                    .map(|s| s.to_string())
            })
            .collect();
        for (i, c) in audio_clips.iter().enumerate() {
            let path = c
                .get("masterPath")
                .or_else(|| c.get("path"))
                .and_then(|p| p.as_str())
                .unwrap_or("");
            if path.is_empty() {
                return Err(EngineError::Msg(
                    "un clip de audio extra no tiene archivo".into(),
                ));
            }
            if video_paths.contains(path) {
                continue;
            }
            let path = require_existing_media(path, &data_root, &allowed)?;
            let timeline_start = c
                .get("timelineStart")
                .or_else(|| c.get("start"))
                .and_then(|s| s.as_f64())
                .unwrap_or(0.0);
            let dur = c.get("duration").and_then(|d| d.as_f64()).unwrap_or(1.0);
            let clip_start = c
                .get("sourceIn")
                .or_else(|| c.get("in"))
                .and_then(|x| x.as_f64())
                .unwrap_or(0.0);
            let clip_vol = c
                .get("volume")
                .and_then(|s| s.as_f64())
                .filter(|s| s.is_finite())
                .unwrap_or(1.0)
                .clamp(0.0, 1.5);
            let speed = c
                .get("speed")
                .and_then(|s| s.as_f64())
                .filter(|s| s.is_finite() && *s > 0.01)
                .unwrap_or(1.0)
                .clamp(0.25, 4.0);
            let fade_in = c
                .get("fadeIn")
                .and_then(|s| s.as_f64())
                .filter(|s| s.is_finite())
                .unwrap_or(0.0)
                .max(0.0);
            let fade_out = c
                .get("fadeOut")
                .and_then(|s| s.as_f64())
                .filter(|s| s.is_finite())
                .unwrap_or(0.0)
                .max(0.0);
            let Some((exp_start, exp_dur, src_shift)) =
                shift_span_into_range(timeline_start, dur, export_range)
            else {
                continue;
            };
            audio_extras.push(clips::ExtraAudioMix {
                path,
                timeline_start: exp_start,
                clip_start: clip_start + src_shift * speed,
                duration: exp_dur,
                volume: clip_vol,
                speed,
                fade_in,
                fade_out,
            });
            let _ = i;
        }

        let mixed = work.join("mixed.mp4");
        clips::mix_timeline_audio(&picture, &audio_extras, voice_pct, music_pct, &mixed)?;
        let video_for_burn = mixed;

        let out_dir = data_root.join("exports");
        std::fs::create_dir_all(&out_dir)?;
        let out = unique_export_path(&out_dir, &file_stem, "mp4");

        let raw_srt = if !captions_srt.trim().is_empty() {
            captions_srt.to_string()
        } else {
            v.get("captions")
                .and_then(|c| c.as_str())
                .unwrap_or("")
                .to_string()
        };
        let srt_remapped = if raw_srt.contains("(Sin SRT aún") || raw_srt.trim().is_empty() {
            String::new()
        } else {
            composite::remap_srt_to_concat(&raw_srt, &concat_map)
        };
        let srt_body = if burn {
            srt_remapped.clone()
        } else {
            String::new()
        };

        if !srt_body.trim().is_empty() {
            let srt = work.join("burn.srt");
            std::fs::write(&srt, &srt_body)?;
            // Un fallo real de FFmpeg ya sale como Err. Aquí sólo puede
            // degradarse si el timeline no tiene vídeo, y entonces no hay nada
            // que quemar: el SRT viaja como sidecar.
            let _ = clips::burn_captions(&video_for_burn, &srt, &out)?;
        } else {
            std::fs::copy(&video_for_burn, &out)?;
        }

        if write_sidecar && !srt_remapped.trim().is_empty() {
            let sidecar = out.with_extension("srt");
            let _ = std::fs::write(&sidecar, &srt_remapped);
        }

        crate::proc::set_attach_progress(false);
        crate::proc::set_export_progress(1.0);
        let _ = std::fs::remove_dir_all(&work);
        Ok(out)
    }

    fn export_timeline_audio(
        &self,
        v: &serde_json::Value,
        clips_v: &[serde_json::Value],
        export_range: Option<(f64, f64)>,
        captions_srt: &str,
        write_sidecar: bool,
        file_stem: &str,
    ) -> Result<PathBuf, EngineError> {
        crate::proc::reset_export_progress();
        let allowed = self.allowed_media_paths().unwrap_or_default();
        let data_root = self.data_root.clone();
        let work = data_root
            .join("tmp")
            .join(format!("studio-audio-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&work)?;
        let out_dir = data_root.join("exports");
        std::fs::create_dir_all(&out_dir)?;
        let out = unique_export_path(&out_dir, file_stem, "m4a");

        let muted_tracks = muted_track_ids(v);
        let audio_ids = audio_track_ids(v);
        let video = concat_video_clips(clips_v);
        let mut files: Vec<PathBuf> = Vec::new();
        let mut file_i: usize = 0;
        let mut concat_map: Vec<composite::ConcatClip> = Vec::new();

        let extract_one = |c: &serde_json::Value,
                           src_in: f64,
                           dur: f64,
                           dest: &Path|
         -> Result<(), EngineError> {
            let path = c
                .get("masterPath")
                .or_else(|| c.get("path"))
                .and_then(|p| p.as_str())
                .unwrap_or("");
            let path = require_existing_media(path, &data_root, &allowed)?;
            let speed = clip_speed(c);
            let volume = c
                .get("volume")
                .and_then(|s| s.as_f64())
                .filter(|s| s.is_finite())
                .unwrap_or(1.0)
                .clamp(0.0, 1.5);
            let fade_in = c
                .get("fadeIn")
                .and_then(|s| s.as_f64())
                .filter(|s| s.is_finite())
                .unwrap_or(0.0)
                .max(0.0);
            let fade_out = c
                .get("fadeOut")
                .and_then(|s| s.as_f64())
                .filter(|s| s.is_finite())
                .unwrap_or(0.0)
                .max(0.0);
            clips::extract_audio_span(
                &path,
                src_in,
                src_in + dur * speed,
                dest,
                volume,
                speed,
                fade_in,
                fade_out,
            )
        };

        if video.is_empty() {
            let extras: Vec<&serde_json::Value> = clips_v
                .iter()
                .filter(|c| {
                    let tr = c.get("track").and_then(|t| t.as_i64()).unwrap_or(0);
                    extra_audio_exportable_in(tr, &muted_tracks, &audio_ids)
                        && c.get("masterPath")
                            .or_else(|| c.get("path"))
                            .and_then(|p| p.as_str())
                            .map(|s| !s.is_empty())
                            .unwrap_or(false)
                })
                .collect();
            if extras.is_empty() {
                let _ = std::fs::remove_dir_all(&work);
                return Err(EngineError::Msg("no hay audio para exportar".into()));
            }
            let total: f64 = extras
                .iter()
                .map(|c| clip_timeline_duration(c))
                .sum::<f64>()
                .max(0.001);
            let mut done = 0.0;
            for c in extras {
                if crate::proc::is_cancelled() {
                    return Err(crate::proc::cancelled_error());
                }
                let dur = clip_timeline_duration(c);
                let src = clip_source_in(c);
                let seg = work.join(format!("a{file_i}.m4a"));
                file_i += 1;
                crate::proc::with_progress_span(
                    0.9 * done / total,
                    0.9 * dur / total,
                    dur,
                    || extract_one(c, src, dur, &seg),
                )?;
                files.push(seg);
                concat_map.push(composite::ConcatClip {
                    source_in: src,
                    duration: dur,
                });
                done += dur;
            }
        } else {
            let pieces = concat_pieces_with_gaps(clips_v, export_range, None);
            let total: f64 = pieces.iter().map(piece_duration).sum::<f64>().max(0.001);
            let mut done = 0.0;
            for piece in &pieces {
                if crate::proc::is_cancelled() {
                    return Err(crate::proc::cancelled_error());
                }
                let seg = work.join(format!("a{file_i}.m4a"));
                file_i += 1;
                match piece {
                    ConcatPiece::Background { duration: dur } => {
                        crate::proc::with_progress_span(
                            0.9 * done / total,
                            0.9 * *dur / total,
                            *dur,
                            || clips::silence_audio(*dur, &seg),
                        )?;
                        concat_map.push(composite::ConcatClip {
                            source_in: -1.0,
                            duration: *dur,
                        });
                        done += *dur;
                    }
                    ConcatPiece::Media {
                        clip: c,
                        source_in,
                        duration: dur,
                    } => {
                        crate::proc::with_progress_span(
                            0.9 * done / total,
                            0.9 * *dur / total,
                            *dur,
                            || extract_one(c, *source_in, *dur, &seg),
                        )?;
                        concat_map.push(composite::ConcatClip {
                            source_in: *source_in,
                            duration: *dur,
                        });
                        done += *dur;
                    }
                }
                files.push(seg);
            }
        }

        if files.is_empty() {
            let _ = std::fs::remove_dir_all(&work);
            return Err(EngineError::Msg("no hay audio para exportar".into()));
        }
        clips::concat_audio_files(&files, &out)?;

        if write_sidecar {
            let raw = if !captions_srt.trim().is_empty() {
                captions_srt.to_string()
            } else {
                v.get("captions")
                    .and_then(|c| c.as_str())
                    .unwrap_or("")
                    .to_string()
            };
            if !raw.contains("(Sin SRT aún") && !raw.trim().is_empty() {
                let body = composite::remap_srt_to_concat(&raw, &concat_map);
                if !body.trim().is_empty() {
                    let _ = std::fs::write(out.with_extension("srt"), body);
                }
            }
        }

        crate::proc::set_export_progress(1.0);
        let _ = std::fs::remove_dir_all(&work);
        Ok(out)
    }

    /// Frame of the video clip under `at_sec`. Error if the playhead is in a gap.
    pub fn export_playhead_still(
        &self,
        timeline_json: &str,
        at_sec: f64,
    ) -> Result<PathBuf, EngineError> {
        crate::proc::clear_cancel();
        crate::proc::reset_export_progress();
        let allowed = self.allowed_media_paths().unwrap_or_default();
        let v: serde_json::Value =
            serde_json::from_str(timeline_json).unwrap_or(serde_json::json!({}));
        let clips_v = v
            .get("clips")
            .and_then(|c| c.as_array())
            .cloned()
            .unwrap_or_default();
        let video_ids = video_track_ids(&v);
        let at = at_sec.max(0.0);
        let mut hit: Option<&serde_json::Value> = None;
        let mut hit_track = i64::MAX;
        for c in &clips_v {
            let tr = c.get("track").and_then(|t| t.as_i64()).unwrap_or(0);
            if tr != 0 && !video_ids.contains(&tr) {
                continue;
            }
            let start = clip_timeline_start(c);
            let end = start + clip_timeline_duration(c);
            if at + 0.001 < start || at >= end - 0.001 {
                continue;
            }
            if tr == 0 {
                hit = Some(c);
                break;
            }
            if hit.is_none() || tr < hit_track {
                hit = Some(c);
                hit_track = tr;
            }
        }
        let Some(c) = hit else {
            return Err(EngineError::Msg(
                "el cabezal está en un hueco (no hay clip de vídeo)".into(),
            ));
        };
        let path = c
            .get("masterPath")
            .or_else(|| c.get("path"))
            .and_then(|p| p.as_str())
            .unwrap_or("");
        let path = require_existing_media(path, &self.data_root, &allowed)?;
        let start = clip_timeline_start(c);
        let speed = clip_speed(c);
        let src = clip_source_in(c) + (at - start) * speed;
        let stem = sanitize_file_stem(
            v.get("export")
                .and_then(|e| e.get("fileStem"))
                .and_then(|s| s.as_str())
                .unwrap_or("studio"),
        );
        let out_dir = self.data_root.join("exports");
        std::fs::create_dir_all(&out_dir)?;
        let out = unique_export_path(&out_dir, &format!("{stem}_still"), "jpg");
        clips::extract_thumbnail(&path, src.max(0.0), &out)?;
        crate::proc::set_export_progress(1.0);
        Ok(out)
    }

    pub fn doctor_json(&self) -> String {
        use std::time::Duration;
        let probe = Duration::from_secs(5);
        let py_probe = Duration::from_secs(6);
        let mut ffmpeg_cmd = Command::new("ffmpeg");
        ffmpeg_cmd.arg("-version");
        let ffmpeg_ok = crate::proc::command_success_with_timeout(ffmpeg_cmd, probe);
        let mut ffprobe_cmd = Command::new("ffprobe");
        ffprobe_cmd.arg("-version");
        let ffprobe_ok = crate::proc::command_success_with_timeout(ffprobe_cmd, probe);
        let py = crate::sidecars::python_bin();
        let mut whisper_cmd = Command::new(&py);
        whisper_cmd.args(["-c", "import faster_whisper"]);
        let whisper = crate::proc::command_success_with_timeout(whisper_cmd, py_probe);
        let mut face_cmd = Command::new(&py);
        face_cmd.args(["-c", "import cv2"]);
        let face = crate::proc::command_success_with_timeout(face_cmd, py_probe);
        let music_dir = self.data_root.join("music");
        let bed_mp3 = music_dir.join("bed.mp3").is_file();
        let music = bed_mp3
            || std::fs::read_dir(&music_dir)
                .ok()
                .map(|d| {
                    d.filter_map(|e| e.ok()).any(|e| {
                        e.path()
                            .extension()
                            .and_then(|x| x.to_str())
                            .map(|ext| matches!(ext, "mp3" | "wav" | "m4a" | "ogg"))
                            .unwrap_or(false)
                    })
                })
                .unwrap_or(false);
        let api_bind =
            std::env::var("VIDEO_STUDIO_API_BIND").unwrap_or_else(|_| "127.0.0.1:9473".into());
        let api_local = api_bind
            .parse::<std::net::SocketAddr>()
            .ok()
            .and_then(|addr| {
                std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_millis(150))
                    .ok()
            })
            .is_some();
        serde_json::json!({
            "ffmpeg": ffmpeg_ok,
            "ffprobe": ffprobe_ok,
            "whisper": whisper,
            "face": face,
            "music": music,
            "bed_mp3": bed_mp3,
            "encoder": self.detect_hw_encoder(),
            "data_root": self.data_root.to_string_lossy(),
            "state_dir": crate::jobs::state_dir().to_string_lossy(),
            "api_local": api_local,
            "api_bind": api_bind,
        })
        .to_string()
    }
    pub fn list_projects_json(&self) -> Result<String, EngineError> {
        Ok(studio_store::list_projects_json(&self.data_root)?)
    }

    pub fn list_recents_json(&self) -> Result<String, EngineError> {
        self.list_projects_json()
    }

    pub fn add_recent(&self, path: &Path) -> Result<(), EngineError> {
        if let Ok(pf) = ProjectFile::open(path) {
            recents_add(
                &self.data_root,
                RecentEntry {
                    path: path.to_string_lossy().into_owned(),
                    name: pf.meta.name,
                    id: pf.meta.id,
                    updated_at: chrono::Utc::now().to_rfc3339(),
                },
            )?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn muted_track_ids_reads_flags() {
        let v = serde_json::json!({
            "tracks": [
                {"id": 0, "muted": true},
                {"id": 2, "muted": false}
            ]
        });
        let muted = muted_track_ids(&v);
        assert!(silence_muxed_video_audio(&muted));
        assert!(extra_audio_exportable(2, &muted));
        assert!(!extra_audio_exportable(0, &muted));
    }

    #[test]
    fn muted_audio_skips_extras_keeps_muxed() {
        let v = serde_json::json!({
            "tracks": [
                {"id": 0, "muted": false},
                {"id": 2, "muted": true}
            ]
        });
        let muted = muted_track_ids(&v);
        assert!(!silence_muxed_video_audio(&muted));
        assert!(!extra_audio_exportable(2, &muted));
        assert!(extra_audio_exportable(3, &muted));
    }

    #[test]
    fn audio_track_ids_reads_typed_extras() {
        let v = serde_json::json!({
            "tracks": [
                {"id": 0, "type": "video"},
                {"id": 2, "type": "audio"},
                {"id": 4, "type": "audio"}
            ]
        });
        let ids = audio_track_ids(&v);
        assert!(ids.contains(&2));
        assert!(ids.contains(&4));
        assert!(!ids.contains(&0));
        let muted = HashSet::new();
        assert!(extra_audio_exportable_in(4, &muted, &ids));
    }

    #[test]
    fn mix_percents_missing_music_is_full() {
        let (v, m) = mix_percents(&serde_json::json!({"voice": 100}));
        assert!((v - 100.0).abs() < f64::EPSILON);
        assert!((m - 100.0).abs() < f64::EPSILON);
    }

    #[test]
    fn mix_percents_music_zero_is_mute() {
        let (v, m) = mix_percents(&serde_json::json!({"voice": 80, "music": 0}));
        assert!((v - 80.0).abs() < f64::EPSILON);
        assert!((m - 0.0).abs() < f64::EPSILON);
    }

    #[test]
    fn sanitize_file_stem_strips_junk() {
        assert_eq!(sanitize_file_stem("Mi Corte 1"), "Mi_Corte_1");
        assert_eq!(sanitize_file_stem("../../../etc"), "etc");
        assert_eq!(sanitize_file_stem(""), "studio");
        assert_eq!(sanitize_file_stem("***"), "studio");
    }

    #[test]
    fn shift_span_into_range_clips_and_shifts() {
        let (start, dur, src) = shift_span_into_range(5.0, 10.0, Some((8.0, 12.0))).unwrap();
        assert!((start - 0.0).abs() < 1e-9);
        assert!((dur - 4.0).abs() < 1e-9);
        assert!((src - 3.0).abs() < 1e-9);
        assert!(shift_span_into_range(0.0, 2.0, Some((5.0, 10.0))).is_none());
        let (full_s, full_d, full_src) = shift_span_into_range(3.0, 2.0, None).unwrap();
        assert!((full_s - 3.0).abs() < 1e-9);
        assert!((full_d - 2.0).abs() < 1e-9);
        assert!((full_src - 0.0).abs() < 1e-9);
    }

    #[test]
    fn export_allows_stream_copy_plain_clips() {
        let clip = serde_json::json!({
            "track": 0,
            "path": "/tmp/a.mp4",
            "start": 0.0,
            "sourceIn": 0.0,
            "duration": 4.0
        });
        let pieces = concat_pieces_with_gaps(std::slice::from_ref(&clip), Some((0.0, 4.0)), None);
        assert!(export_allows_stream_copy(
            &pieces,
            &serde_json::json!({}),
            &[]
        ));
        let look = serde_json::json!({"brightness": 0.2});
        assert!(!export_allows_stream_copy(&pieces, &look, &[]));
        let fx = serde_json::json!({
            "track": 0,
            "path": "/tmp/a.mp4",
            "start": 0.0,
            "sourceIn": 0.0,
            "duration": 4.0,
            "speed": 2.0
        });
        let pieces_fx = concat_pieces_with_gaps(std::slice::from_ref(&fx), Some((0.0, 4.0)), None);
        assert!(!export_allows_stream_copy(
            &pieces_fx,
            &serde_json::json!({}),
            &[]
        ));
        let gapped = vec![
            serde_json::json!({"track": 0, "start": 0.0, "sourceIn": 0.0, "duration": 2.0, "path": "/tmp/a.mp4"}),
            serde_json::json!({"track": 0, "start": 5.0, "sourceIn": 0.0, "duration": 2.0, "path": "/tmp/b.mp4"}),
        ];
        let pieces_gap = concat_pieces_with_gaps(&gapped, Some((0.0, 7.0)), None);
        assert!(!export_allows_stream_copy(
            &pieces_gap,
            &serde_json::json!({}),
            &[]
        ));
    }

    #[test]
    fn mix_percents_legacy_voice_ratio() {
        let (v, m) = mix_percents(&serde_json::json!({"voice": 1.0}));
        assert!((v - 100.0).abs() < f64::EPSILON);
        assert!((m - 100.0).abs() < f64::EPSILON);
    }

    #[test]
    fn concat_video_clips_skips_extra_tracks_and_sorts() {
        let clips = vec![
            serde_json::json!({"track": 0, "timelineStart": 2.0}),
            serde_json::json!({"track": 5, "timelineStart": 0.0}),
            serde_json::json!({"track": 0, "timelineStart": 0.5}),
        ];
        let v = concat_video_clips(&clips);
        assert_eq!(v.len(), 2);
        assert_eq!(
            v[0].get("timelineStart").and_then(|x| x.as_f64()),
            Some(0.5)
        );
        assert_eq!(
            v[1].get("timelineStart").and_then(|x| x.as_f64()),
            Some(2.0)
        );
    }

    #[test]
    fn concat_pieces_closed_skips_empty_spans() {
        let clips = vec![
            serde_json::json!({"track": 0, "start": 0.8, "sourceIn": 0.0, "duration": 3.7, "path": "/tmp/a.mp4"}),
            serde_json::json!({"track": 0, "start": 10.0, "sourceIn": 0.0, "duration": 2.0, "path": "/tmp/b.mp4"}),
        ];
        let pieces = concat_pieces_closed(&clips, None);
        assert_eq!(pieces.len(), 2);
        assert!(pieces
            .iter()
            .all(|p| matches!(p, ConcatPiece::Media { .. })));
        match &pieces[0] {
            ConcatPiece::Media { duration, .. } => assert!((*duration - 3.7).abs() < 0.001),
            _ => panic!("expected media"),
        }
        match &pieces[1] {
            ConcatPiece::Media { duration, .. } => assert!((*duration - 2.0).abs() < 0.001),
            _ => panic!("expected media"),
        }
    }

    #[test]
    fn concat_pieces_with_gaps_fills_empty_spans() {
        let clips = vec![
            serde_json::json!({"track": 0, "start": 0.8, "sourceIn": 0.0, "duration": 3.7, "path": "/tmp/a.mp4"}),
            serde_json::json!({"track": 0, "start": 10.0, "sourceIn": 0.0, "duration": 2.0, "path": "/tmp/b.mp4"}),
        ];
        let pieces = concat_pieces_with_gaps(&clips, None, Some(12.0));
        assert_eq!(pieces.len(), 4);
        match &pieces[0] {
            ConcatPiece::Background { duration } => assert!((*duration - 0.8).abs() < 0.001),
            _ => panic!("expected leading background"),
        }
        match &pieces[1] {
            ConcatPiece::Media { duration, .. } => assert!((*duration - 3.7).abs() < 0.001),
            _ => panic!("expected media"),
        }
        match &pieces[2] {
            ConcatPiece::Background { duration } => assert!((*duration - 5.5).abs() < 0.001),
            _ => panic!("expected mid background"),
        }
        match &pieces[3] {
            ConcatPiece::Media { duration, .. } => assert!((*duration - 2.0).abs() < 0.001),
            _ => panic!("expected media"),
        }
    }

    #[test]
    fn concat_pieces_closed_respects_export_range_without_filling_gaps() {
        let clips = vec![
            serde_json::json!({"track": 0, "start": 0.0, "sourceIn": 0.0, "duration": 20.0, "path": "/tmp/a.mp4"}),
            serde_json::json!({"track": 0, "start": 25.0, "sourceIn": 0.0, "duration": 10.0, "path": "/tmp/b.mp4"}),
        ];
        let pieces = concat_pieces_closed(&clips, Some((10.0, 30.0)));
        assert_eq!(pieces.len(), 2);
        match &pieces[0] {
            ConcatPiece::Media {
                source_in,
                duration,
                ..
            } => {
                assert!((*source_in - 10.0).abs() < 0.001);
                assert!((*duration - 10.0).abs() < 0.001);
            }
            _ => panic!("expected media"),
        }
        match &pieces[1] {
            ConcatPiece::Media {
                source_in,
                duration,
                ..
            } => {
                assert!((*source_in - 0.0).abs() < 0.001);
                assert!((*duration - 5.0).abs() < 0.001);
            }
            _ => panic!("expected media"),
        }
    }

    #[test]
    fn concat_pieces_with_gaps_fills_inside_export_range() {
        let clips = vec![
            serde_json::json!({"track": 0, "start": 0.0, "sourceIn": 0.0, "duration": 20.0, "path": "/tmp/a.mp4"}),
            serde_json::json!({"track": 0, "start": 25.0, "sourceIn": 0.0, "duration": 10.0, "path": "/tmp/b.mp4"}),
        ];
        let pieces = concat_pieces_with_gaps(&clips, Some((10.0, 30.0)), None);
        assert_eq!(pieces.len(), 3);
        match &pieces[1] {
            ConcatPiece::Background { duration } => assert!((*duration - 5.0).abs() < 0.001),
            _ => panic!("expected gap background"),
        }
    }

    #[test]
    fn program_content_end_includes_audio_tracks() {
        let clips = vec![
            serde_json::json!({"track": 2, "start": 0.0, "duration": 60.0, "path": "/tmp/bed.mp3"}),
        ];
        assert!((program_content_end(&clips) - 60.0).abs() < 0.001);
    }

    #[test]
    fn concat_pieces_audio_only_extends_past_min_span() {
        let clips = vec![
            serde_json::json!({"track": 2, "start": 0.0, "sourceIn": 0.0, "duration": 60.0, "path": "/tmp/bed.mp3"}),
        ];
        let pieces = concat_pieces_with_gaps(&clips, None, Some(10.0));
        assert_eq!(pieces.len(), 1);
        match &pieces[0] {
            ConcatPiece::Background { duration } => {
                assert!((*duration - 60.0).abs() < 0.001, "got {duration}")
            }
            _ => panic!("audio-only program is background for the audio length"),
        }
    }

    #[test]
    fn concat_pieces_without_tail_stops_at_last_clip() {
        let clips = vec![serde_json::json!({
            "track": 0, "start": 0.0, "sourceIn": 0.0, "duration": 5.0, "path": "/tmp/a.mp4"
        })];
        let pieces = concat_pieces_with_gaps(&clips, None, None);
        assert_eq!(pieces.len(), 1);
        match &pieces[0] {
            ConcatPiece::Media { duration, .. } => assert!((*duration - 5.0).abs() < 0.001),
            _ => panic!("short program is not padded to minSpan"),
        }
    }
}
