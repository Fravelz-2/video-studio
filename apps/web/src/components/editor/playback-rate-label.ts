export function formatPlaybackRateLabel(rate: number): string {
  const rounded = Math.round(rate * 100) / 100;
  const text =
    Number.isInteger(rounded) || Math.abs(rounded - Math.round(rounded)) < 0.001
      ? String(Math.round(rounded))
      : String(rounded);
  return `${text}x`;
}
