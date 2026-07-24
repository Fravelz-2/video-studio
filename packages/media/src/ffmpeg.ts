import { spawn } from "node:child_process";

export function getFfmpegPath(): string {
  return process.env.FFMPEG_PATH ?? "ffmpeg";
}

export function getFfprobePath(): string {
  return process.env.FFPROBE_PATH ?? "ffprobe";
}

/** Run a CLI tool; resolves with stdout (utf8). Rejects on non-zero exit. */
export function runCommand(
  bin: string,
  args: string[],
  opts?: { cwd?: string },
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd: opts?.cwd,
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
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else
        reject(
          new Error(
            `${bin} exited ${code}: ${stderr.slice(-2000) || stdout.slice(-2000)}`,
          ),
        );
    });
  });
}

export async function assertFfmpegAvailable(): Promise<void> {
  await runCommand(getFfmpegPath(), ["-hide_banner", "-version"]);
  await runCommand(getFfprobePath(), ["-hide_banner", "-version"]);
}
