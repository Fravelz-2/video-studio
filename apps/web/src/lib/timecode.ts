/** Format seconds as HH:MM:SS:FF at project fps. */
export function formatTimecode(seconds: number, fps: number): string {
  const f = Math.max(1, Math.round(fps) || 30);
  const safeSec = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const totalFrames = Math.floor(safeSec * f + 1e-9);
  const ff = totalFrames % f;
  const totalSec = Math.floor(totalFrames / f);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}:${pad(ff)}`;
}

/**
 * Parse flexible timecode into seconds.
 * Accepts HH:MM:SS:FF, MM:SS:FF, SS:FF, or a bare seconds number.
 * Separators: `:` `;` `,` `.` (last segment = frames when 2–4 parts).
 */
export function parseTimecode(input: string, fps: number): number | null {
  const f = Math.max(1, Math.round(fps) || 30);
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Bare seconds (optional fraction) must be handled before turning `.` into `:`,
  // otherwise "12.5" becomes SS:FF (12s + 5 frames) instead of 12.5 seconds.
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < 0) return null;
    return n;
  }

  const cleaned = trimmed.replace(/[;,.]/g, ":");
  const parts = cleaned.split(":").map((p) => p.trim());
  if (parts.some((p) => p === "" || !/^\d+(\.\d+)?$/.test(p))) return null;

  const nums = parts.map(Number);
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;

  let hh = 0;
  let mm = 0;
  let ss = 0;
  let ff = 0;

  if (nums.length === 1) {
    return Math.max(0, nums[0]!);
  }
  if (nums.length === 2) {
    ss = Math.floor(nums[0]!);
    ff = Math.floor(nums[1]!);
  } else if (nums.length === 3) {
    mm = Math.floor(nums[0]!);
    ss = Math.floor(nums[1]!);
    ff = Math.floor(nums[2]!);
  } else if (nums.length === 4) {
    hh = Math.floor(nums[0]!);
    mm = Math.floor(nums[1]!);
    ss = Math.floor(nums[2]!);
    ff = Math.floor(nums[3]!);
  } else {
    return null;
  }

  if (mm >= 60 || ss >= 60) return null;
  ff = Math.min(Math.max(0, ff), f - 1);
  return hh * 3600 + mm * 60 + ss + ff / f;
}
