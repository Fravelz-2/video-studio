#include "ui/CaptureBackend.h"

#include <QProcess>
#include <QStandardPaths>
#include <QStringList>
#include <QtGlobal>

CaptureChoice chooseCaptureBackend(const CaptureCaps &caps) {
  CaptureChoice out;
  if (caps.wfRecorder) {
    out.kind = CaptureKind::WfRecorder;
    out.program = QStringLiteral("wf-recorder");
    return out;
  }
  if (caps.wlScreenrec) {
    out.kind = CaptureKind::WlScreenrec;
    out.program = QStringLiteral("wl-screenrec");
    return out;
  }
  if (caps.gpuScreenRecorder) {
    out.kind = CaptureKind::GpuScreenRecorder;
    out.program = QStringLiteral("gpu-screen-recorder");
    return out;
  }
  if (caps.wayland && caps.ffmpeg && caps.ffmpegPipewire) {
    out.kind = CaptureKind::PipeWireFfmpeg;
    out.program = QStringLiteral("ffmpeg");
    return out;
  }
  if (caps.x11 && caps.ffmpeg) {
    out.kind = CaptureKind::X11Ffmpeg;
    out.program = QStringLiteral("ffmpeg");
    return out;
  }
  if (caps.wayland && caps.gstPipewire && caps.gstTheoraMux) {
    out.kind = CaptureKind::PortalGst;
    out.program = QStringLiteral("gst-launch-1.0");
    return out;
  }
  return out;
}

static bool hasBin(const QString &name) {
  return !QStandardPaths::findExecutable(name).isEmpty();
}

static bool runOk(const QString &program, const QStringList &args, int timeoutMs = 4000) {
  QProcess p;
  p.setStandardOutputFile(QProcess::nullDevice());
  p.setStandardErrorFile(QProcess::nullDevice());
  p.start(program, args);
  if (!p.waitForFinished(timeoutMs)) {
    p.kill();
    p.waitForFinished(1000);
    return false;
  }
  return p.exitStatus() == QProcess::NormalExit && p.exitCode() == 0;
}

static bool ffmpegHasPipewire() {
  if (!hasBin(QStringLiteral("ffmpeg")))
    return false;
  QProcess p;
  p.setProcessChannelMode(QProcess::MergedChannels);
  p.start(QStringLiteral("ffmpeg"), {QStringLiteral("-hide_banner"), QStringLiteral("-devices")});
  if (!p.waitForFinished(4000)) {
    p.kill();
    p.waitForFinished(1000);
    return false;
  }
  return QString::fromUtf8(p.readAll()).contains(QLatin1String("pipewire"), Qt::CaseInsensitive);
}

CaptureCaps probeCaptureCaps() {
  CaptureCaps c;
  c.wfRecorder = hasBin(QStringLiteral("wf-recorder"));
  c.wlScreenrec = hasBin(QStringLiteral("wl-screenrec"));
  c.gpuScreenRecorder = hasBin(QStringLiteral("gpu-screen-recorder"));
  c.ffmpeg = hasBin(QStringLiteral("ffmpeg"));
  c.ffmpegPipewire = c.ffmpeg && ffmpegHasPipewire();
  const QString session = qEnvironmentVariable("XDG_SESSION_TYPE").toLower();
  c.wayland = session == QLatin1String("wayland") || !qEnvironmentVariable("WAYLAND_DISPLAY").isEmpty();
  c.x11 = !c.wayland &&
          (session == QLatin1String("x11") || !qEnvironmentVariable("DISPLAY").isEmpty());
  if (hasBin(QStringLiteral("gst-launch-1.0")) && hasBin(QStringLiteral("gst-inspect-1.0"))) {
    c.gstPipewire =
        runOk(QStringLiteral("gst-inspect-1.0"), {QStringLiteral("pipewiresrc")});
    c.gstTheoraMux =
        runOk(QStringLiteral("gst-inspect-1.0"), {QStringLiteral("theoraenc")}) &&
        runOk(QStringLiteral("gst-inspect-1.0"), {QStringLiteral("oggmux")});
  }
  return c;
}

