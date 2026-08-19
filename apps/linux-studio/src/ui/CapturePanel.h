#pragma once

#include "ui/CaptureBackend.h"

#include <QWidget>
#include <QString>
#include <QProcess>

class QLabel;
class QTimer;
class QPushButton;
class QToolButton;
class PortalScreencast;
class CapturePreviewFrame;

/// wf-recorder / gpu-screen-recorder / ffmpeg / portal PipeWire. Un panel, solo grabar.
class CapturePanel : public QWidget {
  Q_OBJECT
public:
  explicit CapturePanel(QWidget *parent = nullptr);
  QString lastRecordingPath() const { return m_lastPath.isEmpty() ? m_path : m_lastPath; }

signals:
  void recordingFinished(const QString &path);
  void recordingProgress(qint64 bytes);

private slots:
  void startCapture();
  void stopCapture();
  void onProcFinished(int code, QProcess::ExitStatus st);

private:
  void applyIdleStatus();
  void setBusy(bool recording);
  void startScreenPreview();
  void stopScreenPreview();
  void setCameraEnabled(bool on);

  QProcess *m_proc = nullptr;
  PortalScreencast *m_portal = nullptr;
  CapturePreviewFrame *m_preview = nullptr;
  QToolButton *m_camToggle = nullptr;
  QString m_path;
  QString m_lastPath;
  CaptureKind m_kind = CaptureKind::None;
  QLabel *m_status = nullptr;
  QPushButton *m_start = nullptr;
  QPushButton *m_stop = nullptr;
  QTimer *m_timer = nullptr;
  QTimer *m_previewDelay = nullptr;
  int m_elapsed = 0;
  bool m_wantCamera = false;
};
