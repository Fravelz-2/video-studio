#pragma once

#include <QString>
#include <QStringList>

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
/// Extensión del archivo de captura. `.ts` (mpegts) permite vista previa mientras crece.
QString captureOutputExtension(CaptureKind kind);
/// Muxer `-f` de ffmpeg, o vacío si el backend infiere por extensión.
QString captureFfmpegMuxer(CaptureKind kind);
/// El archivo ya tiene cabecera suficiente para que mpv abra la grabación en curso.
bool captureFileReadyForPreview(qint64 bytes);

enum class CaptureUiPhase { Idle, Counting, Recording };

/// 0 s = grabar al instante. Tope 60 s.
int clampCaptureCountdown(int seconds);
QString capturePrimaryActionText(CaptureUiPhase phase, bool hasSource);
/// Añade `-o` / `-w` al grabador. `outputName` vacío = compositor o pantalla completa.
void appendCaptureOutputArgs(CaptureKind kind, QStringList *args, const QString &outputName);

/// Miniatura grim/Qt solo mientras se graba; no al abrir el panel ni en cuenta atrás.
bool captureScreenLivePreviewActive(CaptureUiPhase phase);
/// Miniatura en vivo (Wayland): `grim` si está en PATH; vacío en X11 (usar QScreen::grabWindow).
QString screenPreviewProgram();
/// Args de grim: `-o <salida>` opcional + ruta PNG de salida.
QStringList screenPreviewArgs(const QString &outputName, const QString &pngPath);
