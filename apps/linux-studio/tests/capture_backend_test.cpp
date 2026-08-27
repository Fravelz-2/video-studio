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
  expect(capturePrimaryActionText(CaptureUiPhase::Idle, true) == QStringLiteral("Grabar pantalla"),
         "idle with source records");
  expect(capturePrimaryActionText(CaptureUiPhase::Counting, true) == QStringLiteral("Cancelar"),
         "countdown can be cancelled");
  expect(capturePrimaryActionText(CaptureUiPhase::Recording, true) == QStringLiteral("Detener"),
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
    expect(args == QStringList({QStringLiteral("-y")}), "x11grab ignores compositor output names");
  }

  {
    QStringList args;
    appendCaptureOutputArgs(CaptureKind::WfRecorder, &args, QStringLiteral("DP-1"));
    CaptureEncodeCaps sw;
    appendCaptureEncodeArgs(CaptureKind::WfRecorder, sw, &args);
    args << QStringLiteral("-f") << QStringLiteral("out.ts");
    expect(args ==
               QStringList({QStringLiteral("-o"), QStringLiteral("DP-1"), QStringLiteral("-r"),
                            QStringLiteral("30"), QStringLiteral("-c"), QStringLiteral("libx264"),
                            QStringLiteral("-p"), QStringLiteral("preset=ultrafast"),
                            QStringLiteral("-f"), QStringLiteral("out.ts")}),
           "wf-recorder software encode after -o and before -f");
    expect(captureEncodeLabel(CaptureKind::WfRecorder, sw) == QStringLiteral("libx264"),
           "software encode label is libx264");
  }
  {
    QStringList args;
    appendCaptureOutputArgs(CaptureKind::WfRecorder, &args, QStringLiteral("DP-1"));
    CaptureEncodeCaps va;
    va.vaapi = true;
    va.vaapiDevice = QStringLiteral("/dev/dri/renderD128");
    appendCaptureEncodeArgs(CaptureKind::WfRecorder, va, &args);
    expect(args == QStringList({QStringLiteral("-o"), QStringLiteral("DP-1"), QStringLiteral("-r"),
                                QStringLiteral("30"), QStringLiteral("-c"),
                                QStringLiteral("h264_vaapi"), QStringLiteral("-d"),
                                QStringLiteral("/dev/dri/renderD128")}),
           "wf-recorder VAAPI uses -c h264_vaapi -d device");
    expect(captureEncodeLabel(CaptureKind::WfRecorder, va) == QStringLiteral("h264_vaapi"),
           "VAAPI encode label is h264_vaapi");
  }
  {
    QStringList args;
    CaptureEncodeCaps sw;
    appendCaptureEncodeArgs(CaptureKind::PipeWireFfmpeg, sw, &args);
    expect(args == QStringList({QStringLiteral("-r"), QStringLiteral("30"), QStringLiteral("-c:v"),
                                QStringLiteral("libx264"), QStringLiteral("-preset"),
                                QStringLiteral("ultrafast")}),
           "ffmpeg pipewire software is libx264 ultrafast at 30 fps");
  }
  {
    QStringList args;
    CaptureEncodeCaps va;
    va.vaapi = true;
    va.vaapiDevice = QStringLiteral("/dev/dri/renderD128");
    appendCaptureEncodeArgs(CaptureKind::PipeWireFfmpeg, va, &args);
    expect(args ==
               QStringList({QStringLiteral("-r"), QStringLiteral("30"),
                            QStringLiteral("-vaapi_device"), QStringLiteral("/dev/dri/renderD128"),
                            QStringLiteral("-vf"), QStringLiteral("format=nv12,hwupload"),
                            QStringLiteral("-c:v"), QStringLiteral("h264_vaapi")}),
           "ffmpeg pipewire VAAPI uploads nv12");
  }
  {
    QStringList args;
    CaptureEncodeCaps sw;
    appendCaptureEncodeArgs(CaptureKind::X11Ffmpeg, sw, &args);
    expect(args.contains(QStringLiteral("yuv420p")), "x11 software keeps yuv420p");
    expect(args.contains(QStringLiteral("-r")), "x11 encode pins 30 fps");
  }
  {
    QStringList args{QStringLiteral("-y")};
    CaptureEncodeCaps va;
    va.vaapi = true;
    va.vaapiDevice = QStringLiteral("/dev/dri/renderD128");
    appendCaptureEncodeArgs(CaptureKind::GpuScreenRecorder, va, &args);
    expect(args == QStringList({QStringLiteral("-y")}),
           "gpu-screen-recorder encode args stay empty");
  }
  {
    preferSoftwareCaptureEncode();
    const CaptureEncodeCaps forced = detectCaptureEncodeCaps();
    expect(!forced.vaapi, "prefer software disables VAAPI for later recordings");
    expect(captureEncodeLabel(CaptureKind::WfRecorder, forced) == QStringLiteral("libx264"),
           "forced software label is libx264");
  }
  {
    const QStringList args =
        screenPreviewArgs(QStringLiteral("eDP-1"), QStringLiteral("/tmp/cap.jpg"));
    expect(args == QStringList({QStringLiteral("-t"), QStringLiteral("jpeg"), QStringLiteral("-s"),
                                QStringLiteral("0.25"), QStringLiteral("-o"),
                                QStringLiteral("eDP-1"), QStringLiteral("/tmp/cap.jpg")}),
           "grim args scale jpeg and pin output");
    const QStringList bare = screenPreviewArgs(QString(), QStringLiteral("/tmp/cap.jpg"));
    expect(bare == QStringList({QStringLiteral("-t"), QStringLiteral("jpeg"), QStringLiteral("-s"),
                                QStringLiteral("0.25"), QStringLiteral("/tmp/cap.jpg")}),
           "grim without output still scales jpeg");
    expect(screenLivePreviewIntervalMs() == 1000, "live thumb ticks at 1 Hz");
  }
  {
    CaptureProbeInput wfSkip;
    wfSkip.wfRecorder = true;
    wfSkip.ffmpeg = true;
    wfSkip.ffmpegPipewire = true;
    wfSkip.gstPipewire = true;
    wfSkip.gstTheoraMux = true;
    wfSkip.wayland = true;
    const CaptureCaps assembled = assembleCaptureCaps(wfSkip);
    expect(assembled.wfRecorder, "wf-recorder probe keeps wfRecorder");
    expect(assembled.wayland, "wf-recorder probe keeps session wayland");
    expect(!assembled.x11, "wf-recorder probe does not set x11 on wayland");
    expect(!assembled.ffmpeg, "wf-recorder skips ffmpeg PATH probe");
    expect(!assembled.ffmpegPipewire, "wf-recorder skips ffmpeg -devices");
    expect(!assembled.gstPipewire, "wf-recorder skips gst pipewiresrc");
    expect(!assembled.gstTheoraMux, "wf-recorder skips gst theora/ogg");
    expectKind(assembled, CaptureKind::WfRecorder, "assembled wf caps still choose wf-recorder");
  }
  {
    CaptureProbeInput noWf;
    noWf.ffmpeg = true;
    noWf.ffmpegPipewire = true;
    noWf.wayland = true;
    const CaptureCaps assembled = assembleCaptureCaps(noWf);
    expect(!assembled.wfRecorder, "without wf-recorder flag stays off");
    expect(assembled.ffmpeg, "without wf-recorder ffmpeg PATH is kept");
    expect(assembled.ffmpegPipewire, "without wf-recorder pipewire demuxer is kept");
    expectKind(assembled, CaptureKind::PipeWireFfmpeg, "assembled ffmpeg+pipewire chooses ffmpeg");
  }
  {
    CaptureProbeInput gstOnly;
    gstOnly.gstPipewire = true;
    gstOnly.gstTheoraMux = true;
    gstOnly.wayland = true;
    const CaptureCaps assembled = assembleCaptureCaps(gstOnly);
    expect(assembled.gstPipewire && assembled.gstTheoraMux, "gst flags kept when wf is absent");
    expectKind(assembled, CaptureKind::PortalGst, "assembled gst caps choose portal");
  }

  expect(captureKindRecordsAudio(CaptureKind::WfRecorder), "wf-recorder can record mic");
  expect(captureKindRecordsAudio(CaptureKind::X11Ffmpeg), "ffmpeg x11 can record mic");
  expect(!captureKindRecordsAudio(CaptureKind::PortalGst), "portal gst cannot record mic");
  {
    QStringList args;
    appendCaptureAudioArgs(CaptureKind::WfRecorder, true, &args);
    expect(args == QStringList({QStringLiteral("-a")}), "wf-recorder -a");
    args.clear();
    appendCaptureAudioArgs(CaptureKind::WfRecorder, false, &args);
    expect(args.isEmpty(), "mic off adds nothing");
    args.clear();
    appendCaptureAudioArgs(CaptureKind::X11Ffmpeg, true, &args);
    expect(args == QStringList({QStringLiteral("-f"), QStringLiteral("pulse"), QStringLiteral("-i"),
                                QStringLiteral("default")}),
           "ffmpeg pulse default");
    args.clear();
    appendCaptureAudioEncodeArgs(CaptureKind::X11Ffmpeg, true, &args);
    expect(args.contains(QStringLiteral("aac")), "ffmpeg aac when mic on");
    args.clear();
    CaptureEncodeCaps sw;
    expect(appendCaptureCameraMaps(CaptureKind::X11Ffmpeg, true, true, sw, &args),
           "software ffmpeg overlays camera");
    expect(args.contains(QStringLiteral("[0:v][1:v]overlay=W-w-24:H-h-24[v]")), "overlay filter");
    expect(args.contains(QStringLiteral("2:a")), "maps pulse as input 2");
    args.clear();
    CaptureEncodeCaps va;
    va.vaapi = true;
    expect(!appendCaptureCameraMaps(CaptureKind::X11Ffmpeg, true, true, va, &args),
           "VAAPI skips camera overlay");
    expect(!captureCameraOverlaySupported(CaptureKind::WfRecorder),
           "wf-recorder does not overlay camera");
  }

  {
    const QString prog = screenPreviewProgram();
    const bool wayland =
        qEnvironmentVariable("XDG_SESSION_TYPE").toLower() == QLatin1String("wayland") ||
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