QString captureMissingHint() {
  return QStringLiteral(
      "No hay un grabador usable.\n\n"
      "En Sway/Hyprland instala wf-recorder:\n"
      "  pacman -S wf-recorder\n\n"
      "También sirve gpu-screen-recorder o un ffmpeg compilado con PipeWire.");
}

QString captureOutputExtension(CaptureKind kind) {
  switch (kind) {
  case CaptureKind::PortalGst:
    return QStringLiteral(".ogv");
  case CaptureKind::GpuScreenRecorder:
    return QStringLiteral(".mp4");
  case CaptureKind::None:
    return QString();
  default:
    return QStringLiteral(".ts");
  }
}

QString captureFfmpegMuxer(CaptureKind kind) {
  switch (kind) {
  case CaptureKind::PipeWireFfmpeg:
  case CaptureKind::X11Ffmpeg:
    return QStringLiteral("mpegts");
  default:
    return QString();
  }
}

bool captureFileReadyForPreview(qint64 bytes) { return bytes >= 24576; }

int clampCaptureCountdown(int seconds) { return qBound(0, seconds, 60); }

bool captureScreenLivePreviewActive(CaptureUiPhase phase) {
  return phase == CaptureUiPhase::Recording;
}

QString capturePrimaryActionText(CaptureUiPhase phase, bool hasSource) {
  switch (phase) {
  case CaptureUiPhase::Counting:
    return QStringLiteral("Cancelar");
  case CaptureUiPhase::Recording:
    return QStringLiteral("Detener");
  case CaptureUiPhase::Idle:
    break;
  }
  return hasSource ? QStringLiteral("Grabar pantalla")
                   : QStringLiteral("Elige una pantalla para grabar");
}

void appendCaptureOutputArgs(CaptureKind kind, QStringList *args, const QString &outputName) {
  if (!args)
    return;
  switch (kind) {
  case CaptureKind::WfRecorder:
  case CaptureKind::WlScreenrec:
    if (!outputName.isEmpty()) {
      args->append(QStringLiteral("-o"));
      args->append(outputName);
    }
    return;
  case CaptureKind::GpuScreenRecorder:
    args->append(QStringLiteral("-w"));
    args->append(outputName.isEmpty() ? QStringLiteral("screen") : outputName);
    return;
  case CaptureKind::PipeWireFfmpeg:
  case CaptureKind::X11Ffmpeg:
  case CaptureKind::PortalGst:
  case CaptureKind::None:
    return;
  }
}

QString screenPreviewProgram() {
  const QString session = qEnvironmentVariable("XDG_SESSION_TYPE").toLower();
  const bool wayland =
      session == QLatin1String("wayland") || !qEnvironmentVariable("WAYLAND_DISPLAY").isEmpty();
  if (!wayland)
    return {};
  return hasBin(QStringLiteral("grim")) ? QStringLiteral("grim") : QString();
}

QStringList screenPreviewArgs(const QString &outputName, const QString &pngPath) {
  QStringList args;
  if (!outputName.isEmpty()) {
    args << QStringLiteral("-o") << outputName;
  }
  args << pngPath;
  return args;
}

QString captureKindLabel(CaptureKind kind) {
  switch (kind) {
  case CaptureKind::WfRecorder:
    return QStringLiteral("wf-recorder");
  case CaptureKind::WlScreenrec:
    return QStringLiteral("wl-screenrec");
  case CaptureKind::GpuScreenRecorder:
    return QStringLiteral("gpu-screen-recorder");
  case CaptureKind::PipeWireFfmpeg:
    return QStringLiteral("ffmpeg + PipeWire");
  case CaptureKind::X11Ffmpeg:
    return QStringLiteral("ffmpeg + X11");
  case CaptureKind::PortalGst:
    return QStringLiteral("portal PipeWire");
  case CaptureKind::None:
    break;
  }
  return QStringLiteral("ninguno");
}
