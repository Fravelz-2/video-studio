#pragma once

#include "ui/CanvasOverlay.h"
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

/// Composition background for empty timeline gaps (preview + export).
struct ProjectBackground {
  QString type = QStringLiteral("color"); // color | gradient | image | video
  QString color = QStringLiteral("#000000");
  QString color2 = QStringLiteral("#1a1a2e");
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
  double workIn = 0;
  double workOut = -1;
  double minSpanSeconds = 10.0;
  ProjectLook look;
  bool hasLook = false;
  ProjectBackground background;
  QString aspect = QStringLiteral("16:9");
  QJsonObject ui;
};

namespace ProjectSession {
QString encode(const ProjectDocument &doc);
ProjectDocument decode(const QString &json);
bool isEmpty(const QString &json);
}