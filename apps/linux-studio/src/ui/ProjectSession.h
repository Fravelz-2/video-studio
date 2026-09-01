#pragma once

#include "ui/CanvasOverlay.h"
#include "ui/MediaBins.h"
#include "ui/TimelineTypes.h"

#include <QJsonObject>
#include <QString>
#include <QVector>

struct ProjectLook {
  double brightness = 0.0;
  double contrast = 1.0;
  double saturation = 1.0;
  QString preset;           // neutral | vivid | warm | cool | empty
  double temperature = 0.0; // -1..1
  double tint = 0.0;        // -1..1
};

/// Colores por defecto del fondo de composición. Son datos del documento, no
/// tokens de chrome: el preview, el panel Fondo y el export deben coincidir.
namespace vs::background {
inline QString defaultColor() { return QStringLiteral("#000000"); }
inline QString defaultColor2() { return QStringLiteral("#1a1a2e"); }
} // namespace vs::background

/// Composition background for empty timeline gaps (preview + export).
struct ProjectBackground {
  QString type = QStringLiteral("color"); // color | gradient | image | video
  QString color = vs::background::defaultColor();
  QString color2 = vs::background::defaultColor2();
  double angle = 180.0;
  QString path;
  QString fit = QStringLiteral("cover"); // cover | contain
};

struct ProjectDocument {
  QVector<TimelineClip> clips;
  QVector<TimelineTrack> tracks;
  QVector<TimelineMarker> markers;
  QVector<CanvasElement> canvas;
  QString captions;
  double voiceMix = 100.0;
  double musicMix = 100.0;
  double workIn = 0;
  double workOut = -1;
  double minSpanSeconds = 10.0;
  ProjectLook look;
  bool hasLook = false;
  ProjectBackground background;
  /// Fundido de entrada/salida de los títulos del canvas. Es de composición, no
  /// por clip: los títulos viven en el canvas del proyecto y la animación
  /// siempre afectó a todos. El control vive en Efectos.
  bool titleAnimIn = false;
  bool titleAnimOut = false;
  QString aspect = QStringLiteral("16:9");
  QJsonObject ui;
  vs::media::LibraryOrg library;
};

namespace ProjectSession {
QString encode(const ProjectDocument &doc);
ProjectDocument decode(const QString &json);
bool isEmpty(const QString &json);

/// Autoguardado: sidecar `{proyecto}.vstudio.autosave` o, sin archivo,
/// `dataRoot/autosave/untitled.json`. El UUID bajo `autosave/` queda como
/// compatibilidad con sesiones anteriores.
/// Se borra en cada guardado explícito y en el cierre limpio, así que su
/// presencia al arrancar significa que la sesión anterior murió sin guardar.
QString autosavePath(const QString &dataRoot, const QString &projectId);
QString autosaveSidecarPath(const QString &vstudioPath);
QString untitledAutosavePath(const QString &dataRoot);
bool writeAutosave(const QString &dataRoot, const QString &projectId, const QString &json);
bool writeAutosaveAt(const QString &path, const QString &json);
QString readAutosave(const QString &dataRoot, const QString &projectId);
QString readAutosaveAt(const QString &path);
void clearAutosave(const QString &dataRoot, const QString &projectId);
void clearAutosaveAt(const QString &path);
} // namespace ProjectSession