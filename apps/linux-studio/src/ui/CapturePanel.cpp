#include "ui/CapturePanel.h"
#include "engine/EngineBridge.h"

#include <QLabel>
#include <QMessageBox>
#include <QProcess>
#include <QPushButton>
#include <QStandardPaths>
#include <QVBoxLayout>
#include <QDateTime>
#include <QDir>
#include <QFileInfo>
#include <QFile>

CapturePanel::CapturePanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->addWidget(new QLabel(
      QStringLiteral("Captura Wayland: xdg-desktop-portal (si está activo) → wf-recorder → "
                     "gpu-screen-recorder → PipeWire/ffmpeg"),
      this));
  auto *start = new QPushButton(QStringLiteral("Grabar pantalla"), this);
  auto *stop = new QPushButton(QStringLiteral("Detener"), this);
  lay->addWidget(start);
  lay->addWidget(stop);
  lay->addStretch();
  m_proc = new QProcess(this);
  connect(start, &QPushButton::clicked, this, &CapturePanel::startCapture);
  connect(stop, &QPushButton::clicked, this, &CapturePanel::stopCapture);
  connect(m_proc, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
          this, &CapturePanel::onProcFinished);
}

enum class CaptureBackend { WfRecorderPortal, WfRecorder, GpuScreenRecorder, PipeWireFfmpeg };

static bool portalLikelyAvailable() {
  return !QStandardPaths::findExecutable(QStringLiteral("xdg-desktop-portal")).isEmpty() ||
         qEnvironmentVariable("XDG_SESSION_TYPE") == QLatin1String("wayland");
}

static CaptureBackend detectBackend(QString *program, bool *usePortal) {
  *usePortal = false;
  if (!QStandardPaths::findExecutable(QStringLiteral("wf-recorder")).isEmpty()) {
    *program = QStringLiteral("wf-recorder");
    if (portalLikelyAvailable()) {
      *usePortal = true;
      return CaptureBackend::WfRecorderPortal;
    }
    return CaptureBackend::WfRecorder;
  }
  if (!QStandardPaths::findExecutable(QStringLiteral("gpu-screen-recorder")).isEmpty()) {
    *program = QStringLiteral("gpu-screen-recorder");
    return CaptureBackend::GpuScreenRecorder;
  }
  if (qEnvironmentVariable("XDG_SESSION_TYPE") == QLatin1String("wayland") &&
      !QStandardPaths::findExecutable(QStringLiteral("ffmpeg")).isEmpty()) {
    *program = QStringLiteral("ffmpeg");
    return CaptureBackend::PipeWireFfmpeg;
  }
  *program = QString();
  return CaptureBackend::WfRecorder;
}

void CapturePanel::startCapture() {
  if (m_proc->state() != QProcess::NotRunning)
    return;

  QString program;
  bool usePortal = false;
  const CaptureBackend backend = detectBackend(&program, &usePortal);
  if (program.isEmpty()) {
    QMessageBox::warning(
        this, QStringLiteral("Capture"),
        QStringLiteral("No hay backend de captura.\n\nInstala uno de:\n"
                       "• wf-recorder (Wayland/Sway/Hyprland)\n"
                       "• gpu-screen-recorder\n"
                       "• xdg-desktop-portal + PipeWire (Wayland)"));
    return;
  }

  const QString root = EngineBridge::dataRoot();
  QDir().mkpath(root + QStringLiteral("/uploads/capture"));
  m_path = root + QStringLiteral("/uploads/capture/rec_") +
           QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd_hhmmss")) +
           QStringLiteral(".mp4");
  m_backend = program;

  switch (backend) {
  case CaptureBackend::WfRecorderPortal:
    m_proc->start(program, {QStringLiteral("-p"), QStringLiteral("-f"), m_path});
    break;
  case CaptureBackend::WfRecorder:
    m_proc->start(program, {QStringLiteral("-f"), m_path});
    break;
  case CaptureBackend::GpuScreenRecorder:
    m_proc->start(program, {QStringLiteral("-o"), m_path});
    break;
  case CaptureBackend::PipeWireFfmpeg:
    m_proc->start(program,
                  {QStringLiteral("-y"),
                   QStringLiteral("-f"),
                   QStringLiteral("pipewire"),
                   QStringLiteral("-i"),
                   QStringLiteral("0"),
                   QStringLiteral("-c:v"),
                   QStringLiteral("libx264"),
                   QStringLiteral("-preset"),
                   QStringLiteral("ultrafast"),
                   m_path});
    break;
  }

  if (!m_proc->waitForStarted(3000)) {
    QMessageBox::warning(
        this, QStringLiteral("Capture"),
        QStringLiteral("No se pudo iniciar %1.\nComprueba Portal/PipeWire o instala wf-recorder.")
            .arg(program));
    m_path.clear();
  }
}

void CapturePanel::stopCapture() {
  if (m_proc->state() == QProcess::NotRunning)
    return;
  if (m_backend == QStringLiteral("wf-recorder")) {
    m_proc->kill();
  } else {
    m_proc->terminate();
  }
  if (!m_proc->waitForFinished(5000))
    m_proc->kill();
}

void CapturePanel::onProcFinished(int, QProcess::ExitStatus) {
  if (QFileInfo::exists(m_path) && QFileInfo(m_path).size() > 0)
    emit recordingFinished(m_path);
  else if (!m_path.isEmpty())
    QMessageBox::warning(this, QStringLiteral("Capture"),
                         QStringLiteral("La grabación no produjo un archivo válido."));
  m_path.clear();
  m_backend.clear();
}
