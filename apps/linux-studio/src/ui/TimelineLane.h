#pragma once

#include <QSet>
#include <QString>
#include <QVector>
#include <QtGlobal>

#include <algorithm>
#include <cmath>
#include <limits>

struct TimelineInterval {
  QString id;
  int track = 0;
  double start = 0;
  double duration = 1;
};

struct TimelineTrackRef {
  int id = 0;
  QString type = QStringLiteral("video");
  bool locked = false;
};

struct LaneResolve {
  int trackId = 0;
  bool createdTrack = false;
  double start = 0;
};

inline bool timelineIntervalsOverlap(const TimelineInterval &a, const TimelineInterval &b,
                                     double eps = 1e-3) {
  if (a.track != b.track)
    return false;
  const double a1 = a.start + a.duration;
  const double b1 = b.start + b.duration;
  return a.start + eps < b1 && b.start + eps < a1;
}

inline int countTracksOfType(const QVector<TimelineTrackRef> &tracks, const QString &type) {
  int n = 0;
  for (const TimelineTrackRef &t : tracks) {
    if (t.type == type)
      ++n;
  }
  return n;
}

inline bool trackFreeFor(const TimelineInterval &incoming, const QVector<TimelineInterval> &occupied,
                         int trackId) {
  TimelineInterval probe = incoming;
  probe.track = trackId;
  for (const TimelineInterval &o : occupied) {
    if (!incoming.id.isEmpty() && o.id == incoming.id)
      continue;
    if (timelineIntervalsOverlap(probe, o))
      return false;
  }
  return true;
}

inline double magnetStartOnTrack(const TimelineInterval &incoming,
                                 const QVector<TimelineInterval> &occupied, int trackId) {
  QVector<TimelineInterval> onTrack;
  for (const TimelineInterval &o : occupied) {
    if (!incoming.id.isEmpty() && o.id == incoming.id)
      continue;
    if (o.track != trackId)
      continue;
    onTrack.push_back(o);
  }
  std::sort(onTrack.begin(), onTrack.end(),
            [](const TimelineInterval &a, const TimelineInterval &b) {
              return a.start < b.start;
            });

  QVector<double> candidates{incoming.start};
  for (const TimelineInterval &o : onTrack) {
    candidates.push_back(o.start + o.duration);
    const double before = o.start - incoming.duration;
    if (before >= 0)
      candidates.push_back(before);
  }

  double best = incoming.start;
  double bestDistance = std::numeric_limits<double>::infinity();
  for (const double candidate : candidates) {
    TimelineInterval probe = incoming;
    probe.track = trackId;
    probe.start = candidate;
    bool valid = true;
    for (const TimelineInterval &o : onTrack) {
      if (timelineIntervalsOverlap(probe, o)) {
        valid = false;
        break;
      }
    }
    if (!valid)
      continue;

    const double distance = std::fabs(candidate - incoming.start);
    if (distance < bestDistance - 1e-9 ||
        (std::fabs(distance - bestDistance) <= 1e-9 && candidate > best)) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

/// Pista de secuencia efectiva: 0 si hay clips ahí (programa/export); si no, primera
/// pista video con clips (orden de tracks); si no hay vídeo, 0.
inline int sequenceTrackId(const QVector<TimelineInterval> &clips,
                           const QVector<TimelineTrackRef> &tracks) {
  for (const TimelineInterval &c : clips) {
    if (c.track == 0)
      return 0;
  }
  for (const TimelineTrackRef &t : tracks) {
    if (t.type != QLatin1String("video"))
      continue;
    for (const TimelineInterval &c : clips) {
      if (c.track == t.id)
        return t.id;
    }
  }
  return 0;
}

inline LaneResolve resolveLane(const TimelineInterval &incoming,
                               const QVector<TimelineInterval> &occupied,
                               const QVector<TimelineTrackRef> &tracks, const QString &type,
                               int preferredTrackId, int maxPerType, int nextTrackId) {
  LaneResolve r;
  r.start = incoming.start;
  r.trackId = preferredTrackId;
  bool preferredLocked = false;
  int fallbackTrackId = -1;
  for (const TimelineTrackRef &t : tracks) {
    if (t.type != type)
      continue;
    if (!t.locked && fallbackTrackId < 0)
      fallbackTrackId = t.id;
    if (t.id == preferredTrackId)
      preferredLocked = t.locked;
  }
  if (!preferredLocked && trackFreeFor(incoming, occupied, preferredTrackId))
    return r;
  for (const TimelineTrackRef &t : tracks) {
    if (t.type != type || t.id == preferredTrackId || t.locked)
      continue;
    if (trackFreeFor(incoming, occupied, t.id)) {
      r.trackId = t.id;
      return r;
    }
  }
  if (countTracksOfType(tracks, type) < maxPerType) {
    r.trackId = nextTrackId;
    r.createdTrack = true;
    return r;
  }
  r.trackId = fallbackTrackId;
  if (fallbackTrackId >= 0)
    r.start = magnetStartOnTrack(incoming, occupied, fallbackTrackId);
  return r;
}

inline double clampTrimToNeighbors(TimelineInterval *clip,
                                   const QVector<TimelineInterval> &occupied) {
  if (!clip)
    return 0;
  constexpr double eps = 1e-3;
  constexpr double minDuration = 0.05;
  const double originalStart = clip->start;
  const double originalEnd = originalStart + clip->duration;
  double left = -std::numeric_limits<double>::infinity();
  double right = std::numeric_limits<double>::infinity();

  for (const TimelineInterval &o : occupied) {
    if (o.id == clip->id || o.track != clip->track)
      continue;
    const double oEnd = o.start + o.duration;
    if (oEnd <= originalStart + eps) {
      left = qMax(left, oEnd);
    } else if (o.start >= originalEnd - eps) {
      right = qMin(right, o.start);
    } else if (o.start < originalStart) {
      left = qMax(left, oEnd);
    } else {
      right = qMin(right, o.start);
    }
  }

  const bool hasLeft = std::isfinite(left);
  const bool hasRight = std::isfinite(right);
  const double newStart = hasLeft ? qMax(originalStart, left) : originalStart;
  double newEnd = hasRight ? qMin(originalEnd, right) : originalEnd;
  newEnd = qMax(newStart, newEnd);

  if (newEnd - newStart < minDuration) {
    const double minimumEnd = newStart + minDuration;
    const bool clearsRight = !hasRight || minimumEnd <= right + eps;
    const bool preservesOriginalEnd = minimumEnd <= originalEnd + eps;
    if (clearsRight && preservesOriginalEnd)
      newEnd = minimumEnd;
  }

  clip->start = newStart;
  clip->duration = newEnd - newStart;
  return newStart - originalStart;
}

/// Remove ids without shifting later clips (lift / extract gap).
inline QVector<TimelineInterval> liftRemoveIds(const QVector<TimelineInterval> &clips,
                                               const QSet<QString> &ids) {
  QVector<TimelineInterval> next;
  next.reserve(clips.size());
  for (const TimelineInterval &c : clips) {
    if (!ids.contains(c.id))
      next.push_back(c);
  }
  return next;
}

