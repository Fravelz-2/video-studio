#pragma once

#include <QRectF>
#include <QString>
#include <QStringList>
#include <QVector>

struct TimelineTrack {
  int id = 0;
  QString type = QStringLiteral("video"); // video | audio
  bool muted = false;
  bool locked = false;
};

struct ClipMask {
  bool enabled = false;
  QString kind = QStringLiteral("ellipse"); // rect | ellipse
  QRectF rect{0.15, 0.15, 0.7, 0.7};        // normalized 0–1
  double feather = 0.0;                     // 0–0.2 of frame
  bool invert = false;
};

struct ClipSpherical {
  bool enabled = false;
  double yaw = 0.0;   // degrees
  double pitch = 0.0; // degrees
  double fov = 90.0;  // degrees (d_fov)
};

struct TimelineClip {
  QString id;
  QString label;
  QString path;
  QString masterPath;
  int track = 0;
  double start = 0;    // timeline position (seconds)
  double sourceIn = 0; // in-point in source media
  double duration = 1;
  double mediaDuration = 0; // 0 = unknown
  double speed = 1.0;       // timeline = source_span / speed
  double volume = 1.0;      // linear gain 0–1.5 (1.0 = unity)
  double fadeIn = 0.0;      // seconds at clip start
  double fadeOut = 0.0;     // seconds at clip end
  QString linkedId;
  QStringList effects;
  ClipMask mask;
  ClipSpherical spherical;
};

struct TimelineMarker {
  double time = 0;
  QString label;
};

struct TimelineEditSnapshot {
  QVector<TimelineClip> clips;
  QVector<TimelineTrack> tracks;
  QVector<TimelineMarker> markers;
  double workA = 0;
  double workB = -1;
};
