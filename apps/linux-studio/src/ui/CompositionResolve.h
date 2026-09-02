#pragma once

#include "ui/EffectCatalog.h"
#include "ui/KeyframeMath.h"
#include "ui/TimelineTypes.h"

#include <QVector>
#include <QtGlobal>
#include <algorithm>

namespace vs {

struct ResolvedLayer {
  QString clipId;
  QString path;
  double sourceTime = 0;
  ClipTransform transform;
  QVector<ClipFilter> filters;
  double opacity = 1.0;
};

struct ResolvedFrame {
  QVector<ResolvedLayer> video; // bottom → top, at most 6 video layers
  QString transitionId;
  double transitionMix = 0; // 0 = only outgoing, 1 = only incoming
  QVector<CanvasElement> canvas;
};

inline bool trackIsVideo(const QVector<TimelineTrack> &tracks, int trackId) {
  for (const TimelineTrack &tr : tracks) {
    if (tr.id == trackId)
      return tr.type == QLatin1String("video") && !tr.muted;
  }
  return trackId == 0;
}

/// Layers at timeline time `t`. Track 0 is the base; extra video tracks overlay.
inline ResolvedFrame resolveAt(double t, const QVector<TimelineClip> &clips,
                               const QVector<TimelineTrack> &tracks,
                               const QVector<CanvasElement> &canvas) {
  ResolvedFrame out;
  out.canvas = canvas;

  const TimelineClip *base = nullptr;
  const TimelineClip *incoming = nullptr;
  double mix = 0;
  QString transId;

  const TimelineClip *prevOn0 = nullptr;
  for (const TimelineClip &c : clips) {
    if (!trackIsVideo(tracks, c.track) || c.track != 0)
      continue;
    if (c.start + c.duration <= t + 1e-6) {
      if (!prevOn0 || c.start > prevOn0->start)
        prevOn0 = &c;
    }
    if (t + 1e-6 >= c.start && t <= c.start + c.duration + 1e-6) {
      if (!base || c.start > base->start)
        base = &c;
    }
  }

  // Peek incoming during outgoing transition window.
  if (prevOn0 && (base == nullptr || base->id != prevOn0->id)) {
    const QString tid = outgoingTransitionId(*prevOn0);
    const double dur = outgoingTransitionDuration(*prevOn0);
    if (!tid.isEmpty() && dur > 1e-6) {
      const double windowStart = prevOn0->start + prevOn0->duration - dur;
      if (t + 1e-6 >= windowStart && t <= prevOn0->start + prevOn0->duration + dur + 1e-6) {
        transId = tid;
        const double u = (t - windowStart) / dur;
        mix = u < 0 ? 0 : (u > 1 ? 1 : u);
        incoming = base;
        base = prevOn0;
      }
    }
  } else if (base) {
    const QString tid = outgoingTransitionId(*base);
    const double dur = outgoingTransitionDuration(*base);
    if (!tid.isEmpty() && dur > 1e-6) {
      const double timeToEnd = base->start + base->duration - t;
      if (timeToEnd <= dur) {
        transId = tid;
        mix = 1.0 - (timeToEnd / dur);
        if (mix < 0)
          mix = 0;
        if (mix > 1)
          mix = 1;
        // Next clip on same track.
        const TimelineClip *next = nullptr;
        for (const TimelineClip &c : clips) {
          if (c.track != base->track || c.id == base->id)
            continue;
          if (c.start + 1e-3 >= base->start + base->duration - dur) {
            if (!next || c.start < next->start)
              next = &c;
          }
        }
        incoming = next;
      }
    }
  }

  auto pushClip = [&](const TimelineClip *c, double opacity) {
    if (!c || out.video.size() >= 6)
      return;
    ResolvedLayer layer;
    layer.clipId = c->id;
    layer.path = c->path.isEmpty() ? c->masterPath : c->path;
    const double speed = c->speed > 0.01 ? c->speed : 1.0;
    layer.sourceTime = c->sourceIn + qMax(0.0, t - c->start) * speed;
    layer.transform = resolveTransform(*c, t);
    layer.filters = c->filters;
    layer.opacity = opacity * qBound(0.0, layer.transform.opacity, 1.0);
    out.video.push_back(layer);
  };

  if (base && incoming && !transId.isEmpty()) {
    pushClip(base, 1.0 - mix);
    pushClip(incoming, mix);
    out.transitionId = transId;
    out.transitionMix = mix;
  } else if (base) {
    pushClip(base, 1.0);
  }

  QVector<const TimelineClip *> extras;
  for (const TimelineClip &c : clips) {
    if (!trackIsVideo(tracks, c.track) || c.track == 0)
      continue;
    if (t + 1e-3 < c.start || t > c.start + c.duration + 1e-3)
      continue;
    extras.push_back(&c);
  }
  std::sort(extras.begin(), extras.end(), [](const TimelineClip *a, const TimelineClip *b) {
    if (a->track != b->track)
      return a->track < b->track;
    return a->start < b->start;
  });
  for (const TimelineClip *c : extras)
    pushClip(c, 1.0);

  return out;
}

/// Sequence preview: mpv already plays the live program clip (identity or
/// scaled via `clipTransformVf`). When there is no xfade, the compositor must not
/// cover that picture with filmstrip tiles (PiP extras still paint).
inline bool sequenceLiveBaseFromPlayer(const ResolvedFrame &frame) {
  return frame.transitionId.isEmpty() && !frame.video.isEmpty();
}

inline bool clipCoversTimeline(const TimelineClip &c, double t) {
  return t >= c.start && t < c.start + c.duration;
}

/// Recortes consecutivos dejan 1–2 frames de hueco; el programa no debe caer
/// a la cama de audio (preview negro y cabezal trabado).
inline double sequenceProgramHoldSeconds() { return 0.15; }

/// 0 si `t` cubre el clip; distancia al `start` si aún no entra; enorme si ya
/// lo dejó. Agarrar el recorte anterior congelaba el play en cada corte.
inline double clipProgramDistance(const TimelineClip &c, double t) {
  const double end = c.start + c.duration;
  if (t >= c.start && t < end)
    return 0.0;
  if (t < c.start)
    return c.start - t;
  return 1e9;
}

inline bool timelineHasVideoClip(const QVector<TimelineClip> &clips,
                                 const QVector<TimelineTrack> &tracks) {
  for (const TimelineClip &c : clips) {
    if (trackIsVideo(tracks, c.track))
      return true;
  }
  return false;
}

inline double nextProgramClipStart(double t, const QVector<TimelineClip> &clips,
                                   const QVector<TimelineTrack> &tracks) {
  double best = -1.0;
  for (const TimelineClip &c : clips) {
    if (!trackIsVideo(tracks, c.track))
      continue;
    if (c.start <= t)
      continue;
    if (best < 0.0 || c.start < best)
      best = c.start;
  }
  return best;
}

/// Clip de programa en el preview: el vídeo a pantalla completa más alto (V2
/// cubre V1). Un PiP no sustituye la capa de debajo. Vacío = hueco.
inline QString previewProgramClipId(double t, const QVector<TimelineClip> &clips,
                                    const QVector<TimelineTrack> &tracks) {
  QVector<int> ids;
  for (const TimelineTrack &tr : tracks) {
    if (tr.type == QLatin1String("video") && !tr.muted)
      ids.push_back(tr.id);
  }
  std::sort(ids.begin(), ids.end(), [](int a, int b) { return a > b; });

  const double hold = sequenceProgramHoldSeconds();
  QString topmost;
  for (int tid : ids) {
    const TimelineClip *hit = nullptr;
    double best = hold;
    for (const TimelineClip &c : clips) {
      if (c.track != tid)
        continue;
      const double d = clipProgramDistance(c, t);
      if (d > hold)
        continue;
      if (!hit || d < best - 1e-9 || (d <= best + 1e-9 && c.start > hit->start)) {
        hit = &c;
        best = d;
      }
    }
    if (!hit)
      continue;
    if (topmost.isEmpty())
      topmost = hit->id;
    if (clipTransformIdentity(hit->transform))
      return hit->id;
  }
  return topmost;
}

inline bool previewHasVideoGap(double t, const QVector<TimelineClip> &clips,
                               const QVector<TimelineTrack> &tracks) {
  return previewProgramClipId(t, clips, tracks).isEmpty();
}

/// Índice de la capa que reproduce libmpv (última a pantalla completa; si solo
/// hay PiP, la de abajo). -1 si no hay vídeo.
inline int previewLiveLayerIndex(const ResolvedFrame &frame) {
  int live = -1;
  for (int i = 0; i < frame.video.size(); ++i) {
    if (clipTransformIdentity(frame.video[i].transform))
      live = i;
  }
  if (live < 0 && !frame.video.isEmpty())
    live = 0;
  return live;
}

/// Primer índice que pinta el compositor. Salta la capa live de mpv.
inline int compositorPaintStartIndex(bool liveBase, const ResolvedFrame &frame) {
  if (liveBase && sequenceLiveBaseFromPlayer(frame)) {
    const int live = previewLiveLayerIndex(frame);
    return live < 0 ? 0 : live + 1;
  }
  return 0;
}

} // namespace vs
