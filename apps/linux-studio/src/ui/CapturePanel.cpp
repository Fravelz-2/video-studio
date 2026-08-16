#include "ui/CapturePanel.h"
#include "engine/EngineBridge.h"

#include <QLabel>
#include <QMessageBox>
#include <QPushButton>
#include <QVBoxLayout>
#include <QDateTime>
#include <QDir>
#include <QFileInfo>
#include <QStandardPaths>

CapturePanel::CapturePanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->addWidget(new QLabel(
      QStringLiteral("Captura Wayland (Portal/PipeWire) vía ffmpeg"), this));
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

void CapturePanel::startCapture() {
  if (m_proc->state() != QProcess::NotRunning)
    return;
  const QString root = EngineBridge::dataRoot();
  QDir().mkpath(root + QStringLiteral("/uploads/capture"));
  m_path = root + QStringLiteral("/uploads/capture/rec_") +
           QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd_hhmmss")) +
           QStringLiteral(".mp4");
  // portal desktop capture when available; fallback xvfb/x11grab documented.
  QStringList args = {QStringLiteral("-y"),
                      QStringLiteral("-f"),
                      QStringLiteral("pulse"),
                      QStringLiteral("-i"),
                      QStringLiteral("default"),
                      QStringLiteral("-f"),
                      QStringLiteral("kmsgrab"),
                      QStringLiteral("-i"),
                      QStringLiteral("0"),
                      QStringLiteral("-c:v"),
                      QStringLiteral("libx264"),
                      QStringLiteral("-preset"),
                      QStringLiteral("ultrafast"),
                      m_path};
  // Prefer pipewire portal helper if present
  if (!QStandardPaths::findExecutable(QStringLiteral("wf-recorder")).isEmpty()) {
    args = {QStringLiteral("-f"), m_path};
    m_proc->start(QStringLiteral("wf-recorder"), args);
  } else {
    m_proc->start(QStringLiteral("ffmpeg"), args);
  }
  if (!m_proc->waitForStarted(2000)) {
    QMessageBox::warning(this, QStringLiteral("Capture"),
                         QStringLiteral("No se pudo iniciar captura. Instala "
                                        "wf-recorder o configura Portal/PipeWire."));
  }
}

void CapturePanel::stopCapture() {
  if (m_proc->state() == QProcess::NotRunning)
    return;
  m_proc->terminate();
  if (!m_proc->waitForFinished(3000))
    m_proc->kill();
}

void CapturePanel::onProcFinished(int, QProcess::ExitStatus) {
  if (QFileInfo::exists(m_path))
    emit recordingFinished(m_path);
}
