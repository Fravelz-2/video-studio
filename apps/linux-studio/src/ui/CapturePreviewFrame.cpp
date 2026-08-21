#include "ui/CapturePreviewFrame.h"
#include "preview/MpvWidget.h"
#include "ui/CaptureBackend.h"

#include <QCamera>
#include <QDir>
#include <QGuiApplication>
#include <QLabel>
#include <QMediaCaptureSession>
#include <QMediaDevices>
#include <QPixmap>
#include <QProcess>
#include <QScreen>
#include <QTimer>
#include <QVBoxLayout>
#include <QVideoWidget>

CapturePreviewFrame::CapturePreviewFrame(CapturePreviewRole role, QWidget *parent)
    : QWidget(parent), m_role(role) {
  setObjectName(QStringLiteral("CapturePreviewFrame"));
  setMinimumHeight(role == CapturePreviewRole::Camera ? 132 : 160);
  setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Expanding);

  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(0, 0, 0, 0);
  lay->setSpacing(0);

  m_placeholder = new QWidget(this);
  auto *ph = new QVBoxLayout(m_placeholder);
  ph->setContentsMargins(12, 12, 12, 12);
  ph->setSpacing(4);
  ph->addStretch(1);
  m_idleTitle = new QLabel(this);
  m_idleTitle->setObjectName(QStringLiteral("CaptureIdleTitle"));
  m_idleTitle->setAlignment(Qt::AlignCenter);
  m_idleTitle->setWordWrap(true);
  m_idleSub = new QLabel(this);
  m_idleSub->setObjectName(QStringLiteral("MutedLabel"));
  m_idleSub->setAlignment(Qt::AlignCenter);
  m_idleSub->setWordWrap(true);
  ph->addWidget(m_idleTitle);
  ph->addWidget(m_idleSub);
  ph->addStretch(1);
  lay->addWidget(m_placeholder, 1);

  if (role == CapturePreviewRole::Screen) {
    m_countdown = new QLabel(this);
    m_countdown->setObjectName(QStringLiteral("CaptureCountdown"));
    m_countdown->setAlignment(Qt::AlignCenter);
    m_countdown->hide();
    lay->addWidget(m_countdown, 1);

    m_live = new QLabel(this);
    m_live->setObjectName(QStringLiteral("CaptureLiveThumb"));
    m_live->setAlignment(Qt::AlignCenter);
    m_live->setScaledContents(false);
    m_live->setMinimumSize(16, 16);
    m_live->hide();
    lay->addWidget(m_live, 1);

    m_liveTempPath = QDir::temp().filePath(
        QStringLiteral("video-studio-screen-%1.jpg").arg(quintptr(this), 0, 16));
    m_liveTimer = new QTimer(this);
    m_liveTimer->setInterval(screenLivePreviewIntervalMs());
    connect(m_liveTimer, &QTimer::timeout, this, &CapturePreviewFrame::tickLiveCapture);
    m_grim = new QProcess(this);
    connect(m_grim, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished), this,
            [this](int code, QProcess::ExitStatus) {
              m_liveBusy = false;
              if (code == 0)
                loadGrimResult();
            });

    setIdleCopy(QStringLiteral("Grabación de pantalla"),
                QStringLiteral("Sin fuente seleccionada"));
  } else {
    m_cam = new QVideoWidget(this);
    m_cam->setObjectName(QStringLiteral("CaptureCamOverlay"));
    m_cam->hide();
    lay->addWidget(m_cam, 1);
    setIdleCopy(QStringLiteral("Vista de cámara"), QStringLiteral("Desactivada"));
    emit cameraAvailabilityChanged(hasCamera());
  }
}

void CapturePreviewFrame::setIdleCopy(const QString &title, const QString &subtitle) {
  setPlaceholder(title, subtitle);
}

void CapturePreviewFrame::setPlaceholder(const QString &title, const QString &subtitle) {
  if (m_idleTitle)
    m_idleTitle->setText(title);
  if (m_idleSub)
    m_idleSub->setText(subtitle);
}

bool CapturePreviewFrame::hasCamera() const { return !QMediaDevices::videoInputs().isEmpty(); }

void CapturePreviewFrame::setLiveOutput(const QString &outputName) {
  if (m_role != CapturePreviewRole::Screen)
    return;
  if (m_liveOutput == outputName) {
    if (!outputName.isEmpty() && m_liveTimer && !m_liveTimer->isActive()) {
      m_liveTimer->start();
      tickLiveCapture();
    }
    return;
  }
  m_liveOutput = outputName;
  if (outputName.isEmpty()) {
    stopLiveProcess();
    if (m_liveTimer)
      m_liveTimer->stop();
    m_hasLiveFrame = false;
    if (m_live)
      m_live->clear();
    syncVisible();
    return;
  }
  if (m_liveTimer) {
    m_liveTimer->start();
    tickLiveCapture();
  }
}

void CapturePreviewFrame::stopLiveProcess() {
  if (!m_grim)
    return;
  if (m_grim->state() != QProcess::NotRunning) {
    m_grim->kill();
    m_grim->waitForFinished(500);
  }
  m_liveBusy = false;
}

