#pragma once

#include <QString>

enum class CaptureKind {
  None,
  WfRecorder,
  WlScreenrec,
  GpuScreenRecorder,
  PipeWireFfmpeg,
  X11Ffmpeg,
  PortalGst,
};

struct CaptureCaps {
  bool wfRecorder = false;
  bool wlScreenrec = false;
  bool gpuScreenRecorder = false;
  bool ffmpeg = false;
  bool ffmpegPipewire = false;
  bool gstPipewire = false;
  bool gstTheoraMux = false;
  bool wayland = false;
  bool x11 = false;
};

struct CaptureChoice {
  CaptureKind kind = CaptureKind::None;
  QString program;
};

CaptureChoice chooseCaptureBackend(const CaptureCaps &caps);
CaptureCaps probeCaptureCaps();
QString captureMissingHint();
QString captureKindLabel(CaptureKind kind);
