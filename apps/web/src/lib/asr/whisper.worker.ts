/// <reference lib="webworker" />
import { pipeline } from "@huggingface/transformers";
import type { AsrChunk } from "./chunks-to-words";

/** Multilingual, ~80 MB quantized; cached by the browser after the first run. */
const MODEL_ID = "onnx-community/whisper-base";

export type WhisperRequest = {
  audio: Float32Array;
  /** Whisper language name ("spanish", "english") or null to auto-detect. */
  language: string | null;
};

export type WhisperResponse =
  | { type: "progress"; message: string; percent: number | null }
  | { type: "done"; chunks: AsrChunk[] }
  | { type: "error"; error: string };

type AsrFn = (
  audio: Float32Array,
  options: Record<string, unknown>,
) => Promise<{ text: string; chunks?: AsrChunk[] }>;

const scope = self as unknown as DedicatedWorkerGlobalScope;
let asr: Promise<AsrFn> | null = null;

function post(message: WhisperResponse) {
  scope.postMessage(message);
}

function reportDownload(info: { status: string; progress?: number }) {
  if (info.status === "progress" && info.progress != null) {
    post({
      type: "progress",
      message: `Descargando modelo… ${Math.round(info.progress)}%`,
      percent: info.progress,
    });
  }
}

async function hasWebGpu(): Promise<boolean> {
  const gpu = (navigator as Navigator & {
    gpu?: { requestAdapter(): Promise<unknown> };
  }).gpu;
  try {
    return Boolean(await gpu?.requestAdapter());
  } catch {
    return false;
  }
}

function createAsr(webgpu: boolean): Promise<AsrFn> {
  return pipeline("automatic-speech-recognition", MODEL_ID, {
    device: webgpu ? "webgpu" : "wasm",
    dtype: webgpu ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
    progress_callback: reportDownload,
  }) as unknown as Promise<AsrFn>;
}

function loadAsr(): Promise<AsrFn> {
  asr ??= (async () => {
    if (await hasWebGpu()) {
      try {
        return await createAsr(true);
      } catch {
        // Some drivers expose an adapter but fail to build the session.
      }
    }
    return createAsr(false);
  })().catch((err: unknown) => {
    asr = null;
    throw err;
  });
  return asr;
}

scope.onmessage = async (event: MessageEvent<WhisperRequest>) => {
  try {
    const transcribe = await loadAsr();
    post({ type: "progress", message: "Transcribiendo…", percent: null });
    const output = await transcribe(event.data.audio, {
      language: event.data.language,
      task: "transcribe",
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    post({ type: "done", chunks: output.chunks ?? [] });
  } catch (err) {
    post({
      type: "error",
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
