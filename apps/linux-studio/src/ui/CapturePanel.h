#pragma once

#include <QWidget>
#include <QString>
#include <QProcess>

/// PipeWire / XDG Desktop Portal screen capture via ffmpeg (growing file).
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
};
