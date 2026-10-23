import { spawn } from "node:child_process";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getFfmpegPath, runCommand } from "./ffmpeg";
import { probeFile } from "./probe";

export type FaceEstimate = {
  faceX: number;
  detected: boolean;
};

function detectFaceScriptPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // packages/media/src → repo root → apps/worker/python
  return path.resolve(here, "../../../apps/worker/python/detect_face.py");
}

export function getPythonBin(): string {
  return process.env.PYTHON_PATH ?? process.env.WHISPER_PYTHON ?? "python3";
}

/** Run Haar-cascade sidecar; returns null when no face / opencv missing. */
export async function detectFaceCenterXFromImage(
  imagePath: string,
): Promise<number | null> {
  const script = detectFaceScriptPath();
  return new Promise((resolve) => {
    const child = spawn(getPythonBin(), [script, imagePath], {
      env: process.env,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => {
      stdout += d.toString("utf8");
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr += d.toString("utf8");
    });
    child.on("error", () => resolve(null));
    child.on("close", () => {
      try {
        const parsed = JSON.parse(stdout.trim() || "{}") as {
          faceX?: number | null;
        };
        if (
          typeof parsed.faceX === "number" &&
          Number.isFinite(parsed.faceX)
        ) {
          resolve(Math.min(1, Math.max(0, parsed.faceX)));
          return;
        }
      } catch {
        /* ignore */
      }
      void stderr;
      resolve(null);
    });
  });
}

/**
 * Sample a mid-talking-head frame and estimate face center X (0–1).
 * Falls back to center when detection fails.
 */
export async function estimateFaceCenterX(
  input: string,
): Promise<FaceEstimate> {
  const tmp = path.join(
    path.dirname(input),
    `face-sample-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`,
  );
  try {
    const probe = await probeFile(input);
    const at = Math.max(0.5, (probe.durationSec ?? 2) * 0.35);
    await runCommand(getFfmpegPath(), [
      "-y",
      "-ss",
      String(at),
      "-i",
      input,
      "-frames:v",
      "1",
      "-q:v",
      "5",
      tmp,
    ]);
    const faceX = await detectFaceCenterXFromImage(tmp);
    if (faceX != null) {
      return { faceX, detected: true };
    }
    return { faceX: 0.5, detected: false };
  } catch {
    return { faceX: 0.5, detected: false };
  } finally {
    try {
      await unlink(tmp);
    } catch {
      /* ignore */
    }
  }
}
