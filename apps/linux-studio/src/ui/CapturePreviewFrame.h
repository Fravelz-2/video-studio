#pragma once

#include <QWidget>

class QLabel;
class QCamera;
class QMediaCaptureSession;
class QVideoWidget;
class QTimer;
class QProcess;
class QPixmap;
class MpvWidget;

enum class CapturePreviewRole { Screen, Camera };

/// Un pozo: pantalla (miniatura en vivo + fallback archivo) o webcam. Sin PiP combinado.
class CapturePreviewFrame : public QWidget {
  Q_OBJECT
public:
  explicit CapturePreviewFrame(CapturePreviewRole role, QWidget *parent = nullptr);

  /// Salida compositor (p. ej. eDP-1). Vacío detiene la miniatura en vivo.
  void setLiveOutput(const QString &outputName);
  void startScreenPreview(const QString &path);
  void stopScreenPreview();
  void setRecordingActive(bool on);
  void setCameraEnabled(bool on);
  void setIdleCopy(const QString &title, const QString &subtitle);
  void setCountdown(int seconds);
  bool cameraEnabled() const { return m_cameraOn; }
  bool hasCamera() const;
  bool hasLiveFrame() const { return m_hasLiveFrame; }
  CapturePreviewRole role() const { return m_role; }

signals:
  void cameraAvailabilityChanged(bool available);
  void cameraToggled(bool on);

private:
  void syncVisible();
  void ensureCamera();
  void ensureScreenPlayer();
  void setPlaceholder(const QString &title, const QString &subtitle);
  void tickLiveCapture();
  void loadGrimResult();
  void applyLivePixmap(const QPixmap &px);
  void stopLiveProcess();

  CapturePreviewRole m_role = CapturePreviewRole::Screen;
  MpvWidget *m_player = nullptr;
  QWidget *m_placeholder = nullptr;
  QLabel *m_idleTitle = nullptr;
  QLabel *m_idleSub = nullptr;
  QLabel *m_countdown = nullptr;
  QLabel *m_live = nullptr;
  QVideoWidget *m_cam = nullptr;
  QCamera *m_camera = nullptr;
  QMediaCaptureSession *m_session = nullptr;
  QTimer *m_liveTimer = nullptr;
  QProcess *m_grim = nullptr;
  QString m_liveOutput;
  QString m_liveTempPath;
  bool m_cameraOn = false;
  bool m_previewActive = false;
  bool m_playerLoaded = false;
  bool m_hasLiveFrame = false;
  bool m_liveBusy = false;
  int m_countdownSec = -1;
};
