#include "ui/CaptureBackend.h"

#include <QFile>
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

static bool hasBin(const QString &name) { return !QStandardPaths::findExecutable(name).isEmpty(); }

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

/// Salida de `ffmpeg <flag>`, o vacío si falla. Bloquea: solo hilo de trabajo.
static QString ffmpegListing(const QString &flag) {
  if (!hasBin(QStringLiteral("ffmpeg")))
    return {};
  QProcess p;
  p.setProcessChannelMode(QProcess::MergedChannels);
  p.start(QStringLiteral("ffmpeg"), {QStringLiteral("-hide_banner"), flag});
  if (!p.waitForFinished(4000)) {
    p.kill();
    p.waitForFinished(1000);
    return {};
  }
  return QString::fromUtf8(p.readAll());
}

static bool ffmpegHasPipewire() {
  return ffmpegListing(QStringLiteral("-devices"))
      .contains(QLatin1String("pipewire"), Qt::CaseInsensitive);
}

static bool ffmpegHasVaapiEncoder() {
  return ffmpegListing(QStringLiteral("-encoders"))
      .contains(QLatin1String("h264_vaapi"), Qt::CaseInsensitive);
}

CaptureCaps assembleCaptureCaps(const CaptureProbeInput &in) {
  CaptureCaps c;
  c.wayland = in.wayland;
  c.x11 = in.x11 && !in.wayland;
  c.wfRecorder = in.wfRecorder;
  // Antes del corte por wf-recorder: ese backend también recibe -c h264_vaapi.
  c.vaapiEncoder = in.vaapiEncoder;
  if (in.wfRecorder)
    return c;
  c.wlScreenrec = in.wlScreenrec;
  c.gpuScreenRecorder = in.gpuScreenRecorder;
  c.ffmpeg = in.ffmpeg;
  c.ffmpegPipewire = in.ffmpegPipewire;
  c.gstPipewire = in.gstPipewire;
  c.gstTheoraMux = in.gstTheoraMux;
  return c;
}

namespace {

CaptureCaps g_capsCache;
bool g_capsCacheValid = false;

CaptureCaps probeCaptureCapsUncached() {
  CaptureProbeInput in;
  in.wfRecorder = hasBin(QStringLiteral("wf-recorder"));
  const QString session = qEnvironmentVariable("XDG_SESSION_TYPE").toLower();
  in.wayland =
      session == QLatin1String("wayland") || !qEnvironmentVariable("WAYLAND_DISPLAY").isEmpty();
  in.x11 = !in.wayland &&
           (session == QLatin1String("x11") || !qEnvironmentVariable("DISPLAY").isEmpty());
  in.vaapiEncoder = ffmpegHasVaapiEncoder();
  if (in.wfRecorder)
    return assembleCaptureCaps(in);

  in.wlScreenrec = hasBin(QStringLiteral("wl-screenrec"));
  in.gpuScreenRecorder = hasBin(QStringLiteral("gpu-screen-recorder"));
  in.ffmpeg = hasBin(QStringLiteral("ffmpeg"));
  in.ffmpegPipewire = in.ffmpeg && ffmpegHasPipewire();
  if (hasBin(QStringLiteral("gst-launch-1.0")) && hasBin(QStringLiteral("gst-inspect-1.0"))) {
    in.gstPipewire = runOk(QStringLiteral("gst-inspect-1.0"), {QStringLiteral("pipewiresrc")});
    in.gstTheoraMux = runOk(QStringLiteral("gst-inspect-1.0"), {QStringLiteral("theoraenc")}) &&
                      runOk(QStringLiteral("gst-inspect-1.0"), {QStringLiteral("oggmux")});
  }
  return assembleCaptureCaps(in);
}

} // namespace

void invalidateCaptureCapsCache() { g_capsCacheValid = false; }

bool captureCapsCached() { return g_capsCacheValid; }

CaptureCaps probeCaptureCapsBlocking() { return probeCaptureCapsUncached(); }

void setCaptureCapsCache(const CaptureCaps &caps) {
  g_capsCache = caps;
  g_capsCacheValid = true;
}

CaptureCaps probeCaptureCaps(bool force) {
  if (!force && g_capsCacheValid)
    return g_capsCache;
  g_capsCache = probeCaptureCapsUncached();
  g_capsCacheValid = true;
  return g_capsCache;
}

