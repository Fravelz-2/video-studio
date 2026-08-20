#include "ui/CapturePanel.h"
#include "engine/EngineBridge.h"
#include "ui/CaptureBackend.h"
#include "ui/CapturePreviewFrame.h"
#include "ui/PanelHeader.h"
#include "ui/PortalScreencast.h"

#include <QDateTime>
#include <QDir>
#include <QFileInfo>
#include <QLabel>
#include <QMessageBox>
#include <QProcess>
#include <QPushButton>
#include <QSignalBlocker>
#include <QTimer>
#include <QToolButton>
#include <QVBoxLayout>

#include <csignal>
#include <fcntl.h>
#include <unistd.h>

CapturePanel::CapturePanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(8, 8, 8, 8);
  lay->setSpacing(8);
  lay->addWidget(new PanelHeader(QStringLiteral("Grabar"),
                                 QStringLiteral("Pantalla con wf-recorder, gpu-screen-recorder o ffmpeg"),
                                 this));
  auto *intro = new QLabel(
      QStringLiteral("Graba la pantalla. Al terminar, el archivo se importa y se abre Auto."),
      this);
  intro->setObjectName(QStringLiteral("MutedLabel"));
  intro->setWordWrap(true);
  lay->addWidget(intro);
  m_start = new QPushButton(QStringLiteral("Grabar pantalla"), this);
  m_start->setObjectName(QStringLiteral("AccentButton"));
  m_stop = new QPushButton(QStringLiteral("Detener"), this);
  m_stop->setEnabled(false);
  m_camToggle = new QToolButton(this);
  m_camToggle->setObjectName(QStringLiteral("ToolToggle"));
  m_camToggle->setText(QStringLiteral("Cámara"));
  m_camToggle->setCheckable(true);
  m_camToggle->setToolTip(QStringLiteral("Mostrar webcam en la esquina de la vista previa"));
  m_status = new QLabel(this);
  m_status->setObjectName(QStringLiteral("MutedLabel"));
  m_status->setWordWrap(true);
  m_preview = new CapturePreviewFrame(this);
  lay->addWidget(m_start);
  lay->addWidget(m_stop);
  lay->addWidget(m_camToggle);
  lay->addWidget(m_preview, 1);
  lay->addWidget(m_status);
  m_proc = new QProcess(this);
  m_proc->setProcessChannelMode(QProcess::MergedChannels);
  m_portal = new PortalScreencast(this);
  m_timer = new QTimer(this);
  m_previewDelay = new QTimer(this);
  m_previewDelay->setSingleShot(true);
  connect(m_previewDelay, &QTimer::timeout, this, &CapturePanel::startScreenPreview);
  connect(m_camToggle, &QToolButton::toggled, this, [this](bool on) {
    m_wantCamera = on;
    setCameraEnabled(on);
  });
  connect(m_preview, &CapturePreviewFrame::cameraAvailabilityChanged, this, [this](bool ok) {
    if (m_camToggle)
      m_camToggle->setEnabled(ok);
    if (!ok && m_camToggle && m_camToggle->isChecked()) {
      QSignalBlocker block(m_camToggle);
      m_camToggle->setChecked(false);
      m_wantCamera = false;
    }
  });
  if (m_camToggle)
    m_camToggle->setEnabled(m_preview && m_preview->hasCamera());
  connect(m_timer, &QTimer::timeout, this, [this] {
    ++m_elapsed;
    qint64 bytes = 0;
    if (!m_path.isEmpty())
      bytes = QFileInfo(m_path).size();
    if (m_status && m_proc->state() == QProcess::Running) {
      m_status->setText(bytes > 0
                            ? QStringLiteral("Grabando… %1 s · %2 KB").arg(m_elapsed).arg(bytes / 1024)
                            : QStringLiteral("Grabando… %1 s").arg(m_elapsed));
    }
    emit recordingProgress(bytes);
  });
  connect(m_start, &QPushButton::clicked, this, &CapturePanel::startCapture);
  connect(m_stop, &QPushButton::clicked, this, &CapturePanel::stopCapture);
  connect(m_proc, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
          this, &CapturePanel::onProcFinished);
  connect(m_proc, &QProcess::started, this, [this] {
    m_elapsed = 0;
    setBusy(true);
    if (m_status)
      m_status->setText(QStringLiteral("Grabando… 0 s"));
    if (m_timer)
      m_timer->start(1000);
    if (m_previewDelay)
      m_previewDelay->start(1200);
    if (m_wantCamera)
      setCameraEnabled(true);
  });
  connect(m_proc, &QProcess::errorOccurred, this, [this](QProcess::ProcessError err) {
    if (err != QProcess::FailedToStart)
      return;
    if (m_timer)
      m_timer->stop();
    stopScreenPreview();
    setBusy(false);
    if (m_status)
      m_status->setText(QStringLiteral("Error: no se pudo iniciar la captura."));
  });
  applyIdleStatus();
}

