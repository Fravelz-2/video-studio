#pragma once

#include "ui/PreviewEffects.h"

#include <QOpenGLWidget>
#include <mpv/client.h>
#include <mpv/render_gl.h>

/// Embedded libmpv preview (Phase 1 winner vs GStreamer). Audio via PipeWire/AO.
class MpvWidget : public QOpenGLWidget {
  Q_OBJECT
public:
  explicit MpvWidget(QWidget *parent = nullptr);
  ~MpvWidget() override;

  void loadFile(const QString &path);
  /// Reproduce un archivo que crece (grabación en curso) siguiendo el borde en vivo.
  void loadGrowingFile(const QString &path);
  void stopLiveFollow();
  void stopPlayback();
  void clearFrame();
  void seek(double seconds);
  void setPaused(bool paused);
  void togglePause();
  /// Si false, FILE_LOADED no fuerza pausa (reproducción de secuencia entre clips).
  void setPauseOnLoad(bool pause) { m_pauseOnLoad = pause; }
  void setLoop(bool on);
  void setVolume(double percent); // 0–150
  void setSpeed(double rate);
  /// Mix up to 3 extra audio files over the video's audio.
  void syncExtraAudio(const QVector<vs::ExtraAudioCue> &extras, double primaryGain);
  void syncExtraAudio(const QString &path, double sourceTime, double extraGain, double primaryGain);
  void setSubtitleFile(const QString &path);
  void setVideoEq(double brightness, double contrast, double saturation);
  /// Full libmpv `vf` chain (empty clears). Prefer this when combining look + v360.
  void setVideoFilter(const QString &vf);
  double duration() const { return m_duration; }
  double position() const { return m_position; }
  bool paused() const { return m_paused; }
  QString error() const { return m_error; }

signals:
  void positionChanged(double seconds);
  void durationChanged(double seconds);
  void pauseChanged(bool paused);

protected:
  void initializeGL() override;
  void paintGL() override;

private slots:
  void handleMpvEvents();
  void tickLiveFollow();
  void reloadLiveFile();

private:
  static void onMpvEvents(void *ctx);
  static void onMpvUpdate(void *ctx);
  static void *getProcAddress(void *ctx, const char *name);
  void restorePlaybackCache();

  mpv_handle *m_mpv = nullptr;
  mpv_render_context *m_mpvGl = nullptr;
  double m_duration = 0;
  double m_position = 0;
  bool m_paused = true;
  bool m_pauseOnLoad = true;
  bool m_liveFollow = false;
  bool m_liveReloadQueued = false;
  bool m_downscaleMaster = false;
  class QTimer *m_liveTimer = nullptr;
  QString m_livePath;
  QString m_error;
  QString m_lastVf;
  bool m_lastVfValid = false;
  QString m_extraSig;
  QStringList m_extraAudioPaths;
  double m_lastExtraSourceTime = -1.0;
};
