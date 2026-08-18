#pragma once

#include "ui/CanvasOverlay.h"
#include "ui/TimelineWidget.h"

#include <QJsonObject>
#include <QString>
#include <QVector>

struct ProjectLook {
  double brightness = 0.0;
  double contrast = 1.0;
  double saturation = 1.0;
};

struct ProjectDocument {
  QVector<TimelineClip> clips;
  QVector<TimelineTrack> tracks;
  QVector<TimelineMarker> markers;
  QVector<CanvasElement> canvas;
  QString captions;
  double voiceMix = 1.0;
  ProjectLook look;
  bool hasLook = false;
  QJsonObject ui;
};

namespace ProjectSession {
QString encode(const ProjectDocument &doc);
ProjectDocument decode(const QString &json);
bool isEmpty(const QString &json);
}