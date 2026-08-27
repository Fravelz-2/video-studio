#pragma once

#include "ui/CaptureBackend.h"
#include "ui/CapturePreviewFrame.h"

#include <QWidget>
#include <QString>
#include <QStringList>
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
  /// El portal ya dio fd + node: seguimos con la línea de comandos.
  void onPortalReady();
  void onPortalFailed(const QString &error);

private:
  /// Compone y lanza la captura con `m_pendingEnc`; el portal, si hacía falta, ya está listo.
  void launchBuiltCapture();
  /// Rellena m_pendingProgram/Args/InheritFd para m_kind. El portal, si hace
  /// falta, debe estar ya abierto: esto sólo compone la línea de comandos.
  bool buildCaptureCommand(const CaptureEncodeCaps &enc);
  void launchPendingCapture();
  void applyPendingUnixFds();
  /// El proceso no llegó a arrancar: avisar y volver a reposo.
  void onCaptureStartFailed();
  /// Escalón siguiente de la parada (SIGINT -> terminate -> kill) sin bloquear.
  void escalateStop();
  /// Lanza el sondeo de backends en un hilo de trabajo si aún no hay cache.
  void ensureCapsProbed();
  void applyIdleStatus();
  void setBusy(bool recording);
  void startScreenPreview();
  void stopScreenPreview();
  void setCameraEnabled(bool on);
  void syncCameraUi();
  void syncAudioUi();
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
  ToggleSwitch *m_micToggle = nullptr;
  QLabel *m_audioHint = nullptr;
  QLabel *m_screenStatus = nullptr;
  QPushButton *m_pickScreen = nullptr;
  QButtonGroup *m_countGroup = nullptr;
  QSpinBox *m_customCount = nullptr;
  QString m_path;
  QString m_lastPath;
  QString m_outputName;
  QString m_outputLabel;
  QString m_pendingProgram;
  QStringList m_pendingArgs;
  CaptureEncodeCaps m_pendingEnc{};
  int m_pendingInheritFd = -1;
  /// El diálogo del portal está abierto: ignorar clics de grabar hasta resolver.
  bool m_awaitingPortal = false;
  /// Se pidió VAAPI; si el proceso no arranca, reintentar en software.
  bool m_vaapiFallbackPending = false;
  CaptureKind m_kind = CaptureKind::None;
  CaptureKind m_idleKind = CaptureKind::None;
  CaptureUiPhase m_phase = CaptureUiPhase::Idle;
  QLabel *m_status = nullptr;
  QPushButton *m_start = nullptr;
  QTimer *m_timer = nullptr;
  QTimer *m_previewDelay = nullptr;
  QTimer *m_countdownTimer = nullptr;
  QTimer *m_stopGuard = nullptr;
  /// 0 = pendiente terminate, 1 = pendiente kill, 2 = ya se mató.
  int m_stopStage = 0;
  int m_elapsed = 0;
  int m_countdownSecs = 3;
  int m_countdownLeft = 0;
  bool m_wantCamera = false;
  bool m_wantMic = true;
  bool m_customCountdown = false;
  bool m_capsProbeRunning = false;
};
