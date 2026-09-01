#include "preview/MpvWidget.h"
#include "ui/PreviewEffects.h"
#include "ui/Theme.h"

#include <QOpenGLContext>
#include <QMetaObject>
#include <QTimer>
#include <QtMath>
#include <cstring>

namespace {
constexpr char kDemuxerMaxBytes[] = "67108864";
} // namespace

static void wakeup(void *ctx) {
  QMetaObject::invokeMethod(static_cast<MpvWidget *>(ctx), "handleMpvEvents", Qt::QueuedConnection);
}

void MpvWidget::onMpvEvents(void *ctx) { wakeup(ctx); }

void MpvWidget::onMpvUpdate(void *ctx) {
  QMetaObject::invokeMethod(static_cast<MpvWidget *>(ctx), "update", Qt::QueuedConnection);
}

void *MpvWidget::getProcAddress(void * /*ctx*/, const char *name) {
  QOpenGLContext *glctx = QOpenGLContext::currentContext();
  if (!glctx)
    return nullptr;
  return reinterpret_cast<void *>(glctx->getProcAddress(QByteArray(name)));
}

MpvWidget::MpvWidget(QWidget *parent) : QOpenGLWidget(parent) {
  setMinimumSize(320, 180);
  m_mpv = mpv_create();
  if (!m_mpv) {
    m_error = QStringLiteral("mpv_create failed (¿DISPLAY/Wayland?)");
    return;
  }
  mpv_set_option_string(m_mpv, "terminal", "no");
  mpv_set_option_string(m_mpv, "msg-level", "all=error");
  mpv_set_option_string(m_mpv, "hwdec", "auto");
  mpv_set_option_string(m_mpv, "vo", "libmpv");
  mpv_set_option_string(m_mpv, "ao", "pipewire,pulse,alsa");
  mpv_set_option_string(m_mpv, "framedrop", "vo");
  mpv_set_option_string(m_mpv, "video-sync", "audio");
  mpv_set_option_string(m_mpv, "interpolation", "no");
  mpv_set_option_string(m_mpv, "hr-seek", "yes");
  mpv_set_option_string(m_mpv, "demuxer-max-bytes", kDemuxerMaxBytes);
  mpv_set_option_string(m_mpv, "pause", "yes");
  if (mpv_initialize(m_mpv) < 0) {
    mpv_terminate_destroy(m_mpv);
    m_mpv = nullptr;
    m_error = QStringLiteral("mpv_initialize failed");
    return;
  }
  mpv_observe_property(m_mpv, 0, "time-pos", MPV_FORMAT_DOUBLE);
  mpv_observe_property(m_mpv, 0, "duration", MPV_FORMAT_DOUBLE);
  mpv_observe_property(m_mpv, 0, "pause", MPV_FORMAT_FLAG);
  mpv_set_wakeup_callback(m_mpv, onMpvEvents, this);
}

MpvWidget::~MpvWidget() {
  makeCurrent();
  if (m_mpvGl)
    mpv_render_context_free(m_mpvGl);
  if (m_mpv)
    mpv_terminate_destroy(m_mpv);
  doneCurrent();
}

void MpvWidget::initializeGL() {
  if (!m_mpv)
    return;
  mpv_opengl_init_params gl_init{getProcAddress, this};
  mpv_render_param params[] = {
      {MPV_RENDER_PARAM_API_TYPE, const_cast<char *>(MPV_RENDER_API_TYPE_OPENGL)},
      {MPV_RENDER_PARAM_OPENGL_INIT_PARAMS, &gl_init},
      {MPV_RENDER_PARAM_INVALID, nullptr}};
  if (mpv_render_context_create(&m_mpvGl, m_mpv, params) < 0) {
    m_error = QStringLiteral("mpv GL context failed");
    m_mpvGl = nullptr;
  } else {
    mpv_render_context_set_update_callback(m_mpvGl, onMpvUpdate, this);
  }
}

void MpvWidget::paintGL() {
  if (!m_mpvGl) {
    const QColor bg = vs::theme::background();
    glClearColor(bg.redF(), bg.greenF(), bg.blueF(), 1.f);
    glClear(GL_COLOR_BUFFER_BIT);
    return;
  }
  mpv_opengl_fbo fbo{static_cast<int>(defaultFramebufferObject()), width(), height(), 0};
  int flip = 1;
  mpv_render_param params[] = {{MPV_RENDER_PARAM_OPENGL_FBO, &fbo},
                               {MPV_RENDER_PARAM_FLIP_Y, &flip},
                               {MPV_RENDER_PARAM_INVALID, nullptr}};
  mpv_render_context_render(m_mpvGl, params);
}

