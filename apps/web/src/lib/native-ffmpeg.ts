/** Native FFmpeg is not available on Vercel serverless. */
export function isVercelRuntime(): boolean {
  return Boolean(process.env.VERCEL);
}

export const NATIVE_FFMPEG_UNAVAILABLE =
  "FFmpeg nativo solo está en el worker o en local. En Vercel no se generan filmstrips ni posters con FFmpeg.";

export function nativeFfmpegUnavailableResponse(): {
  error: string;
  status: 501;
} {
  return { error: NATIVE_FFMPEG_UNAVAILABLE, status: 501 };
}
