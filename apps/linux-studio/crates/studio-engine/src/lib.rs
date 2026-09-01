//! Pipeline engine + C ABI for Qt shell.

mod clips;
mod composite;
mod encode;
mod engine;
mod ffi;
mod fs_guard;
mod jobs;
mod lock;
mod paths;
mod pipeline;
mod proc;
mod sidecars;
mod steps;

use thiserror::Error;

pub use engine::{
    extra_audio_exportable, muted_track_ids, silence_muxed_video_audio, Engine, ImportMode,
};
pub use ffi::*;
pub use fs_guard::{
    ensure_under_root, local_source_to_remove, remove_file_under_root, sanitize_project_id,
    validate_media_path,
};
pub use jobs::enqueue_proxy;
pub use lock::{try_acquire_worker_lock, worker_lock_held_by_other, WorkerLock};
pub use proc::{clear_cancel, is_cancelled, kill_tracked, request_cancel};
pub use steps::{apply_silence_cut, detect_keep_ranges, duration_sec};

#[derive(Debug, Error)]
pub enum EngineError {
    #[error("{0}")]
    Msg(String),
    #[error(transparent)]
    Store(#[from] studio_store::StoreError),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::process::Command;
    use std::thread;
    use studio_domain::PresetId;
    use studio_store::AssetRecord;

    #[test]
    fn version_nonempty() {
        let p = studio_engine_version();
        assert!(!p.is_null());
    }

    #[test]
    fn cancel_export_clears() {
        crate::proc::request_cancel();
        assert!(crate::proc::is_cancelled());
        crate::proc::clear_cancel();
        assert!(!crate::proc::is_cancelled());
        assert_eq!(studio_engine_cancel_export(), 0);
        crate::proc::clear_cancel();
    }

    #[test]
    fn import_hardlink_or_symlink() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-eng-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("t").unwrap();
        let src = dir.join("src.bin");
        std::fs::write(&src, b"hello-video").unwrap();
        let (asset, mode) = eng.import_master(&p.id, &src, false).unwrap();
        assert!(!asset.master_path.is_empty());
        assert_eq!(mode, ImportMode::Reference);
        assert_eq!(
            PathBuf::from(&asset.master_path).canonicalize().unwrap(),
            src.canonicalize().unwrap()
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn delete_asset_keeps_source_local_removes_it() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-del-{stamp}"));
        let data = dir.join("data");
        let orig = dir.join("orig.bin");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(&orig, b"hello-video").unwrap();
        let eng = Engine::open(&data).unwrap();
        let p = eng.create_project("t").unwrap();
        let (asset, _) = eng.import_master(&p.id, &orig, true).unwrap();
        assert!(orig.is_file());
        eng.delete_asset(&asset.id).unwrap();
        assert!(orig.is_file(), "borrar del proyecto conserva el original");
        assert!(!PathBuf::from(&asset.master_path).exists());

        let (asset2, _) = eng.import_master(&p.id, &orig, true).unwrap();
        eng.delete_asset_local(&asset2.id).unwrap();
        assert!(!orig.exists(), "eliminar de disco borra el original");
        assert!(!PathBuf::from(&asset2.master_path).exists());

        std::fs::write(&orig, b"hello-video").unwrap();
        let (asset3, mode) = eng.import_master(&p.id, &orig, false).unwrap();
        if mode == ImportMode::Hardlink || mode == ImportMode::Symlink {
            eng.delete_asset_local(&asset3.id).unwrap();
            assert!(!orig.exists(), "hardlink/symlink también borra el original");
        }
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn delete_asset_local_hint_without_stored_source() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-del-hint-{stamp}"));
        let data = dir.join("data");
        let orig = dir.join("legacy.bin");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(&orig, b"legacy").unwrap();
        let eng = Engine::open(&data).unwrap();
        let p = eng.create_project("t").unwrap();
        let dest_dir = data.join("uploads").join(&p.id);
        std::fs::create_dir_all(&dest_dir).unwrap();
        let dest = dest_dir.join("id_legacy.bin");
        if std::fs::hard_link(&orig, &dest).is_err() {
            std::fs::copy(&orig, &dest).unwrap();
        }
        {
            let dest_s = dest.to_string_lossy().into_owned();
            eng.with_session(|pf| {
                pf.upsert_asset(AssetRecord {
                    id: "legacy-id".into(),
                    original_name: "legacy.bin".into(),
                    master_path: dest_s,
                    proxy_path: None,
                    source_path: None,
                    bytes: 6,
                });
                Ok(())
            })
            .unwrap();
        }
        eng.delete_asset_local_hint("legacy-id", orig.to_str())
            .unwrap();
        assert!(
            !orig.exists(),
            "hint borra el original aunque no haya source_path"
        );
        assert!(!dest.exists());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn silence_only_job_e2e() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-job-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("job").unwrap();
        let fixture =
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/speech_silence.m4a");
        if !fixture.is_file() {
            return;
        }
        let (asset, _) = eng.import_master(&p.id, &fixture, true).unwrap();
        let job = eng
            .enqueue_job(&p.id, &asset.id, PresetId::SilenceOnly, "auto", false)
            .unwrap();
        let done = eng.process_one_job().unwrap();
        assert_eq!(done.as_deref(), Some(job.as_str()));
        let (status, progress) = eng.job_status(&job).unwrap().unwrap();
        assert_eq!(status, "done");
        assert!((progress - 1.0).abs() < f64::EPSILON);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn retry_failed_job_requeues() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-retry-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("retry").unwrap();
        let src = dir.join("src.bin");
        std::fs::write(&src, b"x").unwrap();
        let (asset, _) = eng.import_master(&p.id, &src, true).unwrap();
        let job = eng
            .enqueue_job(&p.id, &asset.id, PresetId::SilenceOnly, "auto", false)
            .unwrap();
        eng.with_jobs(|db| {
            db.update_job(&job, "failed", 1.0, Some(r#"{"error":"boom"}"#))?;
            Ok(())
        })
        .unwrap();
        eng.retry_job(&job).unwrap();
        let (status, progress) = eng.job_status(&job).unwrap().unwrap();
        assert_eq!(status, "queued");
        assert_eq!(progress, 0.0);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn podcast_clips_awaiting_review_then_resume() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-c-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("c").unwrap();
        let fixture =
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/speech_silence.m4a");
        if !fixture.is_file() {
            return;
        }
        let whisper_ok = Command::new("python3")
            .args(["-c", "import faster_whisper"])
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        if !whisper_ok {
            eprintln!(
                "skip podcast_clips_awaiting_review_then_resume: faster_whisper not installed"
            );
            let _ = std::fs::remove_dir_all(dir);
            return;
        }
        let (asset, _) = eng.import_master(&p.id, &fixture, true).unwrap();
        let job = eng
            .enqueue_job(&p.id, &asset.id, PresetId::PodcastClips, "auto", false)
            .unwrap();
        let done = eng.process_one_job().unwrap();
        assert_eq!(done.as_deref(), Some(job.as_str()));
        let (status, _) = eng.job_status(&job).unwrap().unwrap();
        assert_eq!(status, "awaiting_review");
        let detail = eng.job_detail_json(&job).unwrap();
        let clips = detail
            .get("result")
            .and_then(|r| r.get("clips"))
            .cloned()
            .unwrap_or(serde_json::json!([]));
        let pack = eng.resume_review(&job, &clips.to_string()).unwrap();
        assert!(pack.contains("clip-0") || pack.contains("exports"));
        let (status, _) = eng.job_status(&job).unwrap().unwrap();
        assert_eq!(status, "done");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn timeline_save_roundtrip() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-tl-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng
            .create_project_at(&dir.join("tl.vstudio"), "tl")
            .unwrap();
        let json = r#"{"clips":[{"id":"a","path":"/tmp/x.mp4","start":0,"duration":2,"track":0}]}"#;
        eng.save_project(&p.id, json).unwrap();
        let loaded = eng.load_project(&p.id).unwrap();
        assert!(loaded.contains("tmp/x.mp4"));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn copy_json_from_words() {
        let dir = std::env::temp_dir().join("studio-copy-json");
        let _ = std::fs::create_dir_all(&dir);
        let out = dir.join("copy.json");
        clips::write_copy_json(r#"{"words":[{"text":"Hola","start":0.0,"end":0.4}]}"#, &out)
            .unwrap();
        let s = std::fs::read_to_string(&out).unwrap();
        assert!(s.contains("Hola"));
    }

    #[test]
    fn words_to_srt_cues() {
        let dir = std::env::temp_dir().join("studio-srt");
        let _ = std::fs::create_dir_all(&dir);
        let out = dir.join("out.srt");
        let words = r#"{"words":[
            {"text":"Hola","start":0.0,"end":0.5},
            {"text":"mundo","start":0.5,"end":1.0}
        ]}"#;
        clips::words_to_srt(words, &out).unwrap();
        let s = std::fs::read_to_string(&out).unwrap();
        assert!(s.contains("-->"));
        assert!(s.contains("Hola"));
        assert!(s.contains("mundo"));
    }

    #[test]
    fn list_projects_json_nonempty_after_create() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-list-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng
            .create_project_at(&dir.join("listed.vstudio"), "listed")
            .unwrap();
        let json = eng.list_projects_json().unwrap();
        assert!(json.contains(&p.id));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn concurrent_list_assets_during_job_claim() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-conc-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("c").unwrap();
        let src = dir.join("x.bin");
        std::fs::write(&src, b"x").unwrap();
        let (asset, _) = eng.import_master(&p.id, &src, true).unwrap();
        let _ = eng.enqueue_job(&p.id, &asset.id, PresetId::SilenceOnly, "auto", false);
        let jobs = eng.jobs_arc();
        let session = eng.session_arc();
        let data_root = eng.data_root().to_path_buf();
        let eng2 = Engine::from_parts(jobs, session, data_root);
        let handle = thread::spawn(move || {
            for _ in 0..20 {
                let _ = eng2.list_assets_json(&p.id);
                thread::sleep(std::time::Duration::from_millis(5));
            }
        });
        let _ = eng.process_one_job();
        handle.join().expect("join");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn talking_head_mvp_job_exports() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-th-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("th").unwrap();
        let fixture =
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/speech_silence.m4a");
        if !fixture.is_file() {
            return;
        }
        let whisper_ok = Command::new("python3")
            .args(["-c", "import faster_whisper"])
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        if !whisper_ok {
            eprintln!("skip talking_head_mvp_job_exports: faster_whisper not installed");
            let _ = std::fs::remove_dir_all(dir);
            return;
        }
        let (asset, _) = eng.import_master(&p.id, &fixture, true).unwrap();
        let job = eng
            .enqueue_job(
                &p.id,
                &asset.id,
                PresetId::TalkingHeadShortMvp,
                "auto",
                false,
            )
            .unwrap();
        let done = eng.process_one_job().unwrap();
        assert_eq!(done.as_deref(), Some(job.as_str()));
        let (status, _) = eng.job_status(&job).unwrap().unwrap();
        assert_eq!(status, "done");
        let detail = eng.job_detail_json(&job).unwrap();
        let out = detail
            .get("result")
            .and_then(|r| r.get("output"))
            .and_then(|s| s.as_str())
            .unwrap_or("");
        assert!(!out.is_empty());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn unknown_step_fails_job() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-unknown-step-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("u").unwrap();
        let src = dir.join("src.bin");
        std::fs::write(&src, b"x").unwrap();
        let (asset, _) = eng.import_master(&p.id, &src, true).unwrap();
        let job = uuid::Uuid::new_v4().to_string();
        let payload = serde_json::json!({
            "asset_id": asset.id,
            "language": "auto",
            "steps": ["nope"],
        });
        eng.with_jobs(|db| {
            db.insert_job(&job, &p.id, "silence-only", &payload.to_string())?;
            db.insert_job_steps(&job, &["nope"])?;
            Ok(())
        })
        .unwrap();
        let done = eng.process_one_job().unwrap();
        assert_eq!(done.as_deref(), Some(job.as_str()));
        let (status, _) = eng.job_status(&job).unwrap().unwrap();
        assert_eq!(status, "failed");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn skip_bed_omits_bed_music_step() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-skip-bed-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("bed").unwrap();
        let src = dir.join("src.bin");
        std::fs::write(&src, b"x").unwrap();
        let (asset, _) = eng.import_master(&p.id, &src, true).unwrap();
        let job = eng
            .enqueue_job(&p.id, &asset.id, PresetId::TalkingHeadShort, "auto", true)
            .unwrap();
        let detail = eng.job_detail_json(&job).unwrap();
        let steps = detail
            .get("steps")
            .and_then(|s| s.as_array())
            .cloned()
            .unwrap_or_default();
        let keys: Vec<String> = steps
            .iter()
            .filter_map(|s| s.get("key").and_then(|k| k.as_str()).map(|k| k.to_string()))
            .collect();
        assert!(!keys.iter().any(|k| k == "bed-music"), "{keys:?}");
        assert!(keys.iter().any(|k| k == "copywriting"), "{keys:?}");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn export_rejects_master_outside_data_root() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-escape-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let outside = std::env::temp_dir().join(format!("studio-escape-src-{stamp}.bin"));
        std::fs::write(&outside, b"not-under-root").unwrap();
        let tl = serde_json::json!({
            "clips": [{
                "id": "c1",
                "masterPath": outside.to_string_lossy(),
                "timelineStart": 0.0,
                "sourceIn": 0.0,
                "duration": 1.0,
                "track": 0
            }]
        });
        let err = eng
            .export_timeline(&tl.to_string(), 720, "")
            .expect_err("outside path");
        let msg = err.to_string();
        assert!(msg.contains("data_root") || msg.contains("fuera"), "{msg}");
        let _ = std::fs::remove_file(&outside);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn export_missing_clip_errors() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-missing-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let missing = dir.join("uploads").join("gone.mp4");
        std::fs::create_dir_all(missing.parent().unwrap()).unwrap();
        let tl = serde_json::json!({
            "clips": [{
                "id": "c1",
                "masterPath": missing.to_string_lossy(),
                "timelineStart": 0.0,
                "sourceIn": 0.0,
                "duration": 1.0,
                "track": 0
            }]
        });
        let err = eng
            .export_timeline(&tl.to_string(), 720, "")
            .expect_err("missing clip");
        let msg = err.to_string();
        assert!(msg.contains("falta") || msg.contains("archivo"), "{msg}");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn list_assets_marks_missing_and_relink_clears() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("studio-relink-{stamp}"));
        let eng = Engine::open(&dir).unwrap();
        let p = eng.create_project("r").unwrap();
        let src = dir.join("gone.bin");
        std::fs::write(&src, b"hello").unwrap();
        let (asset, _) = eng.import_master(&p.id, &src, false).unwrap();
        std::fs::remove_file(&src).unwrap();
        let listed = eng.list_assets_json(&p.id).unwrap();
        let v: serde_json::Value = serde_json::from_str(&listed).unwrap();
        assert_eq!(v[0]["missing"], true, "{listed}");
        let neu = dir.join("found.bin");
        std::fs::write(&neu, b"hello").unwrap();
        eng.relink_asset(&asset.id, &neu).unwrap();
        let listed = eng.list_assets_json(&p.id).unwrap();
        let v: serde_json::Value = serde_json::from_str(&listed).unwrap();
        assert_eq!(v[0]["missing"], false, "{listed}");
        let _ = std::fs::remove_dir_all(dir);
    }
}
