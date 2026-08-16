//! Core domain types ported from packages/core (subset for Linux offline studio).

use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum PlanId {
    Free,
    Pro,
}

/// Offline Linux builds treat everyone as unlimited (no SaaS caps).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectMeta {
    pub id: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
}

impl ProjectMeta {
    pub fn new_untitled() -> Self {
        Self {
            id: Uuid::new_v4().to_string(),
            name: "Proyecto sin título".into(),
            width: 1920,
            height: 1080,
            fps: 30.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum PresetId {
    TalkingHeadShort,
    TalkingHeadShortMvp,
    SilenceOnly,
    CaptionsOnly,
    PodcastClips,
    LongHighlights,
}

impl PresetId {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::TalkingHeadShort => "talking-head-short",
            Self::TalkingHeadShortMvp => "talking-head-short-mvp",
            Self::SilenceOnly => "silence-only",
            Self::CaptionsOnly => "captions-only",
            Self::PodcastClips => "podcast-clips",
            Self::LongHighlights => "long-highlights",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "talking-head-short" => Some(Self::TalkingHeadShort),
            "talking-head-short-mvp" => Some(Self::TalkingHeadShortMvp),
            "silence-only" => Some(Self::SilenceOnly),
            "captions-only" => Some(Self::CaptionsOnly),
            "podcast-clips" => Some(Self::PodcastClips),
            "long-highlights" => Some(Self::LongHighlights),
            _ => None,
        }
    }

    pub fn steps(&self) -> &'static [&'static str] {
        match self {
            Self::SilenceOnly => &["probe", "silence-cut", "export"],
            Self::CaptionsOnly => &["probe", "transcribe", "burn-captions", "export"],
            Self::TalkingHeadShortMvp => &[
                "probe",
                "silence-cut",
                "transcribe",
                "fit-vertical",
                "burn-captions",
                "thumbnail",
                "export",
            ],
            Self::TalkingHeadShort => &[
                "probe",
                "silence-cut",
                "noise-reduce",
                "transcribe",
                "fit-vertical",
                "auto-zoom",
                "burn-captions",
                "bed-music",
                "thumbnail",
                "copywriting",
                "export",
            ],
            Self::PodcastClips => &[
                "probe",
                "silence-cut",
                "transcribe",
                "highlight-detect",
                "clip-batch",
            ],
            Self::LongHighlights => &["probe", "transcribe", "highlight-detect", "clip-batch"],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssetRef {
    pub id: String,
    pub original_name: String,
    /// Absolute path to master media (hardlink/symlink/copy target).
    pub master_path: String,
    /// Absolute path to scrub proxy (~540p); None until generated.
    pub proxy_path: Option<String>,
    pub bytes: u64,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn silence_only_steps() {
        assert_eq!(
            PresetId::SilenceOnly.steps(),
            &["probe", "silence-cut", "export"]
        );
    }

    #[test]
    fn untitled_project_has_id() {
        let p = ProjectMeta::new_untitled();
        assert!(!p.id.is_empty());
    }
}
