#pragma once

#include "ui/SequencePlayback.h"

#include <QString>
#include <functional>

class TimelineWidget;
class MpvWidget;
class PreviewHost;
class TransportBar;
class QSlider;

/// Playback / source-follow helper. State stays on MainWindow; this owns the logic.
class PreviewController {
public:
  TimelineWidget *timeline = nullptr;
  MpvWidget *preview = nullptr;
  PreviewHost *host = nullptr;
  TransportBar *transport = nullptr;
  QSlider *scrub = nullptr;

  QString *previewPath = nullptr;
  bool *following = nullptr;
  bool *sequenceMode = nullptr;
  bool *updatingPlayhead = nullptr;
  bool *scrubbing = nullptr;
  bool *sequencePlaying = nullptr;
  double *pendingSeek = nullptr;
  double *lastShownPos = nullptr;
  double *lastShownDur = nullptr;

  std::function<void(const QString &path)> loadFile;
  std::function<void(bool)> setEmpty;
  std::function<void()> onClocks;
  std::function<void()> startGapPlayback;
  /// Solo detiene el reloj del hueco; conserva sequencePlaying (transición a clip).
  std::function<void()> stopGapTimer;
  /// Pausa usuario / skip: detiene reloj y cancela sequencePlaying.
  std::function<void()> stopGapPlayback;
  std::function<bool()> isGapPlaybackActive;
  /// Reaplica look + transition fade vf.
  std::function<void()> refreshPreviewFilters;
  /// Actualiza opacidad de títulos / máscara preview según playhead.
  std::function<void()> refreshTitleAnim;
  std::function<bool()> isBackgroundVideo;

  vs::SequencePreviewPlan previewPlan() const;
  void follow(bool exactSeek = false);
  void skip(double seconds);
  /// Pausa y mueve el cabezal N fotogramas (flechas izquierda/derecha).
  void nudgeFrames(int frames, double fps);
  void playPause();
  void onScrub(int value);
  void onPosition(double s);
  void updateClocks();
};
