#pragma once

#include "ui/TimelineTypes.h"

#include <QtGlobal>
#include <algorithm>
#include <cmath>

namespace vs {

inline QString easingId(const QString &raw) {
  if (raw == QLatin1String("easeIn") || raw == QLatin1String("easeOut") ||
      raw == QLatin1String("easeInOut") || raw == QLatin1String("hold") ||
      raw == QLatin1String("linear"))
    return raw;
  return QStringLiteral("linear");
}

/// Map u in [0,1] through easing. Hold returns 0 (stay on previous value until next key).
inline double applyEasing(double u, const QString &easing) {
  const double t = u < 0.0 ? 0.0 : (u > 1.0 ? 1.0 : u);
  if (easing == QLatin1String("hold"))
    return 0.0;
  if (easing == QLatin1String("easeIn"))
    return t * t;
  if (easing == QLatin1String("easeOut"))
    return 1.0 - (1.0 - t) * (1.0 - t);
  if (easing == QLatin1String("easeInOut")) {
    if (t < 0.5)
      return 2.0 * t * t;
    const double u2 = t - 1.0;
    return 1.0 - 2.0 * u2 * u2;
  }
  return t;
}

inline double interpolateNumber(double a, double b, double u, const QString &easing) {
  const double w = applyEasing(u, easing);
  return a + (b - a) * w;
}

inline double sampleTrack(const KeyframeTrack &track, double tLocal) {
  if (track.keys.isEmpty())
    return 0.0;
  QVector<Keyframe> keys = track.keys;
  std::sort(keys.begin(), keys.end(),
            [](const Keyframe &a, const Keyframe &b) { return a.t < b.t; });
  if (tLocal <= keys.first().t)
    return keys.first().value;
  if (tLocal >= keys.last().t)
    return keys.last().value;
  for (int i = 0; i + 1 < keys.size(); ++i) {
    const Keyframe &a = keys[i];
    const Keyframe &b = keys[i + 1];
    if (tLocal >= a.t && tLocal <= b.t) {
      const double span = b.t - a.t;
      const double u = span > 1e-9 ? (tLocal - a.t) / span : 1.0;
      return interpolateNumber(a.value, b.value, u, easingId(a.easing));
    }
  }
  return keys.last().value;
}

inline const KeyframeTrack *findTrack(const QVector<KeyframeTrack> &tracks, const QString &prop) {
  for (const KeyframeTrack &tr : tracks) {
    if (tr.property == prop)
      return &tr;
  }
  return nullptr;
}

inline KeyframeTrack *findTrackMut(QVector<KeyframeTrack> &tracks, const QString &prop) {
  for (KeyframeTrack &tr : tracks) {
    if (tr.property == prop)
      return &tr;
  }
  return nullptr;
}

inline double resolveProperty(const QVector<KeyframeTrack> &tracks, const QString &prop,
                              double tLocal, double base) {
  const KeyframeTrack *tr = findTrack(tracks, prop);
  if (!tr || tr->keys.isEmpty())
    return base;
  return sampleTrack(*tr, tLocal);
}

inline ClipTransform resolveTransform(const TimelineClip &c, double timelineT) {
  ClipTransform t = c.transform;
  const double local = timelineT - c.start;
  t.x = resolveProperty(c.keyframes, QStringLiteral("x"), local, t.x);
  t.y = resolveProperty(c.keyframes, QStringLiteral("y"), local, t.y);
  t.w = resolveProperty(c.keyframes, QStringLiteral("w"), local, t.w);
  t.h = resolveProperty(c.keyframes, QStringLiteral("h"), local, t.h);
  t.scale = resolveProperty(c.keyframes, QStringLiteral("scale"), local, t.scale);
  t.rotation = resolveProperty(c.keyframes, QStringLiteral("rotation"), local, t.rotation);
  t.opacity = resolveProperty(c.keyframes, QStringLiteral("opacity"), local, t.opacity);
  return t;
}

/// After trim: shift keys by -deltaStart, drop those outside [0, newDur].
inline void remapTrackOnTrim(KeyframeTrack &track, double deltaStart, double newDur) {
  QVector<Keyframe> kept;
  for (Keyframe k : track.keys) {
    k.t -= deltaStart;
    if (k.t < -1e-6 || k.t > newDur + 1e-6)
      continue;
    k.t = qBound(0.0, k.t, qMax(0.0, newDur));
    kept.push_back(k);
  }
  track.keys = kept;
}

inline void remapClipKeyframesOnTrim(TimelineClip &c, double deltaStart, double newDur) {
  for (KeyframeTrack &tr : c.keyframes)
    remapTrackOnTrim(tr, deltaStart, newDur);
}

inline void upsertKeyframe(KeyframeTrack &track, double tLocal, double value,
                           const QString &easing = QStringLiteral("linear")) {
  const double t = qMax(0.0, tLocal);
  for (Keyframe &k : track.keys) {
    if (qAbs(k.t - t) < 1e-3) {
      k.value = value;
      k.easing = easingId(easing);
      return;
    }
  }
  Keyframe k;
  k.t = t;
  k.value = value;
  k.easing = easingId(easing);
  track.keys.push_back(k);
}

} // namespace vs