void MpvWidget::handleMpvEvents() {
  while (m_mpv) {
    mpv_event *event = mpv_wait_event(m_mpv, 0);
    if (event->event_id == MPV_EVENT_NONE)
      break;
    if (event->event_id == MPV_EVENT_FILE_LOADED) {
      // loadfile is async: applyPreviewVolume may have audio-add'd extras on
      // the previous file and cached the mix sig. Drop that so the next
      // syncExtraAudio re-attaches +A after this file is actually current.
      m_extraSig.clear();
      m_extraAudioPaths.clear();
      m_lastExtraSourceTime = -1.0;
      mpv_set_property_string(m_mpv, "lavfi-complex", "");
      if (m_liveFollow) {
        setVolume(0);
        setPaused(false);
      } else {
        setPaused(m_pauseOnLoad);
      }
    } else if (event->event_id == MPV_EVENT_END_FILE) {
      auto *end = static_cast<mpv_event_end_file *>(event->data);
      const bool liveEof =
          m_liveFollow && end &&
          (end->reason == MPV_END_FILE_REASON_EOF || end->reason == MPV_END_FILE_REASON_ERROR);
      if (liveEof && !m_liveReloadQueued && !m_livePath.isEmpty()) {
        m_liveReloadQueued = true;
        QTimer::singleShot(250, this, &MpvWidget::reloadLiveFile);
      }
    } else if (event->event_id == MPV_EVENT_PROPERTY_CHANGE) {
      auto *prop = static_cast<mpv_event_property *>(event->data);
      if (prop->format == MPV_FORMAT_DOUBLE) {
        const double v = *static_cast<double *>(prop->data);
        if (strcmp(prop->name, "time-pos") == 0) {
          m_position = v;
          emit positionChanged(v);
        } else if (strcmp(prop->name, "duration") == 0) {
          m_duration = v;
          emit durationChanged(v);
        }
      } else if (prop->format == MPV_FORMAT_FLAG) {
        const int v = *static_cast<int *>(prop->data);
        if (strcmp(prop->name, "pause") == 0) {
          m_paused = v != 0;
          emit pauseChanged(m_paused);
        }
      }
    }
  }
}

void MpvWidget::restorePlaybackCache() {
  if (!m_mpv)
    return;
  mpv_set_property_string(m_mpv, "cache", "auto");
  mpv_set_property_string(m_mpv, "demuxer-max-bytes", kDemuxerMaxBytes);
  mpv_set_property_string(m_mpv, "demuxer-readahead-secs", "1");
  mpv_set_property_string(m_mpv, "demuxer-lavf-analyzeduration", "5.0");
  mpv_set_property_string(m_mpv, "video-sync", "audio");
  mpv_set_property_string(m_mpv, "untimed", "no");
  mpv_set_property_string(m_mpv, "mute", "no");
  mpv_set_property_string(m_mpv, "framedrop", "vo");
}

void MpvWidget::loadFile(const QString &path) {
  if (!m_mpv || path.isEmpty())
    return;
  stopLiveFollow();
  m_extraSig.clear();
  m_extraAudioPaths.clear();
  m_lastExtraSourceTime = -1.0;
  mpv_set_property_string(m_mpv, "lavfi-complex", "");
  const bool proxy = path.contains(QLatin1String("/proxies/"));
  m_downscaleMaster = vs::previewDownscaleMaster(path);
  m_lastVfValid = false;
  mpv_set_property_string(m_mpv, "hr-seek", proxy ? "yes" : "no");
  if (proxy) {
    mpv_set_property_string(m_mpv, "demuxer-lavf-analyzeduration", "5.0");
  } else {
    mpv_set_property_string(m_mpv, "demuxer-lavf-analyzeduration", "0.5");
    mpv_set_property_string(m_mpv, "framedrop", "vo");
  }
  // Cover art on mp3 counts as video and stalls vo=libmpv if paintGL doesn't run.
  mpv_set_property_string(m_mpv, "vid", nameLooksLikeAudio(path) ? "no" : "auto");
  const QByteArray utf8 = path.toUtf8();
  const char *cmd[] = {"loadfile", utf8.constData(), nullptr};
  mpv_command_async(m_mpv, 0, cmd);
}

