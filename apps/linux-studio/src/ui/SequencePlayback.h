#pragma once

#include "ui/TimelineMath.h"

namespace vs {

/// Al salir de un hueco hacia un clip: solo detener el reloj del hueco.
/// La intención de reproducir la secuencia debe mantenerse.
inline bool leaveGapClearsSequencePlaying() { return false; }

/// pauseChanged de mpv no debe anular la secuencia si aún queremos reproducir
/// (pauses transitorias de loadfile / límites de clip).
inline bool mpvPauseClearsSequencePlaying(bool gapClockActive, bool sequencePlaying) {
  if (gapClockActive)
    return false;
  if (sequencePlaying)
    return false;
  return true;
}

/// Tras FILE_LOADED: pausar salvo follow en vivo o reproducción de secuencia activa.
inline bool pauseAfterFileLoad(bool liveFollow, bool sequencePlaying) {
  if (liveFollow)
    return false;
  return !sequencePlaying;
}

/// Epsilon al saltar al inicio del siguiente clip en modo Secuencia (evita reentrar el borde).
inline double sequenceAdvanceEpsilon() { return 1e-3; }

/// Tras el fin de un clip: seguir la secuencia por el hueco (fondo) hasta el span,
/// no pausar en el borde del último medio.
inline bool shouldContinueSequencePastClip(bool wantsSequencePlay, double clipEnd,
                                           double spanSeconds) {
  if (!wantsSequencePlay)
    return false;
  return clipEnd + sequenceAdvanceEpsilon() < spanSeconds;
}

/// Export waits until drop placeholders have a real duration (not the 10 s guess).
inline bool timelineDurationsReady(int pendingCount) { return pendingCount <= 0; }

enum class SequencePreviewKind { Empty, GapSilent, SequenceVideo, Still, AudioPrimary };

struct SequencePreviewPlan {
  SequencePreviewKind kind = SequencePreviewKind::GapSilent;
  bool useTimelineClock = true;
  bool showPlayer = false;
  bool mutePrimary = false;
};

/// Qué debe hacer el preview de Secuencia en un instante: vídeo, still, audio
/// suelto, hueco o vacío. La UI solo aplica el plan; no reinterpreta el hueco.
inline SequencePreviewPlan planSequencePreview(bool hasClips, bool seqClipIsStill,
                                               bool seqClipExists, bool extraAudioAtT,
                                               bool bgIsVideo) {
  SequencePreviewPlan p;
  if (!hasClips) {
    p.kind = SequencePreviewKind::Empty;
    p.useTimelineClock = true;
    p.showPlayer = bgIsVideo;
    p.mutePrimary = bgIsVideo;
    return p;
  }
  if (seqClipExists) {
    if (seqClipIsStill) {
      p.kind = SequencePreviewKind::Still;
      p.useTimelineClock = true;
      p.showPlayer = true;
      p.mutePrimary = false;
      return p;
    }
    p.kind = SequencePreviewKind::SequenceVideo;
    p.useTimelineClock = false;
    p.showPlayer = true;
    p.mutePrimary = false;
    return p;
  }
  if (extraAudioAtT) {
    p.kind = SequencePreviewKind::AudioPrimary;
    p.useTimelineClock = false;
    p.showPlayer = false;
    p.mutePrimary = false;
    return p;
  }
  p.kind = SequencePreviewKind::GapSilent;
  p.useTimelineClock = true;
  p.showPlayer = bgIsVideo;
  p.mutePrimary = bgIsVideo;
  return p;
}

/// libmpv (`vo=libmpv`) solo avanza si `paintGL` corre. QWidget::update() no
/// hace nada en un widget oculto, así que un bed de solo audio no se oye.
inline bool sequenceKeepsRendererMapped(const SequencePreviewPlan &p) {
  if (p.kind == SequencePreviewKind::AudioPrimary)
    return true;
  return p.showPlayer;
}

/// Cama +A como primario: el slider de música, no el de voz.
inline int sequencePrimaryMixPercent(SequencePreviewKind kind, int voicePercent, int musicPercent) {
  if (kind == SequencePreviewKind::AudioPrimary)
    return musicPercent;
  return voicePercent;
}

} // namespace vs
