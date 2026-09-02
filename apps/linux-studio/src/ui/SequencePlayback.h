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

/// Play en un hueco: el cabezal lo mueve el reloj de timeline, no mpv. Si el
/// primario se pausa (último frame) y el reloj no corre, la secuencia se queda
/// clavada con el icono de pausa.
inline bool gapPlaybackNeedsTimelineClock(bool wantPlay, bool gapClockActive,
                                          bool useTimelineClock) {
  return wantPlay && useTimelineClock && !gapClockActive;
}

/// El reloj de secuencia es el maestro. Apagarlo al hacer follow de un clip
/// dejaba sequencePlaying=true y mpv sin mover el cabezal (timeline bloqueado).
inline bool sequenceFollowStopsGapClock(bool sequencePlaying) { return !sequencePlaying; }

/// Tras FILE_LOADED: pausar salvo follow en vivo o reproducción de secuencia activa.
/// `pendingSourceSeek`: hay que aterrizar en sourceIn; si no, mpv reproduce desde 0
/// y se ven fotogramas del inicio del archivo en recortes profundos.
inline bool pauseAfterFileLoad(bool liveFollow, bool sequencePlaying,
                               bool pendingSourceSeek = false) {
  if (liveFollow)
    return false;
  if (pendingSourceSeek)
    return true;
  return !sequencePlaying;
}

/// Epsilon al saltar al inicio del siguiente clip en modo Secuencia (evita reentrar el borde).
inline double sequenceAdvanceEpsilon() { return 1e-3; }

/// Holgura al seguir mpv en play: evita seeks por deriva de un frame.
inline double followSeekSlackSeconds() { return 0.12; }

/// `exact`: jog de teclado (1 frame). En play, solo seek si el desvío supera el slack.
inline bool followShouldSeek(double previewPos, double sourceTime, bool exact) {
  const double d = previewPos > sourceTime ? previewPos - sourceTime : sourceTime - previewPos;
  if (exact)
    return d > 1e-4;
  return d > followSeekSlackSeconds();
}

/// FILE_LOADED emite pos=0 antes de que el seek pendiente aterrice. Mapear
/// esa posición movería el cabezal al inicio del clip (o a t=0).
inline bool pendingSeekBlocksPosition(double pendingSeek, double previewPos) {
  if (pendingSeek < 0.0)
    return false;
  return followShouldSeek(previewPos, pendingSeek, false);
}

/// Seek a un sourceIn que el fichero cargado no puede alcanzar (p.ej. recorte
/// de vídeo a 1212 s mientras mpv aún tiene la cama de 14 s). Si se ignora,
/// onPosition se traba para siempre.
inline bool pendingSeekUnreachable(double pendingSeek, double fileDuration) {
  if (pendingSeek < 0.0)
    return false;
  if (fileDuration <= 0.5)
    return false;
  return pendingSeek > fileDuration + 0.25;
}

inline bool dropPendingSeek(double pendingSeek, double fileDuration, bool /*useTimelineClock*/) {
  if (pendingSeek < 0.0)
    return false;
  return pendingSeekUnreachable(pendingSeek, fileDuration);
}

inline bool pendingSeekBlocksClock(double pendingSeek, double previewPos, double fileDuration,
                                   bool useTimelineClock) {
  if (useTimelineClock)
    return false;
  if (pendingSeekUnreachable(pendingSeek, fileDuration))
    return false;
  return pendingSeekBlocksPosition(pendingSeek, previewPos);
}

/// El reloj de timeline no mapea pos mpv al cabezal, pero tampo debe borrar el
/// seek a sourceIn: pos=0 de loadfile no es “ya aterrizó”.
inline bool pendingSeekClearedByTimelineClock(double pendingSeek, double previewPos) {
  if (pendingSeek < 0.0)
    return false;
  return !followShouldSeek(previewPos, pendingSeek, false);
}

/// El tick no debe usar la duración del fichero anterior (cama de 14 s) para
/// tirar un seek a sourceIn 1212: onPosition llegaba con dur vieja, borraba el
/// pending, y el recorte se veía desde el frame 0.
inline bool timelineClockDropsPendingSeek(double pendingSeek, double previewPos,
                                          double /*fileDuration*/) {
  return pendingSeekClearedByTimelineClock(pendingSeek, previewPos);
}

/// El recorte activo pide otro sourceTime que el seek que aún vuela.
inline bool pendingSeekNeedsRetarget(double pendingSeek, double neededSource) {
  if (pendingSeek < 0.0)
    return false;
  return followShouldSeek(pendingSeek, neededSource, false);
}

/// ¿Emitir seek ahora? No re-seek cada tick al mismo target (nunca aterriza).
inline bool followShouldIssueSeek(double previewPos, double neededSource, double pendingSeek,
                                  bool exact) {
  if (pendingSeekNeedsRetarget(pendingSeek, neededSource))
    return true;
  if (pendingSeek >= 0.0)
    return false;
  return followShouldSeek(previewPos, neededSource, exact);
}

/// Hasta que mpv esté en sourceIn, el primario no debe ir en play (frame 0).
inline bool pausePrimaryUntilPendingSeekLands(double pendingSeek, double previewPos) {
  return pendingSeekBlocksPosition(pendingSeek, previewPos);
}

/// `durationChanged` dispara el seek, pero pos sigue siendo 0: des-pausar ahí
/// reproduce el inicio del archivo hasta que aterriza.
inline bool unpauseAfterDurationSeek(bool sequencePlaying, double pendingSeek, double previewPos) {
  if (!sequencePlaying)
    return false;
  return !pausePrimaryUntilPendingSeekLands(pendingSeek, previewPos);
}

/// Mientras el seek a sourceIn vuela, el compositor enseña la tesela del recorte
/// (coincide con el filmstrip). mpv live taparía eso con el frame 0.
inline bool sequenceLiveBaseWhileSeeking(bool liveBaseFromFrame, bool sourceSeekPending) {
  if (sourceSeekPending)
    return false;
  return liveBaseFromFrame;
}

/// Tras el fin de un clip: seguir la secuencia por el hueco (fondo) hasta el span,
/// no pausar en el borde del último medio.
inline bool shouldContinueSequencePastClip(bool wantsSequencePlay, double clipEnd,
                                           double spanSeconds) {
  if (!wantsSequencePlay)
    return false;
  return clipEnd + sequenceAdvanceEpsilon() < spanSeconds;
}

/// Cabezal al terminar un recorte. Un hueco menor que `hold` se salta: si nos
/// quedamos en el out, el play repetía el último frame en cada corte.
inline double playheadAfterProgramClip(double clipEnd, double nextStart, double hold) {
  const double edge = clipEnd + sequenceAdvanceEpsilon();
  if (nextStart < 0.0)
    return edge;
  if (nextStart - clipEnd > hold)
    return edge;
  if (nextStart <= clipEnd)
    return edge;
  return nextStart;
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
/// `timelineHasVideo`: hay pistas de vídeo en el corte. En un editor de vídeo
/// la cama no sustituye el programa. El reloj del corte es siempre el timeline
/// (mpv solo enseña el frame; si él mandara el cabezal, el play se bloqueaba).
inline SequencePreviewPlan planSequencePreview(bool hasClips, bool seqClipIsStill,
                                               bool seqClipExists, bool extraAudioAtT,
                                               bool bgIsVideo, bool timelineHasVideo = false) {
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
    p.useTimelineClock = true;
    p.showPlayer = true;
    p.mutePrimary = false;
    return p;
  }
  if (extraAudioAtT && !timelineHasVideo) {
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
