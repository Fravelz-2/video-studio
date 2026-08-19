#include "ui/CapturePreviewFrame.h"
#include "preview/MpvWidget.h"

#include <QCamera>
#include <QMediaCaptureSession>
#include <QMediaDevices>
#include <QLabel>
#include <QResizeEvent>
#include <QVideoWidget>

CapturePreviewFrame::CapturePreviewFrame(QWidget *parent) : QWidget(parent) {
  setObjectName(QStringLiteral("CapturePreviewFrame"));
  setMinimumHeight(200);

  m_player = new MpvWidget(this);
  m_player->setObjectName(QStringLiteral("PreviewWell"));

  m_placeholder = new QLabel(QStringLiteral("Vista previa al grabar"), this);
  m_placeholder->setObjectName(QStringLiteral("MutedLabel"));
  m_placeholder->setAlignment(Qt::AlignCenter);
  m_placeholder->setWordWrap(true);

  m_cam = new QVideoWidget(this);
  m_cam->setObjectName(QStringLiteral("CaptureCamOverlay"));
  m_cam->hide();

  emit cameraAvailabilityChanged(hasCamera());
}

bool CapturePreviewFrame::hasCamera() const {
  return !QMediaDevices::videoInputs().isEmpty();
}

void CapturePreviewFrame::startScreenPreview(const QString &path) {
  if (path.isEmpty() || !m_player)
    return;
  m_previewActive = true;
  setPlaceholderVisible(false);
  m_player->loadGrowingFile(path);
  if (m_cameraOn)
    ensureCamera();
}

void CapturePreviewFrame::stopScreenPreview() {
  m_previewActive = false;
  if (m_player)
    m_player->stopPlayback();
  setPlaceholderVisible(true);
  if (m_camera && m_cameraOn)
    m_camera->stop();
}

void CapturePreviewFrame::setCameraEnabled(bool on) {
  if (on && !hasCamera()) {
    emit cameraToggled(false);
    return;
  }
  if (m_cameraOn == on)
    return;
  m_cameraOn = on;
  if (on) {
    ensureCamera();
    if (m_camera)
      m_camera->start();
    if (m_cam)
      m_cam->show();
  } else {
    if (m_camera)
      m_camera->stop();
    if (m_cam)
      m_cam->hide();
  }
  syncGeometry();
  emit cameraToggled(on);
}

void CapturePreviewFrame::ensureCamera() {
  if (m_camera || !hasCamera())
    return;
  const auto devices = QMediaDevices::videoInputs();
  if (devices.isEmpty())
    return;
  m_camera = new QCamera(devices.first(), this);
  m_session = new QMediaCaptureSession(this);
  m_session->setCamera(m_camera);
  m_session->setVideoOutput(m_cam);
}

void CapturePreviewFrame::setPlaceholderVisible(bool on) {
  if (m_placeholder)
    m_placeholder->setVisible(on);
}

void CapturePreviewFrame::resizeEvent(QResizeEvent *event) {
  QWidget::resizeEvent(event);
  syncGeometry();
}

void CapturePreviewFrame::syncGeometry() {
  const QRect r = rect();
  if (m_player)
    m_player->setGeometry(r);
  if (m_placeholder)
    m_placeholder->setGeometry(r);
  if (m_cam) {
    const int camW = qMax(120, r.width() / 4);
    const int camH = camW * 9 / 16;
    m_cam->setGeometry(r.width() - camW - 8, r.height() - camH - 8, camW, camH);
    if (m_cameraOn)
      m_cam->raise();
  }
}