void CapturePreviewFrame::tickLiveCapture() {
  if (m_role != CapturePreviewRole::Screen || m_liveOutput.isEmpty() || m_liveBusy)
    return;

  const QString program = screenPreviewProgram();
  if (!program.isEmpty()) {
    if (!m_grim || m_grim->state() != QProcess::NotRunning)
      return;
    m_liveBusy = true;
    m_grim->start(program, screenPreviewArgs(m_liveOutput, m_liveTempPath));
    return;
  }

  // X11 / sin grim: captura Qt del QScreen.
  QScreen *target = nullptr;
  for (QScreen *s : QGuiApplication::screens()) {
    if (s && s->name() == m_liveOutput) {
      target = s;
      break;
    }
  }
  if (!target)
    target = QGuiApplication::primaryScreen();
  if (!target)
    return;
  const QPixmap px = target->grabWindow(0);
  if (!px.isNull())
    applyLivePixmap(px);
}

void CapturePreviewFrame::loadGrimResult() {
  QPixmap px(m_liveTempPath);
  if (!px.isNull())
    applyLivePixmap(px);
}

void CapturePreviewFrame::applyLivePixmap(const QPixmap &px) {
  if (!m_live || px.isNull())
    return;
  m_hasLiveFrame = true;
  const QSize area = m_live->size().expandedTo(QSize(8, 8));
  m_live->setPixmap(px.scaled(area, Qt::KeepAspectRatio, Qt::FastTransformation));
  syncVisible();
}

void CapturePreviewFrame::startScreenPreview(const QString &path) {
  if (m_role != CapturePreviewRole::Screen || path.isEmpty())
    return;
  setRecordingActive(true);
  // Miniatura en vivo ya cubre el pozo; no abrir mpv sobre el .ts creciente.
  if (m_hasLiveFrame || !m_liveOutput.isEmpty())
    return;
  ensureScreenPlayer();
  if (!m_player)
    return;
  m_playerLoaded = true;
  m_player->loadGrowingFile(path);
  syncVisible();
}

void CapturePreviewFrame::ensureScreenPlayer() {
  if (m_player || m_role != CapturePreviewRole::Screen)
    return;
  m_player = new MpvWidget(this);
  m_player->setObjectName(QStringLiteral("PreviewWell"));
  m_player->setMinimumSize(16, 16);
  m_player->hide();
  if (auto *lay = qobject_cast<QVBoxLayout *>(layout()))
    lay->addWidget(m_player, 1);
}

void CapturePreviewFrame::stopScreenPreview() {
  if (m_role != CapturePreviewRole::Screen)
    return;
  m_playerLoaded = false;
  setRecordingActive(false);
  if (m_player)
    m_player->stopPlayback();
}

void CapturePreviewFrame::setRecordingActive(bool on) {
  if (m_role != CapturePreviewRole::Screen)
    return;
  m_previewActive = on;
  if (on && !m_hasLiveFrame)
    setPlaceholder(QStringLiteral("Grabación de pantalla"), QStringLiteral("Grabando…"));
  syncVisible();
}

void CapturePreviewFrame::setCountdown(int seconds) {
  if (m_role != CapturePreviewRole::Screen)
    return;
  m_countdownSec = seconds;
  if (m_countdown) {
    if (seconds >= 0)
      m_countdown->setText(QString::number(seconds));
    else
      m_countdown->clear();
  }
  syncVisible();
}

void CapturePreviewFrame::setCameraEnabled(bool on) {
  if (m_role != CapturePreviewRole::Camera) {
    emit cameraToggled(false);
    return;
  }
  if (on && !hasCamera()) {
    setPlaceholder(QStringLiteral("Vista de cámara"), QStringLiteral("Sin webcam"));
    emit cameraToggled(false);
    syncVisible();
    return;
  }
  if (m_cameraOn == on) {
    syncVisible();
    return;
  }
  m_cameraOn = on;
  if (on) {
    ensureCamera();
    if (m_camera) {
      QTimer::singleShot(0, this, [this] {
        if (m_cameraOn && m_camera)
          m_camera->start();
      });
    }
    setPlaceholder(QStringLiteral("Vista de cámara"), QStringLiteral("En vivo"));
  } else {
    if (m_camera)
      m_camera->stop();
    setPlaceholder(QStringLiteral("Vista de cámara"), QStringLiteral("Desactivada"));
  }
  syncVisible();
  emit cameraToggled(on);
}

void CapturePreviewFrame::ensureCamera() {
  if (m_camera || !hasCamera() || !m_cam)
    return;
  const auto devices = QMediaDevices::videoInputs();
  if (devices.isEmpty())
    return;
  m_camera = new QCamera(devices.first(), this);
  m_session = new QMediaCaptureSession(this);
  m_session->setCamera(m_camera);
  m_session->setVideoOutput(m_cam);
}

void CapturePreviewFrame::syncVisible() {
  const bool counting = m_role == CapturePreviewRole::Screen && m_countdownSec >= 0;
  const bool liveCam = m_role == CapturePreviewRole::Camera && m_cameraOn;
  const bool liveThumb = m_role == CapturePreviewRole::Screen && m_hasLiveFrame && m_live;
  const bool liveScreen = m_role == CapturePreviewRole::Screen && m_previewActive &&
                          m_playerLoaded && m_player && !liveThumb;
  if (m_countdown)
    m_countdown->setVisible(counting);
  if (m_live)
    m_live->setVisible(liveThumb && !counting);
  if (m_player)
    m_player->setVisible(liveScreen && !counting);
  if (m_cam)
    m_cam->setVisible(liveCam);
  if (m_placeholder)
    m_placeholder->setVisible(!counting && !liveCam && !liveThumb && !liveScreen);
}
