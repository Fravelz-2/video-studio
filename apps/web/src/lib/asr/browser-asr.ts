"use client";

import { mediaApiUrl } from "@/lib/media-url";
import { chunksToWords, type AsrWord } from "./chunks-to-words";
import type { WhisperRequest, WhisperResponse } from "./whisper.worker";

const WHISPER_SAMPLE_RATE = 16_000;

const LANGUAGE_NAMES: Record<string, string> = {
  es: "spanish",
  en: "english",
};

async function decodeToMono16k(data: ArrayBuffer): Promise<Float32Array> {
  const ctx = new AudioContext({ sampleRate: WHISPER_SAMPLE_RATE });
  try {
    const decoded = await ctx.decodeAudioData(data);
    if (decoded.numberOfChannels === 1) return decoded.getChannelData(0);
    const mono = new Float32Array(decoded.length);
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      const channel = decoded.getChannelData(c);
      for (let i = 0; i < mono.length; i++) {
        mono[i]! += channel[i]! / decoded.numberOfChannels;
      }
    }
    return mono;
  } finally {
    void ctx.close();
  }
}

/** Transcribe an uploaded asset with Whisper running in a Web Worker. */
export async function transcribeInBrowser(opts: {
  assetId: string;
  language: string;
  signal?: AbortSignal;
  onProgress?: (msg: string) => void;
}): Promise<AsrWord[]> {
  opts.onProgress?.("Leyendo audio…");
  const res = await fetch(mediaApiUrl(opts.assetId), { signal: opts.signal });
  if (!res.ok) throw new Error(`No se pudo leer el medio (${res.status})`);
  const audio = await decodeToMono16k(await res.arrayBuffer());

  const worker = new Worker(new URL("./whisper.worker.ts", import.meta.url), {
    type: "module",
  });
  try {
    const chunks = await new Promise<WhisperResponse & { type: "done" }>(
      (resolve, reject) => {
        const abort = () => reject(new DOMException("Aborted", "AbortError"));
        if (opts.signal?.aborted) return abort();
        opts.signal?.addEventListener("abort", abort, { once: true });
        worker.onerror = (e) => reject(new Error(e.message || "Error en Whisper"));
        worker.onmessage = (e: MessageEvent<WhisperResponse>) => {
          const msg = e.data;
          if (msg.type === "progress") opts.onProgress?.(msg.message);
          else if (msg.type === "error") reject(new Error(msg.error));
          else resolve(msg);
        };
        const request: WhisperRequest = {
          audio,
          language: LANGUAGE_NAMES[opts.language] ?? null,
        };
        worker.postMessage(request, [audio.buffer]);
      },
    );
    const words = chunksToWords(chunks.chunks);
    if (!words.length) throw new Error("No se detectó voz en el audio");
    return words;
  } finally {
    worker.terminate();
  }
}
