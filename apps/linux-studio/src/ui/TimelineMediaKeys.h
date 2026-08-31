#pragma once

#include "ui/TimelineMath.h"

#include <QFileInfo>
#include <QImage>
#include <QRect>
#include <QString>
#include <QVector>
#include <QtGlobal>

#include <cmath>

namespace vs::timeline {

constexpr int kFilmstripTileW = 80;
constexpr int kFilmstripTileH = 58;

/// Round to integer milliseconds so 1.0 and 1.0000001 share a cache key.
inline qint64 timeMs(double seconds) {
  if (!std::isfinite(seconds))
    return 0;
  return qRound(seconds * 1000.0);
}

/// One tile per 0.5 s of clip, independent of zoom. Paint draws tiles at native aspect.
inline int filmstripTileCount(double duration) {
  if (!std::isfinite(duration) || duration <= 0.0)
    return 1;
  return qBound(1, static_cast<int>(duration / 0.5), 24);
}

/// Destination width so a source tile fills `destH` without stretching.
inline int filmstripDestWidth(int srcW, int srcH, int destH) {
  if (srcW <= 0 || srcH <= 0 || destH <= 0)
    return qMax(1, destH);
  return qMax(1, (srcW * destH + srcH / 2) / srcH);
}

/// How many native-width slots fit in the clip (or window) pixel span.
inline int filmstripSlotCount(int clipW, int tileW) {
  if (clipW <= 0 || tileW <= 0)
    return 1;
  return qMax(1, (clipW + tileW - 1) / tileW);
}

/// Which decoded tile to paint in a native-width slot.
/// Repeat: always 0. Filmstrip: time-mapped; zoom-in repeats a sample, zoom-out subsamples.
inline int filmstripTileIndex(int slot, int slotCount, int uniqueCount, bool repeatFirst) {
  if (uniqueCount <= 0)
    return -1;
  if (repeatFirst)
    return 0;
  const int nSlots = qMax(1, slotCount);
  const int s = qBound(0, slot, nSlots - 1);
  return qBound(0, s * uniqueCount / nSlots, uniqueCount - 1);
}

constexpr double kWholeClipMaxSec = 30.0;
constexpr double kWindowPadSec = 2.0;
constexpr double kWindowQuantumSec = 0.5;

/// Decode with fps+tile only when each tile spans ≤ 2 s (short clip / zoomed-in window).
inline bool filmstripShouldSeek(double duration, int tileCount) {
  const int n = qMax(1, tileCount);
  if (!std::isfinite(duration) || duration <= 0.0)
    return false;
  return duration / double(n) > 2.0;
}

inline QVector<double> filmstripSeekTimes(double sourceIn, double duration, int tileCount) {
  QVector<double> times;
  const int n = qMax(1, tileCount);
  if (!std::isfinite(duration) || duration <= 0.0) {
    times.push_back(qMax(0.0, sourceIn));
    return times;
  }
  times.reserve(n);
  for (int i = 0; i < n; ++i) {
    const double u = (double(i) + 0.5) / double(n);
    times.push_back(sourceIn + u * duration);
  }
  return times;
}

struct PreviewWindow {
  double sourceIn = 0;
  double duration = 0;
};

inline bool previewWindowValid(const PreviewWindow &w) { return w.duration > 0.01; }

/// Short clips: whole clip. Long clips: the visible timeline range in source time.
inline PreviewWindow clipPreviewWindow(double clipStart, double clipDuration, double sourceIn,
                                       double speed, double viewT0, double viewT1) {
  PreviewWindow out;
  if (!std::isfinite(clipDuration) || clipDuration <= 0.0)
    return out;
  if (!std::isfinite(viewT0) || !std::isfinite(viewT1) || viewT1 <= viewT0)
    return out;
  const double clipEnd = clipStart + clipDuration;
  if (clipEnd <= viewT0 || clipStart >= viewT1)
    return out;

  if (clipDuration <= kWholeClipMaxSec) {
    out.sourceIn = sourceIn;
    out.duration = vs::sourceSpanForTimeline(clipDuration, speed);
    return out;
  }

  const double vis0 = qMax(clipStart, viewT0 - kWindowPadSec);
  const double vis1 = qMin(clipEnd, viewT1 + kWindowPadSec);
  double src0 = vs::sourceFromTimeline(clipStart, sourceIn, vis0, speed);
  double src1 = vs::sourceFromTimeline(clipStart, sourceIn, vis1, speed);
  if (src1 < src0) {
    const double tmp = src0;
    src0 = src1;
    src1 = tmp;
  }
  src0 = std::floor(src0 / kWindowQuantumSec) * kWindowQuantumSec;
  src1 = std::ceil(src1 / kWindowQuantumSec) * kWindowQuantumSec;
  if (src1 <= src0)
    src1 = src0 + kWindowQuantumSec;
  out.sourceIn = src0;
  out.duration = src1 - src0;
  return out;
}

inline QString filmBaseKey(const QString &path, double sourceIn, double duration) {
  return QStringLiteral("%1|%2|%3").arg(path).arg(timeMs(sourceIn)).arg(timeMs(duration));
}

/// Studio edit proxies live under data_root/proxies and include AAC audio.
inline bool isStudioProxyPath(const QString &path) {
  return path.contains(QLatin1String("/proxies/"));
}

/// Prefer the preview/proxy path (same as mpv scrub) when the file is on disk.
inline QString clipDecodePath(const QString &path, const QString &masterPath) {
  if (!path.isEmpty() && QFileInfo::exists(path))
    return path;
  if (!masterPath.isEmpty() && QFileInfo::exists(masterPath))
    return masterPath;
  return path;
}

/// Waveform: studio proxies have audio; capture/other preview files often do not.
inline QString clipWaveformPath(const QString &path, const QString &masterPath) {
  if (isStudioProxyPath(path) && QFileInfo::exists(path))
    return path;
  if (!masterPath.isEmpty() && QFileInfo::exists(masterPath))
    return masterPath;
  if (!path.isEmpty() && QFileInfo::exists(path))
    return path;
  return path;
}

/// Masters ≥ 500 MiB must not occupy the media worker for up to 120 s.
inline constexpr qint64 kLargeWaveBytes = 500LL * 1024 * 1024;
inline constexpr qint64 kLargeWaveTimeoutMs = 8000;
/// Seek + decode a short visible window, even from a multi-GB master.
inline constexpr qint64 kWindowedWaveTimeoutMs = 20000;

/// Decode loud enough to keep music peaks. 200 Hz low-passed almost all of them away.
constexpr int kWaveSampleRate = 8000;
constexpr int kWaveBucketsPerSec = 100;
/// Disk cache generation; bump when the decoder rate or packing changes.
constexpr int kWavePeaksVersion = 2;

inline int waveSamplesPerBucket() { return kWaveSampleRate / kWaveBucketsPerSec; }

inline int waveColumnStep(int clipWPx) {
  Q_UNUSED(clipWPx);
  return 1;
}

/// Stretch min/max so a quiet file still fills the clip body.
inline void normalizeWavePeaks(QVector<qint8> *peaks) {
  if (!peaks || peaks->isEmpty())
    return;
  int peak = 0;
  for (qint8 sample : *peaks)
    peak = qMax(peak, qAbs(int(sample)));
  if (peak <= 0 || peak >= 127)
    return;
  for (qint8 &sample : *peaks)
    sample = static_cast<qint8>(qBound(-127, int(sample) * 127 / peak, 127));
}

struct WaveEnvelopePoint {
  int x = 0;
  int y = 0;
};

inline int wavePeakPairIndex(int pairs, bool windowed, double u, int i0, int i1) {
  if (pairs <= 1)
    return 0;
  if (windowed)
    return qBound(0, int(u * (pairs - 1)), pairs - 1);
  return qMin(i0 + int(qBound(0.0, u, 1.0) * (i1 - i0)), pairs - 1);
}

/// Pair range inside a file-wide peak array for a clip's source in/out.
inline void waveSourcePairRange(double sourceIn, double sourceSpan, double mediaDuration, int pairs,
                                int *i0, int *i1) {
  if (!i0 || !i1)
    return;
  *i0 = 0;
  *i1 = qMax(0, pairs - 1);
  if (pairs < 2)
    return;
  const double span = (std::isfinite(sourceSpan) && sourceSpan > 0.0) ? sourceSpan : 0.0;
  double dur = mediaDuration;
  if (!std::isfinite(dur) || dur <= 0.05)
    dur = span > 0.05 ? span : 1.0;
  *i0 = qBound(0, int(sourceIn / dur * pairs), pairs - 1);
  *i1 = qBound(*i0 + 1, int((sourceIn + span) / dur * pairs), pairs - 1);
}

/// Closed min/max envelope (top L→R, bottom R→L) in clip pixels.
inline QVector<WaveEnvelopePoint> waveEnvelope(const QVector<qint8> &pk, int x0, int x1,
                                               int waveLeft, int clipW, int mid, int amp,
                                               bool windowed, int i0, int i1) {
  QVector<WaveEnvelopePoint> out;
  const int pairs = pk.size() / 2;
  if (pairs < 2 || x1 <= x0 || clipW <= 0 || amp <= 0)
    return out;
  out.reserve((x1 - x0) * 2);
  for (int xpx = x0; xpx < x1; ++xpx) {
    const double u = double(xpx - waveLeft) / double(clipW);
    const int idx = wavePeakPairIndex(pairs, windowed, u, i0, i1);
    const int hi = pk.at(idx * 2 + 1);
    out.push_back({xpx, mid - hi * amp / 127});
  }
  for (int xpx = x1 - 1; xpx >= x0; --xpx) {
    const double u = double(xpx - waveLeft) / double(clipW);
    const int idx = wavePeakPairIndex(pairs, windowed, u, i0, i1);
    const int lo = pk.at(idx * 2);
    out.push_back({xpx, mid - lo * amp / 127});
  }
  return out;
}

inline qint64 waveformTimeoutMs(qint64 fileBytes, qint64 probedMs, double windowSec = 0) {
  if (std::isfinite(windowSec) && windowSec > 0.05 && windowSec <= 32.0)
    return kWindowedWaveTimeoutMs;
  const qint64 fallback = probedMs > 0 ? probedMs : 15000;
  if (fileBytes >= kLargeWaveBytes)
    return qMin(fallback, kLargeWaveTimeoutMs);
  return fallback;
}

inline QVector<QImage> sliceFilmstripSprite(const QString &spritePath, int tileCount) {
  const QImage sprite(spritePath);
  if (sprite.isNull() || sprite.height() <= 0)
    return {};
  const int columns = qMin(qMax(1, tileCount), sprite.width() / kFilmstripTileW);
  if (columns <= 0)
    return {};
  QVector<QImage> tiles;
  tiles.reserve(columns);
  for (int i = 0; i < columns; ++i)
    tiles.push_back(sprite.copy(QRect(i * kFilmstripTileW, 0, kFilmstripTileW, sprite.height())));
  return tiles;
}

} // namespace vs::timeline
