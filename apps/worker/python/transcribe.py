#!/usr/bin/env python3
"""Local ASR sidecar using faster-whisper when installed.

Usage:
  python3 transcribe.py <media> --language es
  python3 transcribe.py <media>              # auto-detect language

Env:
  WHISPER_MODEL   default "small"
  WHISPER_DEVICE  default "cpu"
  WHISPER_COMPUTE default "int8"
  WHISPER_MODEL_DIR default "<repo>/storage/models/whisper"

Prints JSON: { "words": [ { "start", "end", "text" } ] }
"""
from __future__ import annotations

import argparse
import json
import os
import sys


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("media")
    parser.add_argument(
        "--language",
        default=None,
        help="ISO code (es, en, …). Omit or pass 'auto' for detection.",
    )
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
        return 2

    model_name = os.environ.get("WHISPER_MODEL", "small").strip() or "small"
    device = os.environ.get("WHISPER_DEVICE", "cpu").strip() or "cpu"
    compute = os.environ.get("WHISPER_COMPUTE", "int8").strip() or "int8"

    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    model_dir = os.environ.get("WHISPER_MODEL_DIR", "").strip() or os.path.join(
        repo_root, "storage", "models", "whisper"
    )
    model = WhisperModel(
        model_name, device=device, compute_type=compute, download_root=model_dir
    )
    lang = args.language
    if lang in (None, "", "auto", "detect"):
        lang = None
    segments, _info = model.transcribe(
        args.media, language=lang, word_timestamps=True
    )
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
