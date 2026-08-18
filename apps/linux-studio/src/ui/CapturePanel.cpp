#include "ui/CapturePanel.h"
#include "engine/EngineBridge.h"

#include <QLabel>
#include <QMessageBox>
#include <QProcess>
#include <QPushButton>
#include <QStandardPaths>
#include <QTimer>
#include <QVBoxLayout>
#include <QDateTime>
#include <QDir>
#include <QFileInfo>
#include <QFile>

CapturePanel::CapturePanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->addWidget(new QLabel(
      QStringLiteral("Graba la pantalla (wf-recorder u otra herramienta disponible)."),
      this));
  auto *start = new QPushButton(QStringLiteral("Grabar pantalla"), this);
  auto *stop = new QPushButton(QStringLiteral("Detener"), this);
  m_status = new QLabel(QStringLiteral("Listo"), this);
  m_status->setObjectName(QStringLiteral("MutedLabel"));
  lay->addWidget(start);
  lay->addWidget(stop);
  lay->addWidget(m_status);
  lay->addStretch();
  m_proc = new QProcess(this);
  m_timer = new QTimer(this);
  connect(m_timer, &QTimer::timeout, this, [this] {
    ++m_elapsed;
    if (m_status)
      m_status->setText(QStringLiteral("Grabando… %1 s").arg(m_elapsed));
  });
  connect(start, &QPushButton::clicked, this, &CapturePanel::startCapture);
  connect(stop, &QPushButton::clicked, this, &CapturePanel::stopCapture);
  connect(m_proc, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
          this, &CapturePanel::onProcFinished);
}

enum class CaptureBackend { WfRecorder, GpuScreenRecorder, PipeWireFfmpeg };

static CaptureBackend detectBackend(QString *program) {
  if (!QStandardPaths::findExecutable(QStringLiteral("wf-recorder")).isEmpty()) {
    *program = QStringLiteral("wf-recorder");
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
  const CaptureBackend backend = detectBackend(&program);
  if (program.isEmpty()) {
    QMessageBox::warning(
        this, QStringLiteral("Captura"),
        QStringLiteral("No hay backend de captura.\n\nInstala uno de:\n"
                       "• wf-recorder (Wayland/Sway/Hyprland)\n"
                       "• gpu-screen-recorder\n"
                       "• ffmpeg + PipeWire (Wayland)"));
    return;
  }

  const QString root = EngineBridge::dataRoot();
  QDir().mkpath(root + QStringLiteral("/uploads/capture"));
  m_path = root + QStringLiteral("/uploads/capture/rec_") +
           QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd_hhmmss")) +
           QStringLiteral(".mp4");
  m_backend = program;

  switch (backend) {
  case CaptureBackend::WfRecorder:
    m_proc->start(program, {QStringLiteral("-f"), m_path});
    break;
  case CaptureBackend::GpuScreenRecorder:
    m_proc->start(program,
                  {QStringLiteral("-w"), QStringLiteral("screen"), QStringLiteral("-o"), m_path});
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
        this, QStringLiteral("Captura"),
        QStringLiteral("No se pudo iniciar %1.\nComprueba PipeWire o instala wf-recorder.")
            .arg(program));
    m_path.clear();
    return;
  }
  m_elapsed = 0;
  if (m_status)
    m_status->setText(QStringLiteral("Grabando… 0 s"));
  if (m_timer)
    m_timer->start(1000);
}

void CapturePanel::stopCapture() {
  if (m_proc->state() == QProcess::NotRunning)
    return;
  m_proc->terminate();
  if (!m_proc->waitForFinished(8000)) {
    m_proc->kill();
    m_proc->waitForFinished(2000);
  }
}

void CapturePanel::onProcFinished(int, QProcess::ExitStatus) {
  if (m_timer)
    m_timer->stop();
  if (m_status)
    m_status->setText(QStringLiteral("Listo"));
  m_elapsed = 0;
  if (QFileInfo::exists(m_path) && QFileInfo(m_path).size() > 0)
    emit recordingFinished(m_path);
  else if (!m_path.isEmpty())
    QMessageBox::warning(this, QStringLiteral("Captura"),
                         QStringLiteral("La grabación no produjo un archivo válido."));
  m_path.clear();
  m_backend.clear();
}
