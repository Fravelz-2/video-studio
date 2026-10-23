import { spawn, type ChildProcess } from "node:child_process";
import { AsyncLocalStorage } from "node:async_hooks";

export type RunCommandOpts = {
  cwd?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  shouldAbort?: () => Promise<boolean>;
};

export const commandAbortContext = new AsyncLocalStorage<RunCommandOpts>();

const ABORT_POLL_MS = 2_000;
const DEFAULT_STEP_TIMEOUT_MS = 20 * 60 * 1000;

export function defaultCommandTimeoutMs(): number {
  const raw = Number(process.env.JOB_STEP_TIMEOUT_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_STEP_TIMEOUT_MS;
}

export class CommandAbortedError extends Error {
  readonly reason: "timeout" | "cancelled" | "signal";
  constructor(reason: "timeout" | "cancelled" | "signal") {
    super(`command aborted: ${reason}`);
    this.name = "CommandAbortedError";
    this.reason = reason;
  }
}

function killChild(child: ChildProcess): void {
  if (child.killed || child.exitCode != null || child.signalCode) return;
  try {
    child.kill("SIGKILL");
  } catch {
    /* ignore */
  }
}

export function getFfmpegPath(): string {
  return process.env.FFMPEG_PATH ?? "ffmpeg";
}

export function getFfprobePath(): string {
  return process.env.FFPROBE_PATH ?? "ffprobe";
}

/** Run a CLI tool; resolves with stdout (utf8). Rejects on non-zero exit or abort. */
export function runCommand(
  bin: string,
  args: string[],
  opts?: RunCommandOpts,
): Promise<{ stdout: string; stderr: string }> {
  const ctx = commandAbortContext.getStore();
  const timeoutMs =
    opts?.timeoutMs ?? ctx?.timeoutMs ?? defaultCommandTimeoutMs();
  const signal = opts?.signal ?? ctx?.signal;
  const shouldAbort = opts?.shouldAbort ?? ctx?.shouldAbort;
  const cwd = opts?.cwd ?? ctx?.cwd;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new CommandAbortedError("signal"));
      return;
    }

    const child = spawn(bin, args, {
      cwd,
      env: process.env,
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    let timeoutTimer: ReturnType<typeof setTimeout> | undefined;

    const finish = (
      err?: Error,
      result?: { stdout: string; stderr: string },
    ) => {
      if (settled) return;
      settled = true;
      if (pollTimer) clearInterval(pollTimer);
      if (timeoutTimer) clearTimeout(timeoutTimer);
      signal?.removeEventListener("abort", onSignal);
      if (err) reject(err);
      else resolve(result!);
    };

    const abort = (reason: "timeout" | "cancelled" | "signal") => {
      killChild(child);
      finish(new CommandAbortedError(reason));
    };

    const onSignal = () => abort("signal");
    signal?.addEventListener("abort", onSignal, { once: true });

    timeoutTimer = setTimeout(() => abort("timeout"), timeoutMs);

    if (shouldAbort) {
      pollTimer = setInterval(() => {
        void shouldAbort()
          .then((yes) => {
            if (yes) abort("cancelled");
          })
          .catch(() => {
            /* ignore poll errors */
          });
      }, ABORT_POLL_MS);
    }

    child.stdout?.on("data", (d: Buffer) => {
      stdout += d.toString("utf8");
    });
    child.stderr?.on("data", (d: Buffer) => {
      stderr += d.toString("utf8");
    });
    child.on("error", (err) => finish(err));
    child.on("close", (code) => {
      if (settled) return;
      if (code === 0) finish(undefined, { stdout, stderr });
      else
        finish(
          new Error(
            `${bin} exited ${code}: ${stderr.slice(-2000) || stdout.slice(-2000)}`,
          ),
        );
    });
  });
}

export async function assertFfmpegAvailable(): Promise<void> {
  await runCommand(getFfmpegPath(), ["-hide_banner", "-version"], {
    timeoutMs: 30_000,
  });
  await runCommand(getFfprobePath(), ["-hide_banner", "-version"], {
    timeoutMs: 30_000,
  });
}
