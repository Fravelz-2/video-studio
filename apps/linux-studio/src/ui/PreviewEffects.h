#pragma once

#include "ui/EffectCatalog.h"
#include "ui/TimelineLane.h"
#include "ui/TimelineMath.h"
#include "ui/TimelineTypes.h"

#include <QString>
#include <QStringList>
#include <QVector>
#include <QtGlobal>

namespace vs {

/// Matches studio-engine `composite::XFADE_SECS`.
inline constexpr double kXfadeSecs = kDefaultTransitionDur;

/// First matching transition id on the outgoing clip, or empty for hard cut.
inline QString outgoingTransitionId(const QStringList &effects) {
  for (const QString &e : effects) {
    if (isTransitionId(e))
      return e;
  }
  return {};
}

/// Opacity of the outgoing clip during the last `fadeSecs` of its timeline span.
/// 1 outside the window; linear to 0 at the end.
inline double transitionOutAlpha(double timeToEnd, double fadeSecs = kXfadeSecs) {
  const double d = fadeSecs > 1e-6 ? fadeSecs : kXfadeSecs;
  if (timeToEnd >= d)
    return 1.0;
  if (timeToEnd <= 0.0)
    return 0.0;
  return timeToEnd / d;
}

/// Title opacity matching export `canvas_text_vf_ex` over concat/span duration.
inline double titleAnimAlpha(double t, double totalDur, bool animIn, bool animOut,
                             double fadeSecs = kXfadeSecs) {
  if (!animIn && !animOut)
    return 1.0;
  const double fade = fadeSecs > 1e-6 ? fadeSecs : kXfadeSecs;
  t = clamp(t, 0.0, totalDur > 0.0 ? totalDur : t);
  if (animIn && animOut && totalDur > fade * 2.0) {
    if (t < fade)
      return t / fade;
    if (t > totalDur - fade)
      return (totalDur - t) / fade;
    return 1.0;
  }
  if (animIn) {
    if (t < fade)
      return t / fade;
    return 1.0;
  }
  if (animOut && totalDur > fade) {
    if (t > totalDur - fade)
      return (totalDur - t) / fade;
    return 1.0;
  }
  return 1.0;
}

/// Source-time start of an outgoing fade covering the last `fadeSecs` of timeline duration.
inline double transitionFadeSourceStart(double sourceIn, double timelineDuration, double speed,
                                        double fadeSecs = kXfadeSecs) {
  const double srcEnd = clipSourceEnd(sourceIn, timelineDuration, speed);
  const double srcFade = sourceSpanForTimeline(fadeSecs, speed);
  return srcEnd - srcFade;
}

/// libmpv `geq` mask matching studio-engine `clip_mask_vf` (soft edge toward black).
inline QString clipMaskVf(const ClipMask &mask) {
  if (!mask.enabled)
    return {};
  const QString kind = mask.kind;
  if (kind != QLatin1String("rect") && kind != QLatin1String("ellipse"))
    return {};
  const double x = mask.rect.x();
  const double y = mask.rect.y();
  const double w = qMax(0.01, mask.rect.width());
  const double h = qMax(0.01, mask.rect.height());
  const double feather = qBound(0.0, mask.feather, 0.25);
  const double soft = qMax(0.001, feather);
  const double cx = x + w * 0.5;
  const double cy = y + h * 0.5;
  const double rx = qMax(0.005, w * 0.5);
  const double ry = qMax(0.005, h * 0.5);
  const double x2 = x + w;
  const double y2 = y + h;
  QString alpha;
  if (mask.invert) {
    if (kind == QLatin1String("rect")) {
      alpha =
          QStringLiteral(
              "clip(1-min(min((X-W*%1)/(W*%2)\\,(W*%3-X)/(W*%2))\\,min((Y-H*%4)/(H*%2)\\,(H*%5-Y)/"
              "(H*%2)))\\,0\\,1)")
              .arg(x, 0, 'f', 4)
              .arg(soft, 0, 'f', 4)
              .arg(x2, 0, 'f', 4)
              .arg(y, 0, 'f', 4)
              .arg(y2, 0, 'f', 4);
    } else {
      alpha = QStringLiteral("clip((hypot((X-W*%1)/(W*%2)\\,(Y-H*%3)/(H*%4))-1)/%5\\,0\\,1)")
                  .arg(cx, 0, 'f', 4)
                  .arg(rx, 0, 'f', 4)
                  .arg(cy, 0, 'f', 4)
                  .arg(ry, 0, 'f', 4)
                  .arg(soft, 0, 'f', 4);
    }
  } else if (kind == QLatin1String("rect")) {
    alpha = QStringLiteral(
                "clip(min(min((X-W*%1)/(W*%2)\\,(W*%3-X)/(W*%2))\\,min((Y-H*%4)/(H*%2)\\,(H*%5-Y)/"
                "(H*%2)))\\,0\\,1)")
                .arg(x, 0, 'f', 4)
                .arg(soft, 0, 'f', 4)
                .arg(x2, 0, 'f', 4)
                .arg(y, 0, 'f', 4)
                .arg(y2, 0, 'f', 4);
  } else {
    alpha = QStringLiteral("clip((1-hypot((X-W*%1)/(W*%2)\\,(Y-H*%3)/(H*%4)))/%5\\,0\\,1)")
                .arg(cx, 0, 'f', 4)
                .arg(rx, 0, 'f', 4)
                .arg(cy, 0, 'f', 4)
                .arg(ry, 0, 'f', 4)
                .arg(soft, 0, 'f', 4);
  }
  return QStringLiteral("geq=lum='lum(X\\,Y)*(%1)':cb='128+(cb(X\\,Y)-128)*(%1)':cr='128+(cr(X\\,Y)"
                        "-128)*(%1)'")
      .arg(alpha);
}

/// Linear envelope matching export `clip_audio_af` (afade tri + volume).
/// `tInClip` is seconds from the clip's timeline start.
inline double clipAudioGain(double tInClip, double duration, double volume, double fadeIn,
                            double fadeOut) {
  const double vol = qBound(0.0, volume, 1.5);
  const double dur = qMax(0.05, duration);
  if (tInClip < -1e-9 || tInClip > dur + 1e-9)
    return 0.0;
  const double fin = fadeIn > 1e-3 ? qMin(fadeIn, dur * 0.49) : 0.0;
  const double fout = fadeOut > 1e-3 ? qMin(fadeOut, dur * 0.49) : 0.0;
  double env = 1.0;
  if (fin > 1e-6 && tInClip < fin)
    env *= tInClip / fin;
  if (fout > 1e-6 && tInClip > dur - fout)
    env *= (dur - tInClip) / fout;
  return vol * env;
}

struct ExtraAudioCue {
  QString path;
  double sourceTime = 0;
  double delay = 0; // extra source − video source (mpv audio-delay)
  double gain = 1;
};

inline bool extraAudioSameMedia(const TimelineClip &c, const QString &videoPath,
                                const QString &videoMaster = QString()) {
  auto hits = [&](const QString &p) { return !p.isEmpty() && (c.path == p || c.masterPath == p); };
  return hits(videoPath) || hits(videoMaster);
}

/// Extra audio overlapping `timelineT`, skipping muted tracks and the video file itself.
inline QVector<ExtraAudioCue> extraAudioCuesAt(double timelineT, double videoSourceTime,
                                               const QVector<TimelineClip> &clips,
                                               const QVector<TimelineTrack> &tracks,
                                               const QString &videoPath,
                                               const QString &videoMaster = QString()) {
  QVector<ExtraAudioCue> out;
  auto mutedOrNotAudio = [&](int trackId) {
    for (const TimelineTrack &tr : tracks) {
      if (tr.id == trackId)
        return tr.muted || tr.type != QLatin1String("audio");
    }
    return true;
  };
  for (const TimelineClip &c : clips) {
    if (mutedOrNotAudio(c.track))
      continue;
    if (c.path.isEmpty())
      continue;
    if (extraAudioSameMedia(c, videoPath, videoMaster))
      continue;
    if (timelineT + 1e-3 < c.start || timelineT > c.start + c.duration + 1e-3)
      continue;
    const double speed = c.speed > 0.01 ? c.speed : 1.0;
    ExtraAudioCue cue;
    cue.path = c.path;
    cue.sourceTime = c.sourceIn + (timelineT - c.start) * speed;
    cue.delay = cue.sourceTime - videoSourceTime;
    cue.gain = clipAudioGain(timelineT - c.start, c.duration, c.volume, c.fadeIn, c.fadeOut);
    out.push_back(cue);
  }
  return out;
}

inline constexpr int kMaxExtraAudioPreview = 3;

inline QVector<ExtraAudioCue> takeExtraAudioPreview(const QVector<ExtraAudioCue> &cues) {
  QVector<ExtraAudioCue> out;
  for (int i = 0; i < cues.size() && out.size() < kMaxExtraAudioPreview; ++i)
    out.push_back(cues[i]);
  return out;
}

/// Preview mix uses a separate AO per +A clip. Primary mpv volume stays the
/// voice/clip gain (0–150). Forcing 100 here used to assume lavfi held the mix.
inline double previewPrimaryVolumePercent(double primaryGain) {
  return qBound(0.0, primaryGain, 1.5) * 100.0;
}

inline double previewExtraVolumePercent(double extraGain) {
  return qBound(0.0, extraGain, 1.5) * 100.0;
}

/// lavfi option value: `:` separates amovie args, so paths must escape it.
inline QString lavfiEscapePath(const QString &path) {
  QString s = path;
  s.replace(QLatin1Char('\\'), QStringLiteral("\\\\"));
  s.replace(QLatin1Char('\''), QStringLiteral("\\'"));
  s.replace(QLatin1Char(':'), QStringLiteral("\\:"));
  s.replace(QLatin1Char('['), QStringLiteral("\\["));
  s.replace(QLatin1Char(']'), QStringLiteral("\\]"));
  return s;
}

/// lavfi-complex identity: paths + rounded gains. Source time is applied on seek, not every tick.
inline QString extraAudioMixSig(const QVector<ExtraAudioCue> &extras, double primaryGain) {
  QString s = QStringLiteral("p%1").arg(primaryGain, 0, 'f', 2);
  for (const ExtraAudioCue &e : extras)
    s += QStringLiteral("|%1@%2").arg(e.path).arg(e.gain, 0, 'f', 2);
  return s;
}

inline QString extraAudioMixSig(const QString &path, double extraGain, double primaryGain) {
  ExtraAudioCue c;
  c.path = path;
  c.gain = extraGain;
  return extraAudioMixSig(QVector<ExtraAudioCue>{c}, primaryGain);
}

/// Stereo 48 kHz so amix does not drop a +A whose rate/layout differs from the
/// video. `normalize=0` keeps each pista at its own gain (default amix halves
/// two overlapping tracks). Extras are `amovie` at `sourceTime` — mpv's current
/// playback is already at the playhead, so adelay(video t) would silence beds.
inline QString extraAudioLavfiGraph(const QVector<ExtraAudioCue> &extras, double primaryGain,
                                    bool primaryHasAudio = true) {
  if (extras.isEmpty())
    return {};
  const QString stereo48 =
      QStringLiteral("aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo");
  QString g;
  QString mixIns;
  int n = 0;
  if (primaryHasAudio) {
    g += QStringLiteral("[aid1]%1,volume=%2[a1];")
             .arg(stereo48)
             .arg(qBound(0.0, primaryGain, 1.5), 0, 'f', 3);
    mixIns += QStringLiteral("[a1]");
    ++n;
  }
  for (int i = 0; i < extras.size(); ++i) {
    const int tag = primaryHasAudio ? i + 2 : i + 1;
    const double src = qMax(0.0, extras[i].sourceTime);
    g += QStringLiteral("amovie=filename=%1:sp=%2,%3,volume=%4[a%5];")
             .arg(lavfiEscapePath(extras[i].path))
             .arg(src, 0, 'f', 3)
             .arg(stereo48)
             .arg(qBound(0.0, extras[i].gain, 1.5), 0, 'f', 3)
             .arg(tag);
    mixIns += QStringLiteral("[a%1]").arg(tag);
    ++n;
  }
  const QLatin1String dur(primaryHasAudio ? "first" : "longest");
  g += QStringLiteral("%1amix=inputs=%2:duration=%3:dropout_transition=0:normalize=0[ao]")
           .arg(mixIns)
           .arg(n)
           .arg(dur);
  return g;
}

/// True on first sample, scrub, or seek — not a normal play/poll delta.
inline bool extraAudioSourceJumped(double lastSourceTime, double sourceTime) {
  if (lastSourceTime < 0)
    return true;
  const double delta = sourceTime - lastSourceTime;
  return delta < -0.08 || delta > 0.45;
}

/// Masters de vídeo se bajan a 540p en preview. Un mp3 no tiene vídeo: el
/// `scale` deja libmpv sin AO. Los proxies de studio ya van a 540p.
inline bool previewDownscaleMaster(const QString &path) {
  if (path.contains(QLatin1String("/proxies/")))
    return false;
  return !nameLooksLikeAudio(path);
}

inline QString previewVideoFilterChain(const QString &vf, bool downscaleMaster) {
  if (!downscaleMaster)
    return vf;
  if (vf.contains(QLatin1String("v360=")))
    return vf;
  return vf.isEmpty() ? QStringLiteral("scale=-2:540") : (QStringLiteral("scale=-2:540,") + vf);
}

} // namespace vs