QString captureMissingHint() {
  return QStringLiteral("No hay un grabador usable.\n\n"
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

namespace {

bool g_forceSoftwareEncode = false;

QString captureVaapiDevicePath() {
  const QString env = qEnvironmentVariable("VAAPI_DEVICE");
  if (!env.isEmpty())
    return env;
  return QStringLiteral("/dev/dri/renderD128");
}

} // namespace

void preferSoftwareCaptureEncode() { g_forceSoftwareEncode = true; }

CaptureEncodeCaps detectCaptureEncodeCaps() {
  CaptureEncodeCaps caps;
  caps.vaapiDevice = captureVaapiDevicePath();
  // El dispositivo no basta: hace falta que este ffmpeg traiga h264_vaapi.
  // Mientras el sondeo no haya corrido, software: mejor un fallback silencioso
  // que un arranque fallido que pierde los primeros fotogramas.
  caps.vaapi = !g_forceSoftwareEncode && QFile::exists(caps.vaapiDevice) && captureCapsCached() &&
               probeCaptureCaps().vaapiEncoder;
  return caps;
}

QString captureEncodeLabel(CaptureKind kind, const CaptureEncodeCaps &caps) {
  switch (kind) {
  case CaptureKind::WfRecorder:
  case CaptureKind::WlScreenrec:
  case CaptureKind::PipeWireFfmpeg:
  case CaptureKind::X11Ffmpeg:
    return (caps.vaapi && !caps.vaapiDevice.isEmpty()) ? QStringLiteral("h264_vaapi")
                                                       : QStringLiteral("libx264");
  case CaptureKind::GpuScreenRecorder:
  case CaptureKind::PortalGst:
  case CaptureKind::None:
    break;
  }
  return {};
}

bool captureKindRecordsAudio(CaptureKind kind) {
  switch (kind) {
  case CaptureKind::WfRecorder:
  case CaptureKind::WlScreenrec:
  case CaptureKind::GpuScreenRecorder:
  case CaptureKind::PipeWireFfmpeg:
  case CaptureKind::X11Ffmpeg:
    return true;
  case CaptureKind::PortalGst:
  case CaptureKind::None:
    break;
  }
  return false;
}

void appendCaptureAudioArgs(CaptureKind kind, bool recordMic, QStringList *args) {
  if (!args || !recordMic)
    return;
  switch (kind) {
  case CaptureKind::WfRecorder:
    args->append(QStringLiteral("-a"));
    return;
  case CaptureKind::WlScreenrec:
    args->append(QStringLiteral("--audio"));
    return;
  case CaptureKind::GpuScreenRecorder:
    args->append(QStringLiteral("-a"));
    args->append(QStringLiteral("default_input"));
    return;
  case CaptureKind::PipeWireFfmpeg:
  case CaptureKind::X11Ffmpeg:
    args->append(QStringLiteral("-f"));
    args->append(QStringLiteral("pulse"));
    args->append(QStringLiteral("-i"));
    args->append(QStringLiteral("default"));
    return;
  case CaptureKind::PortalGst:
  case CaptureKind::None:
    return;
  }
}

void appendCaptureAudioEncodeArgs(CaptureKind kind, bool recordMic, QStringList *args) {
  if (!args || !recordMic)
    return;
  if (kind != CaptureKind::PipeWireFfmpeg && kind != CaptureKind::X11Ffmpeg)
    return;
  args->append(QStringLiteral("-c:a"));
  args->append(QStringLiteral("aac"));
  args->append(QStringLiteral("-b:a"));
  args->append(QStringLiteral("128k"));
}

QString captureCameraDevice() {
  return QFile::exists(QStringLiteral("/dev/video0")) ? QStringLiteral("/dev/video0") : QString();
}

bool captureCameraOverlaySupported(CaptureKind kind) {
  return kind == CaptureKind::PipeWireFfmpeg || kind == CaptureKind::X11Ffmpeg;
}

void appendCaptureCameraInput(const QString &device, QStringList *args) {
  if (!args || device.isEmpty())
    return;
  args->append(QStringLiteral("-f"));
  args->append(QStringLiteral("v4l2"));
  args->append(QStringLiteral("-i"));
  args->append(device);
}

bool appendCaptureCameraMaps(CaptureKind kind, bool overlay, bool recordMic,
                             const CaptureEncodeCaps &caps, QStringList *args) {
  if (!args || !overlay || !captureCameraOverlaySupported(kind) || caps.vaapi)
    return false;
  args->append(QStringLiteral("-filter_complex"));
  args->append(QStringLiteral("[0:v][1:v]overlay=W-w-24:H-h-24[v]"));
  args->append(QStringLiteral("-map"));
  args->append(QStringLiteral("[v]"));
  if (recordMic) {
    args->append(QStringLiteral("-map"));
    args->append(QStringLiteral("2:a"));
  }
  return true;
}

void appendCaptureEncodeArgs(CaptureKind kind, const CaptureEncodeCaps &caps, QStringList *args) {
  if (!args)
    return;
  const bool vaapi = caps.vaapi && !caps.vaapiDevice.isEmpty();
  switch (kind) {
  case CaptureKind::WfRecorder:
  case CaptureKind::WlScreenrec:
    args->append(QStringLiteral("-r"));
    args->append(QStringLiteral("30"));
    if (vaapi) {
      args->append(QStringLiteral("-c"));
      args->append(QStringLiteral("h264_vaapi"));
      args->append(QStringLiteral("-d"));
      args->append(caps.vaapiDevice);
    } else {
      args->append(QStringLiteral("-c"));
      args->append(QStringLiteral("libx264"));
      args->append(QStringLiteral("-p"));
      args->append(QStringLiteral("preset=ultrafast"));
    }
    return;
  case CaptureKind::PipeWireFfmpeg:
  case CaptureKind::X11Ffmpeg:
    args->append(QStringLiteral("-r"));
    args->append(QStringLiteral("30"));
    if (vaapi) {
      args->append(QStringLiteral("-vaapi_device"));
      args->append(caps.vaapiDevice);
      args->append(QStringLiteral("-vf"));
      args->append(QStringLiteral("format=nv12,hwupload"));
      args->append(QStringLiteral("-c:v"));
      args->append(QStringLiteral("h264_vaapi"));
    } else {
      args->append(QStringLiteral("-c:v"));
      args->append(QStringLiteral("libx264"));
      args->append(QStringLiteral("-preset"));
      args->append(QStringLiteral("ultrafast"));
      if (kind == CaptureKind::X11Ffmpeg) {
        args->append(QStringLiteral("-pix_fmt"));
        args->append(QStringLiteral("yuv420p"));
      }
    }
    return;
  case CaptureKind::GpuScreenRecorder:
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
  args << QStringLiteral("-t") << QStringLiteral("jpeg");
  args << QStringLiteral("-s") << QStringLiteral("0.25");
  if (!outputName.isEmpty()) {
    args << QStringLiteral("-o") << outputName;
  }
  args << pngPath;
  return args;
}

int screenLivePreviewIntervalMs() { return 1000; }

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
