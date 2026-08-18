#include "ui/CaptureBackend.h"

#include <QProcess>
#include <QStandardPaths>
#include <QStringList>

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
