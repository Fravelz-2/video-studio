#!/usr/bin/env python3
"""Detect largest face center X in an image (0–1).

Usage: python3 detect_face.py <image.jpg>
Prints JSON: { "faceX": <float> } or { "faceX": null, "error": "..." }
"""
from __future__ import annotations

import argparse
import json
import sys


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("image")
    args = parser.parse_args()

    try:
        import cv2  # type: ignore
    except ImportError:
        print(
            json.dumps(
                {
                    "faceX": None,
                    "error": "opencv_not_installed",
                }
            )
        )
        return 0

    img = cv2.imread(args.image)
    if img is None:
        print(json.dumps({"faceX": None, "error": "unreadable_image"}))
        return 0

    h, w = img.shape[:2]
    if w < 2 or h < 2:
        print(json.dumps({"faceX": None, "error": "tiny_image"}))
        return 0

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    cascade = cv2.CascadeClassifier(cascade_path)
    faces = cascade.detectMultiScale(
        gray,
        scaleFactor=1.1,
        minNeighbors=5,
        minSize=(max(40, w // 20), max(40, h // 20)),
    )
    if faces is None or len(faces) == 0:
        print(json.dumps({"faceX": None}))
        return 0

    x, _y, fw, fh = max(faces, key=lambda f: int(f[2]) * int(f[3]))
    face_x = float(x + fw / 2.0) / float(w)
    face_x = max(0.0, min(1.0, face_x))
    print(json.dumps({"faceX": face_x, "faces": int(len(faces))}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
