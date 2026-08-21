#include "ui/CaptureBackend.h"

#include <QCoreApplication>
#include <QtGlobal>
#include <cstdio>

static int g_fails = 0;

static void expect(bool ok, const char *msg) {
  if (ok)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static void expectKind(const CaptureCaps &caps, CaptureKind want, const char *msg) {
  const CaptureChoice c = chooseCaptureBackend(caps);
  if (c.kind != want) {
    std::fprintf(stderr, "FAIL %s (got kind %d)\n", msg, static_cast<int>(c.kind));
    ++g_fails;
  }
}

int main(int argc, char **argv) {
  QCoreApplication app(argc, argv);

  CaptureCaps empty;
  expectKind(empty, CaptureKind::None, "empty caps → none");

  CaptureCaps ffmpegLie;
  ffmpegLie.wayland = true;
  ffmpegLie.ffmpeg = true;
  expectKind(ffmpegLie, CaptureKind::None,
             "wayland+ffmpeg without pipewire demuxer must not pick ffmpeg");

  CaptureCaps pipewire;
  pipewire.wayland = true;
  pipewire.ffmpeg = true;
  pipewire.ffmpegPipewire = true;
  expectKind(pipewire, CaptureKind::PipeWireFfmpeg, "ffmpeg+pipewire on wayland");

  CaptureCaps wf;
  wf.wayland = true;
  wf.ffmpeg = true;
  wf.ffmpegPipewire = true;
  wf.wfRecorder = true;
  expectKind(wf, CaptureKind::WfRecorder, "wf-recorder beats ffmpeg pipewire");

  CaptureCaps gst;
  gst.wayland = true;
  gst.ffmpeg = true;
  gst.gstPipewire = true;
  gst.gstTheoraMux = true;
  expectKind(gst, CaptureKind::PortalGst, "portal gst when ffmpeg lacks pipewire");

  CaptureCaps x11;
  x11.x11 = true;
  x11.ffmpeg = true;
  expectKind(x11, CaptureKind::X11Ffmpeg, "x11grab when session is X11");

  CaptureCaps gpu;
  gpu.wayland = true;
  gpu.gpuScreenRecorder = true;
  gpu.gstPipewire = true;
  gpu.gstTheoraMux = true;
  expectKind(gpu, CaptureKind::GpuScreenRecorder, "gpu-screen-recorder before portal gst");

  const QString hint = captureMissingHint();
  expect(hint.contains(QStringLiteral("wf-recorder")), "missing hint mentions wf-recorder");

  expect(captureOutputExtension(CaptureKind::WfRecorder) == QStringLiteral(".ts"),
         "wf-recorder uses streamable mpegts");
  expect(captureOutputExtension(CaptureKind::WlScreenrec) == QStringLiteral(".ts"),
         "wl-screenrec uses streamable mpegts");
  expect(captureOutputExtension(CaptureKind::PipeWireFfmpeg) == QStringLiteral(".ts"),
         "ffmpeg pipewire uses mpegts");
  expect(captureOutputExtension(CaptureKind::X11Ffmpeg) == QStringLiteral(".ts"),
         "ffmpeg x11 uses mpegts");
  expect(captureOutputExtension(CaptureKind::GpuScreenRecorder) == QStringLiteral(".mp4"),
         "gpu-screen-recorder stays mp4");
  expect(captureOutputExtension(CaptureKind::PortalGst) == QStringLiteral(".ogv"),
         "portal gst stays ogv");
  expect(captureFfmpegMuxer(CaptureKind::X11Ffmpeg) == QStringLiteral("mpegts"),
         "x11 ffmpeg muxer is mpegts");
  expect(captureFfmpegMuxer(CaptureKind::WfRecorder).isEmpty(),
         "wf-recorder infers muxer from extension");
  expect(!captureFileReadyForPreview(1024), "tiny file is not preview-ready");
  expect(!captureFileReadyForPreview(24575), "just under threshold is not ready");
  expect(captureFileReadyForPreview(24576), "threshold bytes are preview-ready");
  expect(captureFileReadyForPreview(1024 * 1024), "large file is preview-ready");

  expect(clampCaptureCountdown(-4) == 0, "countdown clamps below zero");
  expect(clampCaptureCountdown(0) == 0, "countdown keeps zero");
  expect(clampCaptureCountdown(3) == 3, "countdown keeps three");
  expect(clampCaptureCountdown(60) == 60, "countdown keeps sixty");
  expect(clampCaptureCountdown(90) == 60, "countdown clamps above sixty");

  expect(!captureScreenLivePreviewActive(CaptureUiPhase::Idle),
         "idle does not start screen live preview");
  expect(!captureScreenLivePreviewActive(CaptureUiPhase::Counting),
         "countdown does not start screen live preview");
  expect(captureScreenLivePreviewActive(CaptureUiPhase::Recording),
         "recording starts screen live preview");

  expect(capturePrimaryActionText(CaptureUiPhase::Idle, false) ==
             QStringLiteral("Elige una pantalla para grabar"),
         "idle without source asks to pick a screen");
  expect(capturePrimaryActionText(CaptureUiPhase::Idle, true) ==
             QStringLiteral("Grabar pantalla"),
         "idle with source records");
  expect(capturePrimaryActionText(CaptureUiPhase::Counting, true) ==
             QStringLiteral("Cancelar"),
         "countdown can be cancelled");
  expect(capturePrimaryActionText(CaptureUiPhase::Recording, true) ==
             QStringLiteral("Detener"),
         "recording stops from the same button");

  {
    QStringList args;
    appendCaptureOutputArgs(CaptureKind::WfRecorder, &args, QString());
    expect(args.isEmpty(), "wf-recorder without output keeps compositor default");
    appendCaptureOutputArgs(CaptureKind::WfRecorder, &args, QStringLiteral("DP-1"));
    expect(args == QStringList({QStringLiteral("-o"), QStringLiteral("DP-1")}),
           "wf-recorder pins the chosen output");
  }
  {
    QStringList args;
    appendCaptureOutputArgs(CaptureKind::GpuScreenRecorder, &args, QString());
    expect(args == QStringList({QStringLiteral("-w"), QStringLiteral("screen")}),
           "gpu-screen-recorder defaults to whole screen");
    args.clear();
    appendCaptureOutputArgs(CaptureKind::GpuScreenRecorder, &args, QStringLiteral("HDMI-A-1"));
    expect(args == QStringList({QStringLiteral("-w"), QStringLiteral("HDMI-A-1")}),
           "gpu-screen-recorder pins the monitor");
  }
  {
    QStringList args{QStringLiteral("-y")};
    appendCaptureOutputArgs(CaptureKind::X11Ffmpeg, &args, QStringLiteral("DP-1"));
    expect(args == QStringList({QStringLiteral("-y")}),
           "x11grab ignores compositor output names");
  }

  {
    const QStringList args =
        screenPreviewArgs(QStringLiteral("eDP-1"), QStringLiteral("/tmp/cap.png"));
    expect(args == QStringList({QStringLiteral("-o"), QStringLiteral("eDP-1"),
                                QStringLiteral("/tmp/cap.png")}),
           "grim args pin output and png path");
    const QStringList bare = screenPreviewArgs(QString(), QStringLiteral("/tmp/cap.png"));
    expect(bare == QStringList({QStringLiteral("/tmp/cap.png")}),
           "grim without output only writes png");
  }
  {
    const QString prog = screenPreviewProgram();
    const bool wayland = qEnvironmentVariable("XDG_SESSION_TYPE").toLower() == QLatin1String("wayland") ||
                         !qEnvironmentVariable("WAYLAND_DISPLAY").isEmpty();
    if (wayland) {
      expect(prog == QStringLiteral("grim") || prog.isEmpty(),
             "wayland preview is grim or empty if missing");
    } else {
      expect(prog.isEmpty(), "non-wayland preview program is empty (Qt grab)");
    }
  }

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  const CaptureChoice live = chooseCaptureBackend(probeCaptureCaps());
  std::fprintf(stdout, "ok capture_backend_test\nlive backend: %s\n",
               qPrintable(captureKindLabel(live.kind)));
  return 0;
}