void CapturePanel::applyIdleStatus() {
  const CaptureChoice choice = chooseCaptureBackend(probeCaptureCaps());
  if (m_status) {
    m_status->setText(choice.kind == CaptureKind::None
                          ? QStringLiteral("Falta wf-recorder (pacman -S wf-recorder).")
                          : QStringLiteral("Listo · %1").arg(captureKindLabel(choice.kind)));
  }
}

void CapturePanel::setBusy(bool recording) {
  if (m_start)
    m_start->setEnabled(!recording);
  if (m_stop)
    m_stop->setEnabled(recording);
}

void CapturePanel::startScreenPreview() {
  if (m_path.isEmpty() || !m_preview)
    return;
  if (!QFileInfo::exists(m_path))
    return;
  m_preview->startScreenPreview(m_path);
}

void CapturePanel::stopScreenPreview() {
  if (m_previewDelay)
    m_previewDelay->stop();
  if (m_preview)
    m_preview->stopScreenPreview();
  setCameraEnabled(false);
  if (m_camToggle) {
    QSignalBlocker block(m_camToggle);
    m_camToggle->setChecked(false);
  }
  m_wantCamera = false;
}

void CapturePanel::setCameraEnabled(bool on) {
  if (!m_preview)
    return;
  m_preview->setCameraEnabled(on);
  if (m_camToggle && m_camToggle->isChecked() != on) {
    QSignalBlocker block(m_camToggle);
    m_camToggle->setChecked(on);
  }
}

