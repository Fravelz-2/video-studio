#include "ui/CaptureBackend.h"

#include <QCoreApplication>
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

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  const CaptureChoice live = chooseCaptureBackend(probeCaptureCaps());
  std::fprintf(stdout, "ok capture_backend_test\nlive backend: %s\n",
               qPrintable(captureKindLabel(live.kind)));
  return 0;
}
