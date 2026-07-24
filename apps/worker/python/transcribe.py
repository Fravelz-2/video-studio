#!/usr/bin/env python3
"""Local ASR sidecar using faster-whisper when installed.

Usage: python3 transcribe.py <media> --language es
Prints JSON: { "words": [ { "start", "end", "text" } ] }
"""
from __future__ import annotations

import argparse
import json
import sys


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("media")
    parser.add_argument("--language", default="es")
    args = parser.parse_args()

    try:
        from faster_whisper import WhisperModel
    except ImportError:
        print(
            json.dumps(
                {
                    "error": "faster_whisper_not_installed",
                    "words": [],
                }
            ),
            file=sys.stderr,
        )
        # Exit non-zero so Node falls back to placeholder
        return 2

    model = WhisperModel("small", device="cpu", compute_type="int8")
    segments, _info = model.transcribe(args.media, language=args.language, word_timestamps=True)
    words = []
    for seg in segments:
        if seg.words:
            for w in seg.words:
                words.append(
                    {
                        "start": float(w.start or 0),
                        "end": float(w.end or 0),
                        "text": (w.word or "").strip(),
                    }
                )
        else:
            words.append(
                {
                    "start": float(seg.start),
                    "end": float(seg.end),
                    "text": (seg.text or "").strip(),
                }
            )
    print(json.dumps({"words": words}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
