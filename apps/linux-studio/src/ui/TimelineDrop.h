#pragma once

#include "ui/TimelineLane.h"

#include <cmath>

namespace vs {

enum class DropKind { Place, NewTrack, Magnet, Blocked };

struct DropPlan {
  DropKind kind = DropKind::Place;
  /// Destino de `resolveLane` (puede ser un id de pista que aún no existe).
  int trackId = 0;
  /// Pista existente bajo el puntero (para aplicar el drop/move).
  int aimTrack = 0;
  double start = 0;
  bool createdTrack = false;
};

/// Si se suelta *sobre* una pista bloqueada, se rechaza (aunque haya otra libre).
inline DropPlan planDrop(const TimelineInterval &incoming,
                         const QVector<TimelineInterval> &occupied,
                         const QVector<TimelineTrackRef> &tracks, const QString &type,
                         int preferredTrackId, int maxPerType, int nextTrackId) {
  DropPlan p;
  p.start = incoming.start;
  p.trackId = preferredTrackId;
  p.aimTrack = preferredTrackId;

  for (const TimelineTrackRef &t : tracks) {
    if (t.id != preferredTrackId)
      continue;
    if (t.locked) {
      p.kind = DropKind::Blocked;
      return p;
    }
    break;
  }

  const LaneResolve r =
      resolveLane(incoming, occupied, tracks, type, preferredTrackId, maxPerType, nextTrackId);
  if (r.trackId < 0) {
    p.kind = DropKind::Blocked;
    return p;
  }
  p.trackId = r.trackId;
  p.start = r.start;
  p.createdTrack = r.createdTrack;
  if (r.createdTrack)
    p.kind = DropKind::NewTrack;
  else if (std::fabs(r.start - incoming.start) > 1e-3)
    p.kind = DropKind::Magnet;
  else
    p.kind = DropKind::Place;
  return p;
}

/// Fila (0-based) donde quedaría una pista nueva tras insertar y ordenar.
inline int insertedTrackRow(const QVector<TimelineTrackRef> &tracks,
                            const TimelineTrackRef &added) {
  QVector<TimelineTrackRef> next = tracks;
  next.push_back(added);
  std::sort(next.begin(), next.end(), timelineTrackOrderLess<TimelineTrackRef>);
  for (int i = 0; i < next.size(); ++i) {
    if (next[i].id == added.id)
      return i;
  }
  return qMax(0, next.size() - 1);
}

inline QString dropPlanLabel(DropKind kind, bool fromLibrary) {
  switch (kind) {
  case DropKind::Place:
    return fromLibrary ? QStringLiteral("Soltar aquí") : QString();
  case DropKind::NewTrack:
    return QStringLiteral("→ nueva pista");
  case DropKind::Magnet:
    return QStringLiteral("Sin hueco (tope 6)");
  case DropKind::Blocked:
    return QStringLiteral("Pista bloqueada");
  }
  return {};
}

} // namespace vs