void CapturePanel::startCapture() {
  if (m_proc->state() != QProcess::NotRunning)
    return;

  const CaptureChoice choice = chooseCaptureBackend(probeCaptureCaps());
  if (choice.kind == CaptureKind::None) {
    QMessageBox::warning(this, QStringLiteral("Grabar"), captureMissingHint());
    applyIdleStatus();
    return;
  }

  const QString root = EngineBridge::dataRoot();
  QDir().mkpath(root + QStringLiteral("/uploads/capture"));
  const QString stamp = QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd_hhmmss"));
  QString ext;
  switch (choice.kind) {
  case CaptureKind::PortalGst:
    ext = QStringLiteral(".ogv");
    break;
  case CaptureKind::GpuScreenRecorder:
    ext = QStringLiteral(".mp4");
    break;
  default:
    ext = QStringLiteral(".mkv");
    break;
  }
  m_path = root + QStringLiteral("/uploads/capture/rec_") + stamp + ext;
  m_kind = choice.kind;

  QString program = choice.program;
  QStringList args;
  int inheritFd = -1;

  switch (choice.kind) {
  case CaptureKind::WfRecorder:
    // wf-recorder infiere el muxer por extensión (.mkv → matroska). `-m mkv` falla en ffmpeg.
    args = {QStringLiteral("-f"), m_path};
    break;
  case CaptureKind::WlScreenrec:
    args = {QStringLiteral("-f"), m_path};
    break;
  case CaptureKind::GpuScreenRecorder:
    args = {QStringLiteral("-w"), QStringLiteral("screen"), QStringLiteral("-o"), m_path};
    break;
  case CaptureKind::PipeWireFfmpeg:
    if (m_status)
      m_status->setText(QStringLiteral("Esperando permiso del portal…"));
    args = {QStringLiteral("-y"),
            QStringLiteral("-f"),
            QStringLiteral("pipewire"),
            QStringLiteral("-i"),
            QStringLiteral("0"),
            QStringLiteral("-c:v"),
            QStringLiteral("libx264"),
            QStringLiteral("-preset"),
            QStringLiteral("ultrafast"),
            QStringLiteral("-f"),
            QStringLiteral("matroska"),
            m_path};
    break;
  case CaptureKind::X11Ffmpeg: {
    QString display = qEnvironmentVariable("DISPLAY");
    if (display.isEmpty())
      display = QStringLiteral(":0");
    args = {QStringLiteral("-y"),
            QStringLiteral("-f"),
            QStringLiteral("x11grab"),
            QStringLiteral("-i"),
            display,
            QStringLiteral("-c:v"),
            QStringLiteral("libx264"),
            QStringLiteral("-preset"),
            QStringLiteral("ultrafast"),
            QStringLiteral("-pix_fmt"),
            QStringLiteral("yuv420p"),
            QStringLiteral("-f"),
            QStringLiteral("matroska"),
            m_path};
    break;
  }
  case CaptureKind::PortalGst: {
    if (m_status)
      m_status->setText(QStringLiteral("Elige la pantalla o región…"));
    QString portalErr;
    if (!m_portal->start(&portalErr)) {
      QMessageBox::warning(this, QStringLiteral("Grabar"),
                           portalErr.isEmpty() ? QStringLiteral("No se pudo abrir el portal de captura.")
                                               : portalErr);
      applyIdleStatus();
      m_path.clear();
      m_kind = CaptureKind::None;
      return;
    }
    inheritFd = m_portal->pipewireFd();
    args = {QStringLiteral("-e"),
            QStringLiteral("pipewiresrc"),
            QStringLiteral("fd=3"),
            QStringLiteral("do-timestamp=true"),
            QStringLiteral("path=%1").arg(m_portal->nodeId()),
            QStringLiteral("!"),
            QStringLiteral("videoconvert"),
            QStringLiteral("!"),
            QStringLiteral("theoraenc"),
            QStringLiteral("!"),
            QStringLiteral("oggmux"),
            QStringLiteral("!"),
            QStringLiteral("filesink"),
            QStringLiteral("location=%1").arg(m_path)};
    break;
  }
  case CaptureKind::None:
    return;
  }

  if (inheritFd >= 0) {
    m_proc->setChildProcessModifier([inheritFd] {
      if (dup2(inheritFd, 3) < 0)
        return;
      fcntl(3, F_SETFD, 0);
    });
    QProcess::UnixProcessParameters params;
    params.flags = QProcess::UnixProcessFlag::CloseFileDescriptors;
    params.lowestFileDescriptorToClose = 4;
    m_proc->setUnixProcessParameters(params);
  } else {
    m_proc->setChildProcessModifier({});
    m_proc->setUnixProcessParameters(QProcess::UnixProcessFlags{});
  }

  m_proc->start(program, args);
  if (!m_proc->waitForStarted(4000)) {
    const QString err = QString::fromUtf8(m_proc->readAll()).trimmed();
    QMessageBox::warning(
        this, QStringLiteral("Grabar"),
        QStringLiteral("No se pudo iniciar %1.\n%2")
            .arg(program, err.isEmpty() ? QStringLiteral("Instala wf-recorder si puedes.") : err));
    if (m_portal)
      m_portal->closeSession();
    stopScreenPreview();
    applyIdleStatus();
    m_path.clear();
    m_kind = CaptureKind::None;
    setBusy(false);
  }
}

void CapturePanel::stopCapture() {
  if (m_proc->state() == QProcess::NotRunning)
    return;
  if (m_kind == CaptureKind::PortalGst) {
    const qint64 pid = m_proc->processId();
    if (pid > 0)
      ::kill(static_cast<pid_t>(pid), SIGINT);
    if (!m_proc->waitForFinished(8000)) {
      m_proc->terminate();
      if (!m_proc->waitForFinished(3000)) {
        m_proc->kill();
        m_proc->waitForFinished(2000);
      }
    }
    return;
  }
  m_proc->terminate();
  if (!m_proc->waitForFinished(8000)) {
    m_proc->kill();
    m_proc->waitForFinished(2000);
  }
}

void CapturePanel::onProcFinished(int, QProcess::ExitStatus) {
  if (m_timer)
    m_timer->stop();
  stopScreenPreview();
  setBusy(false);
  m_elapsed = 0;
  const QString log = QString::fromUtf8(m_proc->readAll()).trimmed();
  if (m_portal)
    m_portal->closeSession();
  if (QFileInfo::exists(m_path) && QFileInfo(m_path).size() > 0) {
    m_lastPath = m_path;
    emit recordingFinished(m_path);
    applyIdleStatus();
  } else if (!m_path.isEmpty()) {
    QString msg = QStringLiteral("La grabación no produjo un archivo válido.");
    if (!log.isEmpty())
      msg += QStringLiteral("\n\n") + log.right(600);
    QMessageBox::warning(this, QStringLiteral("Grabar"), msg);
    applyIdleStatus();
  } else
    applyIdleStatus();
  m_path.clear();
  m_kind = CaptureKind::None;
}