void MpvWidget::loadGrowingFile(const QString &path) {
  if (!m_mpv || path.isEmpty())
    return;
  m_liveFollow = true;
  m_livePath = path;
  m_liveReloadQueued = false;
  mpv_set_property_string(m_mpv, "cache", "no");
  mpv_set_property_string(m_mpv, "demuxer-max-bytes", "1048576");
  mpv_set_property_string(m_mpv, "demuxer-readahead-secs", "0");
  mpv_set_property_string(m_mpv, "demuxer-lavf-analyzeduration", "0.5");
  mpv_set_property_string(m_mpv, "demuxer-lavf-probesize", "32768");
  mpv_set_property_string(m_mpv, "hr-seek", "no");
  mpv_set_property_string(m_mpv, "video-sync", "desync");
  mpv_set_property_string(m_mpv, "untimed", "yes");
  mpv_set_property_string(m_mpv, "mute", "yes");
  setVolume(0);
  const QByteArray utf8 = path.toUtf8();
  const char *cmd[] = {"loadfile", utf8.constData(), "replace", nullptr};
  mpv_command_async(m_mpv, 0, cmd);
  if (!m_liveTimer) {
    m_liveTimer = new QTimer(this);
    m_liveTimer->setInterval(350);
    connect(m_liveTimer, &QTimer::timeout, this, &MpvWidget::tickLiveFollow);
  }
  m_liveTimer->start();
}

void MpvWidget::reloadLiveFile() {
  m_liveReloadQueued = false;
  if (!m_liveFollow || m_livePath.isEmpty())
    return;
  loadGrowingFile(m_livePath);
}

void MpvWidget::stopLiveFollow() {
  m_liveFollow = false;
  m_liveReloadQueued = false;
  m_livePath.clear();
  if (m_liveTimer)
    m_liveTimer->stop();
  restorePlaybackCache();
}

void MpvWidget::tickLiveFollow() {
  if (!m_mpv || !m_liveFollow)
    return;
  double dur = 0;
  if (mpv_get_property(m_mpv, "duration", MPV_FORMAT_DOUBLE, &dur) < 0 || dur < 0.2)
    return;
  const double target = qMax(0.0, dur - 0.12);
  if (target > m_position + 0.05 || m_position > dur)
    seek(target);
}

void MpvWidget::stopPlayback() {
  if (!m_mpv)
    return;
  stopLiveFollow();
  const char *cmd[] = {"stop", nullptr};
  mpv_command_async(m_mpv, 0, cmd);
  m_duration = 0;
  m_position = 0;
  clearFrame();
}

void MpvWidget::clearFrame() {
  makeCurrent();
  const QColor bg = vs::theme::background();
  glClearColor(bg.redF(), bg.greenF(), bg.blueF(), 1.f);
  glClear(GL_COLOR_BUFFER_BIT);
  doneCurrent();
  update();
}

void MpvWidget::seek(double seconds) {
  if (!m_mpv)
    return;
  const QByteArray s = QByteArray::number(seconds, 'f', 3);
  const char *cmd[] = {"seek", s.constData(), "absolute", nullptr};
  mpv_command_async(m_mpv, 0, cmd);
}

void MpvWidget::setPaused(bool paused) {
  if (!m_mpv)
    return;
  int p = paused ? 1 : 0;
  mpv_set_property_async(m_mpv, 0, "pause", MPV_FORMAT_FLAG, &p);
}

void MpvWidget::togglePause() {
  if (!m_mpv)
    return;
  const char *cmd[] = {"cycle", "pause", nullptr};
  mpv_command_async(m_mpv, 0, cmd);
}

void MpvWidget::setLoop(bool on) {
  if (!m_mpv)
    return;
  const char *v = on ? "inf" : "no";
  mpv_set_property_async(m_mpv, 0, "loop-file", MPV_FORMAT_STRING, &v);
}

void MpvWidget::setVolume(double percent) {
  if (!m_mpv)
    return;
  double v = percent;
  if (v < 0)
    v = 0;
  if (v > 150)
    v = 150;
  mpv_set_property_async(m_mpv, 0, "volume", MPV_FORMAT_DOUBLE, &v);
}

void MpvWidget::setSpeed(double rate) {
  if (!m_mpv)
    return;
  double r = qBound(0.25, rate, 4.0);
  mpv_set_property_async(m_mpv, 0, "speed", MPV_FORMAT_DOUBLE, &r);
}

