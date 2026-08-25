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

} // namespace vs
