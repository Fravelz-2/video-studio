#pragma once

#include "ui/CaptureBackend.h"
#include "ui/CapturePreviewFrame.h"

#include <QWidget>
#include <QString>
#include <QProcess>

class QLabel;
class QTimer;
class QPushButton;
class QSpinBox;
class QButtonGroup;
class QShowEvent;
class QHideEvent;
class ToggleSwitch;
class PortalScreencast;

/// wf-recorder / gpu-screen-recorder / ffmpeg / portal PipeWire. Un panel, solo grabar.
class CapturePanel : public QWidget {
  Q_OBJECT
public:
  explicit CapturePanel(QWidget *parent = nullptr);
  QString lastRecordingPath() const { return m_lastPath.isEmpty() ? m_path : m_lastPath; }

signals:
  void recordingFinished(const QString &path);
  void recordingProgress(qint64 bytes);

protected:
  void showEvent(QShowEvent *event) override;
  void hideEvent(QHideEvent *event) override;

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
  void syncCameraUi();
  void syncLivePreview();
  void syncAction();
  void onPrimaryClicked();
  void beginCountdownOrRecord();
  void cancelCountdown();
  void tickCountdown();
  void chooseScreen();
  void setOutputName(const QString &name, const QString &label);
  void setCountdownPreset(int seconds, bool custom);
  bool backendPicksOutput() const;
  QString actionSourceReady() const;

  QProcess *m_proc = nullptr;
  PortalScreencast *m_portal = nullptr;
  CapturePreviewFrame *m_screenPreview = nullptr;
  CapturePreviewFrame *m_camPreview = nullptr;
  ToggleSwitch *m_camToggle = nullptr;
  QLabel *m_camStatus = nullptr;
  QLabel *m_screenStatus = nullptr;
  QPushButton *m_pickScreen = nullptr;
  QButtonGroup *m_countGroup = nullptr;
  QSpinBox *m_customCount = nullptr;
  QString m_path;
  QString m_lastPath;
  QString m_outputName;
  QString m_outputLabel;
  CaptureKind m_kind = CaptureKind::None;
  CaptureKind m_idleKind = CaptureKind::None;
  CaptureUiPhase m_phase = CaptureUiPhase::Idle;
  QLabel *m_status = nullptr;
  QPushButton *m_start = nullptr;
  QTimer *m_timer = nullptr;
  QTimer *m_previewDelay = nullptr;
  QTimer *m_countdownTimer = nullptr;
  int m_elapsed = 0;
  int m_countdownSecs = 3;
  int m_countdownLeft = 0;
  bool m_wantCamera = false;
  bool m_customCountdown = false;
};
