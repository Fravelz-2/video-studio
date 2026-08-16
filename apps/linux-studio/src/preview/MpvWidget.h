#pragma once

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
  void seek(double seconds);
  void setPaused(bool paused);
  void togglePause();
  void setVolume(double percent); // 0–100
  double duration() const { return m_duration; }
  double position() const { return m_position; }

signals:
  void positionChanged(double seconds);
  void durationChanged(double seconds);

protected:
  void initializeGL() override;
  void paintGL() override;

private slots:
  void handleMpvEvents();

private:
  static void onMpvEvents(void *ctx);
  static void onMpvUpdate(void *ctx);
  static void *getProcAddress(void *ctx, const char *name);

  mpv_handle *m_mpv = nullptr;
  mpv_render_context *m_mpvGl = nullptr;
  double m_duration = 0;
  double m_position = 0;
  QString m_error;
};
