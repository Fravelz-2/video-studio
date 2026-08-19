#pragma once

#include <QString>
#include <QVector>
#include <QtGlobal>

struct TimelineInterval {
  QString id;
  int track = 0;
  double start = 0;
  double duration = 1;
};

struct TimelineTrackRef {
  int id = 0;
  QString type = QStringLiteral("video");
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
  double magnet = incoming.start;
  for (const TimelineInterval &o : occupied) {
    if (!incoming.id.isEmpty() && o.id == incoming.id)
      continue;
    if (o.track != trackId)
      continue;
    TimelineInterval probe = incoming;
    probe.track = trackId;
    probe.start = magnet;
    if (timelineIntervalsOverlap(probe, o))
      magnet = qMax(magnet, o.start + o.duration);
  }
  return magnet;
}

inline LaneResolve resolveLane(const TimelineInterval &incoming,
                               const QVector<TimelineInterval> &occupied,
                               const QVector<TimelineTrackRef> &tracks, const QString &type,
                               int preferredTrackId, int maxPerType, int nextTrackId) {
  LaneResolve r;
  r.start = incoming.start;
  r.trackId = preferredTrackId;
  if (trackFreeFor(incoming, occupied, preferredTrackId))
    return r;
  for (const TimelineTrackRef &t : tracks) {
    if (t.type != type || t.id == preferredTrackId)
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
  r.trackId = preferredTrackId;
  r.start = magnetStartOnTrack(incoming, occupied, preferredTrackId);
  return r;
}

inline void clampTrimToNeighbors(TimelineInterval *clip, const QVector<TimelineInterval> &occupied) {
  if (!clip)
    return;
  const double end = clip->start + clip->duration;
  for (const TimelineInterval &o : occupied) {
    if (o.id == clip->id || o.track != clip->track)
      continue;
    const double oEnd = o.start + o.duration;
    if (oEnd <= clip->start + 1e-3 && oEnd > clip->start - clip->duration)
      clip->start = qMax(clip->start, oEnd);
    if (o.start >= clip->start - 1e-3 && o.start < end)
      clip->duration = qMin(clip->duration, qMax(0.05, o.start - clip->start));
  }
}

