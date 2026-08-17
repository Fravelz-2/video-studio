//! Safe paths for FFmpeg concat demuxer lists.

/// Escape a path for FFmpeg concat demuxer `file '...'` lines.
pub fn escape_concat_path(path: &std::path::Path) -> String {
    path.to_string_lossy().replace('\'', "'\\''")
}

pub fn concat_file_line(path: &std::path::Path) -> String {
    format!("file '{}'\n", escape_concat_path(path))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn escapes_single_quotes() {
        let p = Path::new("/tmp/foo'bar/clips.mp4");
        assert_eq!(
            concat_file_line(p),
            "file '/tmp/foo'\\''bar/clips.mp4'\n"
        );
    }

    #[test]
    fn handles_spaces() {
        let p = Path::new("/tmp/my clips/seg 1.mp4");
        assert!(concat_file_line(p).contains("my clips"));
    }
}
