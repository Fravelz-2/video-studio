#pragma once

#include <QWidget>
#include <QString>
#include <QProcess>

class QLabel;
class QTimer;
class QPushButton;

/// wf-recorder / gpu-screen-recorder / ffmpeg+PipeWire. Un panel, solo grabar.
class CapturePanel : public QWidget {
  Q_OBJECT
public:
  explicit CapturePanel(QWidget *parent = nullptr);
  QString lastRecordingPath() const { return m_path; }

signals:
  void recordingFinished(const QString &path);
  void recordingProgress(qint64 bytes);

private slots:
  void startCapture();
  void stopCapture();
  void onProcFinished(int code, QProcess::ExitStatus st);

private:
  QProcess *m_proc = nullptr;
  QString m_path;
  QString m_backend;
  QLabel *m_status = nullptr;
  QPushButton *m_start = nullptr;
  QPushButton *m_stop = nullptr;
  QTimer *m_timer = nullptr;
  int m_elapsed = 0;
};
