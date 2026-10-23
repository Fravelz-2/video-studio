/**
 * FFmpeg filter_complex for bed music with sidechain ducking under voice.
 * Input 0 = program (voice+video), input 1 = looped music.
 */
export function buildBedMusicDuckFilter(
  musicVolume = 0.14,
  opts: {
    threshold?: number;
    ratio?: number;
    attack?: number;
    release?: number;
  } = {},
): string {
  const vol = Math.min(1, Math.max(0.01, musicVolume));
  const threshold = opts.threshold ?? 0.03;
  const ratio = opts.ratio ?? 7;
  const attack = opts.attack ?? 40;
  const release = opts.release ?? 350;
  return [
    `[1:a]volume=${vol}[bg]`,
    `[0:a]asplit=2[voice][sc]`,
    `[bg][sc]sidechaincompress=threshold=${threshold}:ratio=${ratio}:attack=${attack}:release=${release}:makeup=1[ducked]`,
    `[voice][ducked]amix=inputs=2:duration=first:dropout_transition=2[a]`,
  ].join(";");
}