void MpvWidget::setSubtitleFile(const QString &path) {
  if (!m_mpv)
    return;
  const char *rm[] = {"sub-remove", nullptr};
  mpv_command_async(m_mpv, 0, rm);
  if (path.isEmpty())
    return;
  const QByteArray utf8 = path.toUtf8();
  const char *cmd[] = {"sub-add", utf8.constData(), "select", nullptr};
  mpv_command_async(m_mpv, 0, cmd);
}

void MpvWidget::setVideoEq(double brightness, double contrast, double saturation) {
  if (!m_mpv)
    return;
  const bool identity =
      qAbs(brightness) < 0.001 && qAbs(contrast - 1.0) < 0.001 && qAbs(saturation - 1.0) < 0.001;
  if (identity) {
    setVideoFilter(QString());
    return;
  }
  setVideoFilter(QStringLiteral("eq=brightness=%1:contrast=%2:saturation=%3")
                     .arg(brightness, 0, 'f', 3)
                     .arg(contrast, 0, 'f', 3)
                     .arg(saturation, 0, 'f', 3));
}

void MpvWidget::setVideoFilter(const QString &vf) {
  if (!m_mpv)
    return;
  const QString chain = vs::previewVideoFilterChain(vf, m_downscaleMaster);
  if (m_lastVfValid && chain == m_lastVf)
    return;
  m_lastVf = chain;
  m_lastVfValid = true;
  if (chain.isEmpty()) {
    mpv_set_property_string(m_mpv, "vf", "");
    return;
  }
  const QByteArray utf8 = chain.toUtf8();
  mpv_set_property_string(m_mpv, "vf", utf8.constData());
}

void MpvWidget::syncExtraAudio(const QString &path, double sourceTime, double extraGain,
                               double primaryGain) {
  QVector<vs::ExtraAudioCue> extras;
  if (!path.isEmpty()) {
    vs::ExtraAudioCue c;
    c.path = path;
    c.sourceTime = sourceTime;
    c.gain = extraGain;
    extras.push_back(c);
  }
  syncExtraAudio(extras, primaryGain);
}

void MpvWidget::syncExtraAudio(const QVector<vs::ExtraAudioCue> &extrasIn, double primaryGain) {
  if (!m_mpv)
    return;
  const double p = qBound(0.0, primaryGain, 1.5);
  const QVector<vs::ExtraAudioCue> extras = vs::takeExtraAudioPreview(extrasIn);
  if (extras.isEmpty()) {
    if (!m_extraSig.isEmpty()) {
      mpv_set_property_string(m_mpv, "lavfi-complex", "");
      for (int i = 0; i < m_extraAudioPaths.size(); ++i) {
        const char *rm[] = {"audio-remove", nullptr};
        mpv_command(m_mpv, rm);
      }
      m_extraAudioPaths.clear();
      m_extraSig.clear();
    }
    m_lastExtraSourceTime = -1.0;
    setVolume(p * 100.0);
    return;
  }
  const double st = extras.isEmpty() ? 0.0 : qMax(0.0, extras[0].sourceTime);
  const bool jumped = vs::extraAudioSourceJumped(m_lastExtraSourceTime, st);
  m_lastExtraSourceTime = st;
  const QString sig = vs::extraAudioMixSig(extras, p);
  if (sig == m_extraSig && !jumped)
    return;
  QStringList want;
  for (const vs::ExtraAudioCue &c : extras)
    want.append(c.path);
  QVector<vs::ExtraAudioCue> attached = extras;
  if (want != m_extraAudioPaths) {
    for (int i = 0; i < m_extraAudioPaths.size(); ++i) {
      const char *rm[] = {"audio-remove", nullptr};
      mpv_command(m_mpv, rm);
    }
    m_extraAudioPaths.clear();
    attached.clear();
    for (const vs::ExtraAudioCue &c : extras) {
      const QByteArray utf8 = c.path.toUtf8();
      const char *cmd[] = {"audio-add", utf8.constData(), "auto", nullptr};
      if (mpv_command(m_mpv, cmd) < 0)
        continue;
      m_extraAudioPaths.append(c.path);
      attached.append(c);
    }
  }
  if (attached.isEmpty()) {
    mpv_set_property_string(m_mpv, "lavfi-complex", "");
    m_extraSig = sig;
    setVolume(p * 100.0);
    return;
  }
  const QByteArray graph = vs::extraAudioLavfiGraph(attached, p).toUtf8();
  mpv_set_property_string(m_mpv, "lavfi-complex", graph.constData());
  m_extraSig = vs::extraAudioMixSig(attached, p);
  setVolume(100.0);
}
