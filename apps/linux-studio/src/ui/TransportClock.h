#pragma once

#include "ui/FormatTime.h"

namespace vs {

enum class PreviewClockMode { Sequence, Media };

/// One transport clock: current / duration, no Fuente/Corte prefixes.
inline QString formatPrimaryClock(PreviewClockMode /*mode*/, double pos, double dur) {
  return QStringLiteral("%1 / %2").arg(formatTime(pos), formatTime(dur));
}

/// Caption under the player: clip name only (no “no es el corte exportable”).
inline QString formatPreviewCaption(PreviewClockMode /*mode*/, const QString &label,
                                    bool extraTrack) {
  Q_UNUSED(extraTrack);
  return label;
}

} // namespace vs
