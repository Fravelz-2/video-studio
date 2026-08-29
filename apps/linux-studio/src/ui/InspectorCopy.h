#pragma once

#include <QString>

namespace vs {

inline QString inspectorEmptyTitle() { return QStringLiteral("Inspector"); }
inline QString inspectorEmptySubtitle() { return QStringLiteral("Selecciona un clip"); }
inline QString inspectorLinkedCopy() { return QStringLiteral("Audio vinculado"); }
inline QString inspectorUnlinkedCopy() { return QStringLiteral("Audio desvinculado"); }
inline QString inspectorMaskHint() {
  return QStringLiteral("Máscara (se ve en preview y al exportar)");
}
inline QString inspectorSphericalLabel() { return QStringLiteral("Vídeo 360"); }
inline QString inspectorLookHint() {
  return QStringLiteral("Color del proyecto (preview y export).");
}
inline QString inspectorClipSpeedLabel() { return QStringLiteral("Velocidad"); }
inline QString inspectorVolumeLabel() { return QStringLiteral("Volumen"); }
inline QString inspectorMoreLabel() { return QStringLiteral("Más"); }

} // namespace vs
