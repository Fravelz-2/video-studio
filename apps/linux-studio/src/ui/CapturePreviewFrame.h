#pragma once

#include <QWidget>

class QLabel;
class QCamera;
class QMediaCaptureSession;
class QVideoWidget;
class MpvWidget;

/// Vista previa embebida de la grabación en curso + overlay opcional de webcam.
class CapturePreviewFrame : public QWidget {
  Q_OBJECT
public:
  explicit CapturePreviewFrame(QWidget *parent = nullptr);

  void startScreenPreview(const QString &path);
  void stopScreenPreview();
  void setCameraEnabled(bool on);
  bool cameraEnabled() const { return m_cameraOn; }
  bool hasCamera() const;

signals:
  void cameraAvailabilityChanged(bool available);
  void cameraToggled(bool on);

protected:
  void resizeEvent(QResizeEvent *event) override;

private:
  void syncGeometry();
  void setPlaceholderVisible(bool on);
  void ensureCamera();

  MpvWidget *m_player = nullptr;
  QLabel *m_placeholder = nullptr;
  QVideoWidget *m_cam = nullptr;
  QCamera *m_camera = nullptr;
  QMediaCaptureSession *m_session = nullptr;
  bool m_cameraOn = false;
  bool m_previewActive = false;
};
