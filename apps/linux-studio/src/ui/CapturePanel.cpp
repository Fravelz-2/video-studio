#include "ui/CapturePanel.h"
#include "engine/EngineBridge.h"
#include "ui/PanelHeader.h"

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
  lay->setContentsMargins(8, 8, 8, 8);
  lay->setSpacing(8);
  lay->addWidget(new PanelHeader(QStringLiteral("Grabar"),
                                 QStringLiteral("Pantalla con wf-recorder, gpu-screen-recorder o ffmpeg"),
                                 this));
  auto *intro = new QLabel(
      QStringLiteral("Graba la pantalla. Al terminar, el archivo entra en Medios."),
      this);
  intro->setObjectName(QStringLiteral("MutedLabel"));
  intro->setWordWrap(true);
  lay->addWidget(intro);
  m_start = new QPushButton(QStringLiteral("Grabar pantalla"), this);
  m_start->setObjectName(QStringLiteral("AccentButton"));
  m_stop = new QPushButton(QStringLiteral("Detener"), this);
  m_stop->setEnabled(false);
  m_status = new QLabel(QStringLiteral("Listo"), this);
  m_status->setObjectName(QStringLiteral("MutedLabel"));
  m_status->setWordWrap(true);
  lay->addWidget(m_start);
  lay->addWidget(m_stop);
  lay->addWidget(m_status);
  lay->addStretch();
  m_proc = new QProcess(this);
  m_timer = new QTimer(this);
  connect(m_timer, &QTimer::timeout, this, [this] {
    ++m_elapsed;
    if (m_status && m_proc->state() == QProcess::Running)
      m_status->setText(QStringLiteral("Grabando… %1 s").arg(m_elapsed));
  });
  connect(m_start, &QPushButton::clicked, this, &CapturePanel::startCapture);
  connect(m_stop, &QPushButton::clicked, this, &CapturePanel::stopCapture);
  connect(m_proc, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
          this, &CapturePanel::onProcFinished);
  connect(m_proc, &QProcess::started, this, [this] {
    m_elapsed = 0;
    if (m_status)
      m_status->setText(QStringLiteral("Grabando… 0 s"));
    if (m_timer)
      m_timer->start(1000);
    if (m_stop)
      m_stop->setEnabled(true);
  });
  connect(m_proc, &QProcess::errorOccurred, this, [this](QProcess::ProcessError err) {
    Q_UNUSED(err);
    if (m_timer)
      m_timer->stop();
    if (m_status)
      m_status->setText(QStringLiteral("Error: no se pudo iniciar la captura."));
    if (m_stop)
      m_stop->setEnabled(false);
  });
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
        this, QStringLiteral("Grabar"),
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

  if (m_status)
    m_status->setText(QStringLiteral("Esperando permiso del portal…"));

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

  if (!m_proc->waitForStarted(4000)) {
    QMessageBox::warning(
        this, QStringLiteral("Grabar"),
        QStringLiteral("No se pudo iniciar %1.\nEn Wayland hace falta el portal de captura "
                       "(PipeWire / xdg-desktop-portal). Instala wf-recorder si puedes.")
            .arg(program));
    if (m_status)
      m_status->setText(QStringLiteral("Error al iniciar"));
    m_path.clear();
    return;
  }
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
  if (m_stop)
    m_stop->setEnabled(false);
  if (m_status)
    m_status->setText(QStringLiteral("Listo"));
  m_elapsed = 0;
  if (QFileInfo::exists(m_path) && QFileInfo(m_path).size() > 0)
    emit recordingFinished(m_path);
  else if (!m_path.isEmpty())
    QMessageBox::warning(this, QStringLiteral("Grabar"),
                         QStringLiteral("La grabación no produjo un archivo válido. "
                                        "Comprueba el permiso del portal PipeWire."));
  m_path.clear();
  m_backend.clear();
}
