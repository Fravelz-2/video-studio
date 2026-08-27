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
  /// `ffmpeg -encoders` lista h264_vaapi. Que exista `/dev/dri/renderD128` no
  /// implica que este ffmpeg pueda usarlo: pedirlo sin soporte mata la
  /// grabación y pierde los primeros fotogramas al reintentar.
  bool vaapiEncoder = false;
};

struct CaptureChoice {
  CaptureKind kind = CaptureKind::None;
  QString program;
};

struct CaptureEncodeCaps {
  bool vaapi = false;
  QString vaapiDevice;
};

/// Flags ya conocidos (PATH / sesión / probes caros). `assembleCaptureCaps` descarta
/// ffmpeg/gst si `wfRecorder` es true para no pagar `ffmpeg -devices` ni gst-inspect.
struct CaptureProbeInput {
  bool wfRecorder = false;
  bool wlScreenrec = false;
  bool gpuScreenRecorder = false;
  bool ffmpeg = false;
  bool ffmpegPipewire = false;
  bool gstPipewire = false;
  bool gstTheoraMux = false;
  bool wayland = false;
  bool x11 = false;
  bool vaapiEncoder = false;
};

CaptureChoice chooseCaptureBackend(const CaptureCaps &caps);
CaptureCaps assembleCaptureCaps(const CaptureProbeInput &in);
/// Probe de bins + sesión. Cacheado; `force` ignora la cache.
/// Sin cache puede lanzar `ffmpeg -devices` y tres `gst-inspect-1.0`: no
/// llamarlo desde el hilo de UI sin comprobar antes `captureCapsCached()`.
CaptureCaps probeCaptureCaps(bool force = false);
/// True si `probeCaptureCaps()` devolverá sin lanzar subprocesos.
bool captureCapsCached();
/// Sondeo puro, sin tocar la cache: apto para un hilo de trabajo.
CaptureCaps probeCaptureCapsBlocking();
/// Publica un resultado calculado fuera del hilo de UI. Llamar desde el hilo
/// de UI, que es el único dueño de la cache.
void setCaptureCapsCache(const CaptureCaps &caps);
void invalidateCaptureCapsCache();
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
/// Codec/fps: `-r 30` + VAAPI o libx264 ultrafast. No-op para gpu-screen-recorder / portal.
void appendCaptureEncodeArgs(CaptureKind kind, const CaptureEncodeCaps &caps, QStringList *args);
CaptureEncodeCaps detectCaptureEncodeCaps();
void preferSoftwareCaptureEncode();
QString captureEncodeLabel(CaptureKind kind, const CaptureEncodeCaps &caps);

/// wf-recorder / ffmpeg / gpu-screen-recorder can mux a mic. PortalGst cannot.
bool captureKindRecordsAudio(CaptureKind kind);
/// Flags after the video input. No-op if `recordMic` is false.
void appendCaptureAudioArgs(CaptureKind kind, bool recordMic, QStringList *args);
/// `-c:a aac` for ffmpeg backends. Recorders that take `-a` already mux.
void appendCaptureAudioEncodeArgs(CaptureKind kind, bool recordMic, QStringList *args);
/// `/dev/video0` if present. Empty otherwise. Cheap `QFile::exists`.
QString captureCameraDevice();
bool captureCameraOverlaySupported(CaptureKind kind);
/// v4l2 extra input. Pair with `appendCaptureCameraMaps` after mic `-i`.
void appendCaptureCameraInput(const QString &device, QStringList *args);
/// overlay filter + maps. Call after all `-i`. Skip when VAAPI.
bool appendCaptureCameraMaps(CaptureKind kind, bool overlay, bool recordMic,
                             const CaptureEncodeCaps &caps, QStringList *args);

/// Miniatura grim/Qt solo mientras se graba; no al abrir el panel ni en cuenta atrás.
bool captureScreenLivePreviewActive(CaptureUiPhase phase);
/// Miniatura en vivo (Wayland): `grim` si está en PATH; vacío en X11 (usar QScreen::grabWindow).
QString screenPreviewProgram();
/// Args de grim: JPEG escalado (`-t jpeg -s 0.25`) + `-o <salida>` opcional + ruta de salida.
QStringList screenPreviewArgs(const QString &outputName, const QString &pngPath);
/// Intervalo del timer de miniatura en vivo (ms).
int screenLivePreviewIntervalMs();
