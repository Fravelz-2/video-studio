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

/// Outgoing xfade. Empty id = hard cut. Duration is seconds (0.15–2).
struct ClipTransition {
  QString id;
  double duration = 0.5;
};

struct ClipFilter {
  QString id;
  bool enabled = true;
  double amount = 0.4;     // 0–1 generic intensity
  QString path;            // lut3d .cube
  QString color;           // chromakey #RRGGBB
  double similarity = 0.3; // chromakey
  double blend = 0.1;      // chromakey
};

/// Normalized 0–1 rect in the frame. Identity = full frame, no rotate, opaque.
struct ClipTransform {
  double x = 0.0;
  double y = 0.0;
  double w = 1.0;
  double h = 1.0;
  double rotation = 0.0; // degrees
  double opacity = 1.0;
  double scale = 1.0;
};

struct Keyframe {
  double t = 0.0; // local to clip 0…duration
  double value = 0.0;
  QString easing = QStringLiteral("linear");
};

struct KeyframeTrack {
  QString property; // opacity | x | y | scale | rotation
  QVector<Keyframe> keys;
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
  QStringList effects; // legacy; migrate to transition + filters
  ClipTransition transition;
  QVector<ClipFilter> filters;
  ClipTransform transform;
  QVector<KeyframeTrack> keyframes;
  ClipMask mask;
  ClipSpherical spherical;
};

struct CanvasElement {
  QString id;
  QString kind; // text | title | image
  QRectF rect{0.2, 0.2, 0.3, 0.2};
  QString text;
  /// plain | bold | shadow | box
  QString style = QStringLiteral("plain");
  /// #RRGGBB or named; empty = white
  QString fill;
  /// Sticker / image overlay (kind=image). Sandboxed path under data_root.
  QString path;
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
