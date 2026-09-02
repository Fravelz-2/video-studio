#include "ui/MainWindow.h"
#include "ui/TransportClock.h"
#include "ui/MainWindowHelpers.h"
#include "ui/AutomatePanel.h"
#include "ui/DoctorCache.h"
#include "ui/EngineJson.h"
#include "ui/TimelineWidget.h"
#include "ui/TimelineRangeStrip.h"
#include "ui/CanvasOverlay.h"
#include "ui/InspectorPanel.h"
#include "ui/StudioSidePanels.h"
#include "ui/ProjectsDialog.h"
#include "ui/PreviewHost.h"
#include "ui/TransportBar.h"
#include "ui/PreviewMode.h"
#include "ui/StudioStatusBar.h"
#include "ui/MediaLibraryPanel.h"
#include "ui/CapturePanel.h"
#include "ui/MotionPanel.h"
#include "ui/BackgroundPanel.h"
#include "ui/RailButton.h"
#include "ui/IconButton.h"
#include "ui/IconHelper.h"
#include "ui/Theme.h"
#include "engine/EngineBridge.h"
#include "preview/MpvWidget.h"
#include "ui/ProjectSession.h"
#include "ui/SequencePlayback.h"
#include "ui/PreviewEffects.h"
#include "ui/EffectCatalog.h"
#include "ui/CompositionResolve.h"
#include "ui/KeyframeMath.h"
#include "ui/ClipTransformGeom.h"
#include "ui/ClipProxyBind.h"
#include "preview/SequenceCompositor.h"
#include "ui/StudioAsync.h"

#include <cmath>
#include <QApplication>
#include <QAbstractButton>
#include <QAction>
#include <QActionGroup>
#include <QButtonGroup>
#include <QCloseEvent>
#include <QDesktopServices>
#include <QDir>
#include <QDoubleSpinBox>
#include <QDragEnterEvent>
#include <QDropEvent>
#include <QEvent>
#include <QFile>
#include <QFileDialog>
#include <QFileInfo>
#include <QFrame>
#include <QHBoxLayout>
#include <QKeyEvent>
#include <QLabel>
#include <QRectF>
#include <QAbstractSpinBox>
#include <QLineEdit>
#include <QPlainTextEdit>
#include <QTextEdit>
#include <QPointer>
#include <QMenuBar>
#include <QMessageBox>
#include <QProcess>
#include <QCoreApplication>
#include <QDateTime>
#include <QTemporaryFile>
#include <QSettings>
#include <QMimeData>
#include <QPushButton>
#include <QScrollArea>
#include <QSizePolicy>
#include <QSignalBlocker>
#include <QSlider>
#include <QSplitter>
#include <QStackedWidget>
#include <QStatusBar>
#include <QStyle>
#include <QTimer>
#include <QToolButton>
#include <QThread>
#include <QVBoxLayout>
#include <QComboBox>
#include <QDialog>
#include <QGridLayout>
#include <QMenu>
#include <QWidget>
#include <QUuid>
#include <QPixmap>
#include <QSvgWidget>
#include <QtGlobal>

void MainWindow::lockPreview(bool on) { m_previewLocked = on; }

void MainWindow::applyCaptionsPreview(const QString &srtBody) {
  if (!m_preview)
    return;
  if (srtBody.trimmed().isEmpty()) {
    m_preview->setSubtitleFile(QString());
    return;
  }
  const QString tmpPath = EngineBridge::dataRoot() + QStringLiteral("/tmp/preview_captions.srt");
  QDir().mkpath(QFileInfo(tmpPath).absolutePath());
  QFile f(tmpPath);
  if (f.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
    f.write(srtBody.toUtf8());
    f.close();
    m_preview->setSubtitleFile(tmpPath);
  }
}

void MainWindow::applyLookPreview() {
  if (!m_preview)
    return;
  if (!vs::previewAppliesProjectLook(m_previewSequenceMode)) {
    m_preview->setVideoFilter(QString());
    if (m_canvas)
      m_canvas->setTransitionHint(QString());
    updateSequenceCompositor();
    return;
  }
  if (m_previewSequenceMode &&
      m_previewCtl.previewPlan().kind == vs::SequencePreviewKind::AudioPrimary) {
    m_preview->setVideoFilter(QString());
    return;
  }
  QStringList parts;
  ClipSpherical sph;
  ClipMask mask;
  const TimelineClip *under = nullptr;
  if (m_timeline && vs::previewAppliesTimelineClipFx(m_previewSequenceMode)) {
    // Prefer selected clip; else clip under playhead.
    sph = m_timeline->selectedClipSpherical();
    mask = m_timeline->selectedClipMask();
    under = m_timeline->programClipAt(m_timeline->playhead());
    if (!sph.enabled && under)
      sph = under->spherical;
    if (!mask.enabled && under)
      mask = under->mask;
  }
  if (sph.enabled) {
    parts << QStringLiteral("v360=input=e:yaw=%1:pitch=%2:d_fov=%3:interp=linear")
                 .arg(sph.yaw, 0, 'f', 2)
                 .arg(sph.pitch, 0, 'f', 2)
                 .arg(sph.fov, 0, 'f', 2);
  }
  const bool eqId = qAbs(m_lookBrightness) < 0.001 && qAbs(m_lookContrast - 1.0) < 0.001 &&
                    qAbs(m_lookSaturation - 1.0) < 0.001;
  if (!eqId) {
    parts << QStringLiteral("eq=brightness=%1:contrast=%2:saturation=%3")
                 .arg(m_lookBrightness, 0, 'f', 3)
                 .arg(m_lookContrast, 0, 'f', 3)
                 .arg(m_lookSaturation, 0, 'f', 3);
  }
  if (qAbs(m_lookTemperature) >= 0.01 || qAbs(m_lookTint) >= 0.01) {
    const double rs = qBound(-0.5, m_lookTemperature * 0.18, 0.5);
    const double bs = qBound(-0.5, -m_lookTemperature * 0.18, 0.5);
    const double gm = qBound(-0.5, m_lookTint * 0.12, 0.5);
    parts << QStringLiteral("colorbalance=rs=%1:bs=%2:gm=%3")
                 .arg(rs, 0, 'f', 3)
                 .arg(bs, 0, 'f', 3)
                 .arg(gm, 0, 'f', 3);
  }
  const QString maskVf = vs::clipMaskVf(mask);
  if (!maskVf.isEmpty())
    parts << maskVf;

  if (under) {
    TimelineClip fxClip = *under;
    vs::migrateLegacyEffects(fxClip);
    const QString clipVf = vs::filtersVf(fxClip.filters);
    if (!clipVf.isEmpty())
      parts << clipVf;
    const QString xfVf = vs::clipTransformVf(vs::resolveTransform(*under, m_timeline->playhead()));
    if (!xfVf.isEmpty())
      parts << xfVf;
  }

  QString transitionHint;
  if (under && m_timeline) {
    const double speed = under->speed > 0.01 ? under->speed : 1.0;
    // Incoming fade when previous clip on same track declares a transition.
    const TimelineClip *prev = nullptr;
    for (const TimelineClip &c : m_timeline->clips()) {
      if (c.track != under->track || c.id == under->id)
        continue;
      if (c.start + c.duration <= under->start + 0.02) {
        if (!prev || c.start > prev->start)
          prev = &c;
      }
    }
    if (prev) {
      const QString inTid = vs::outgoingTransitionId(*prev);
      if (!inTid.isEmpty() && !m_previewSequenceMode) {
        const double fadeSecs = vs::outgoingTransitionDuration(*prev);
        const double d = vs::sourceSpanForTimeline(fadeSecs, speed);
        const double st = under->sourceIn;
        if (inTid == QLatin1String("fadeblack")) {
          parts << QStringLiteral("fade=t=in:st=%1:d=%2:c=black")
                       .arg(st, 0, 'f', 3)
                       .arg(d, 0, 'f', 3);
        } else {
          parts << QStringLiteral("fade=t=in:st=%1:d=%2").arg(st, 0, 'f', 3).arg(d, 0, 'f', 3);
        }
      }
    }
    // Outgoing transition cue in modo Medio (secuencia usa el compositor).
    const QString tid = vs::outgoingTransitionId(*under);
    if (!tid.isEmpty() && !m_previewSequenceMode) {
      const double fadeSecs = vs::outgoingTransitionDuration(*under);
      const double st =
          vs::transitionFadeSourceStart(under->sourceIn, under->duration, speed, fadeSecs);
      const double d = vs::sourceSpanForTimeline(fadeSecs, speed);
      if (tid == QLatin1String("fadeblack")) {
        parts
            << QStringLiteral("fade=t=out:st=%1:d=%2:c=black").arg(st, 0, 'f', 3).arg(d, 0, 'f', 3);
      } else {
        parts << QStringLiteral("fade=t=out:st=%1:d=%2").arg(st, 0, 'f', 3).arg(d, 0, 'f', 3);
      }
      if (tid.startsWith(QLatin1String("slide")) || tid.startsWith(QLatin1String("wipe")))
        transitionHint = tid;
    }
  }
  if (m_canvas)
    m_canvas->setTransitionHint(transitionHint);
  m_preview->setVideoFilter(parts.join(QLatin1Char(',')));
  updateSequenceCompositor();
}

void MainWindow::updateSequenceCompositor() {
  if (!m_previewHost || !m_previewHost->compositor() || !m_timeline)
    return;
  SequenceCompositor *comp = m_previewHost->compositor();
  const bool on =
      vs::sequenceCompositorActive(m_previewSequenceMode, !m_timeline->clips().isEmpty());
  if (!on) {
    comp->setLiveBaseFromPlayer(false);
    comp->setEnabledCompositor(false);
    if (m_canvas)
      m_canvas->setPipRects({});
    return;
  }
  QVector<CanvasElement> canvas;
  if (m_canvas)
    canvas = m_canvas->elements();
  const vs::ResolvedFrame fr =
      vs::resolveAt(m_timeline->playhead(), m_timeline->clips(), m_timeline->tracks(), canvas);
  const bool seeking = vs::pausePrimaryUntilPendingSeekLands(
      m_pendingSourceSeek, m_preview ? m_preview->position() : 0.0);
  comp->setLiveBaseFromPlayer(
      vs::sequenceLiveBaseWhileSeeking(vs::sequenceLiveBaseFromPlayer(fr), seeking));
  comp->setResolved(fr, m_timeline->clips());
  ProjectLook look;
  look.brightness = m_lookBrightness;
  look.contrast = m_lookContrast;
  look.saturation = m_lookSaturation;
  look.temperature = m_lookTemperature;
  look.tint = m_lookTint;
  look.preset = m_lookPreset;
  comp->setLook(look);
  QPixmap bgImg;
  if (m_background.type == QLatin1String("image") && !m_background.path.isEmpty())
    bgImg.load(m_background.path);
  comp->setBackground(m_background, bgImg);
  QVector<QRectF> pips;
  const QString selectedId = m_timeline->selectedClipId();
  for (const vs::ResolvedLayer &layer : fr.video) {
    if (layer.clipId == selectedId)
      continue;
    if (vs::clipTransformIdentity(layer.transform))
      continue;
    pips.push_back(QRectF(layer.transform.x, layer.transform.y,
                          layer.transform.w * layer.transform.scale,
                          layer.transform.h * layer.transform.scale));
  }
  if (m_canvas)
    m_canvas->setPipRects(pips);
  comp->setEnabledCompositor(true);
}

void MainWindow::syncTitleAnimPreview() {
  if (!m_canvas || !m_timeline)
    return;
  if (!m_titleAnimIn && !m_titleAnimOut) {
    if (m_titleAnimIdleApplied)
      return;
    m_canvas->setTitleAnim(0.0, 1.0, false, false);
    m_titleAnimIdleApplied = true;
    return;
  }
  m_titleAnimIdleApplied = false;
  const double total = m_timeline->concatDuration();
  const double t = m_timeline->concatTimeAt(m_timeline->playhead());
  m_canvas->setTitleAnim(t, total > 0.01 ? total : m_timeline->spanSeconds(), m_titleAnimIn,
                         m_titleAnimOut);
}

void MainWindow::syncInspectorFromClip(const QString &id) {
  if (!m_inspector || !m_timeline)
    return;
  double start = 0, src = 0, dur = 0, speed = 1.0, volume = 1.0, fadeIn = 0.0, fadeOut = 0.0;
  bool linked = false;
  ClipMask mask;
  ClipSpherical sph;
  ClipTransform xf;
  QVector<KeyframeTrack> kfs;
  for (const TimelineClip &c : m_timeline->clips()) {
    if (c.id == id) {
      linked = !c.linkedId.isEmpty();
      start = c.start;
      src = c.sourceIn;
      dur = c.duration;
      speed = c.speed > 0.01 ? c.speed : 1.0;
      volume = c.volume;
      fadeIn = c.fadeIn;
      fadeOut = c.fadeOut;
      mask = c.mask;
      sph = c.spherical;
      xf = c.transform;
      kfs = c.keyframes;
      break;
    }
  }
  m_inspector->setTimelineClip(id, linked, start, src, dur, speed, volume, fadeIn, fadeOut, mask,
                               sph, xf, kfs);
}

void MainWindow::syncClipOverlay() {
  if (!m_canvas || !m_timeline)
    return;
  const ClipMask mask = m_timeline->selectedClipMask();
  m_canvas->setMaskEdit(mask);
  const ClipSpherical sph = m_timeline->selectedClipSpherical();
  m_canvas->setSphericalEdit(sph.enabled);
  const TimelineClip c = m_timeline->selectedClip();
  const bool video = !c.id.isEmpty() && vs::trackIsVideo(m_timeline->tracks(), c.track);
  m_canvas->setClipTransformEdit(video, video ? vs::resolveTransform(c, m_timeline->playhead())
                                              : ClipTransform{});
}

void MainWindow::onMixChanged() {
  noteCompositionEdit();
  applyPreviewVolume();
  markDirty();
}

void MainWindow::setProjectBackground(const ProjectBackground &bg, bool dirty) {
  if (dirty)
    noteCompositionEdit();
  m_background = bg;
  if (m_background.type.isEmpty())
    m_background.type = QStringLiteral("color");
  if (m_background.color.isEmpty())
    m_background.color = vs::background::defaultColor();
  if (m_backgroundPanel)
    m_backgroundPanel->setBackground(m_background);
  applyGapBackgroundPreview();
  if (dirty)
    markDirty();
}

void MainWindow::applyGapBackgroundPreview() {
  if (!m_previewHost)
    return;
  const QString imgPath =
      m_background.type == QLatin1String("image") ? m_background.path : QString();
  m_previewHost->setGapBackground(m_background.type, m_background.color, m_background.color2,
                                  m_background.angle, imgPath, m_background.fit);
  if (!m_timeline || !m_preview)
    return;
  const vs::SequencePreviewPlan plan = m_previewCtl.previewPlan();
  if (plan.kind == vs::SequencePreviewKind::AudioPrimary ||
      plan.kind == vs::SequencePreviewKind::SequenceVideo ||
      plan.kind == vs::SequencePreviewKind::Still)
    return;
  if (m_background.type == QLatin1String("video") && !m_background.path.isEmpty() &&
      QFileInfo::exists(m_background.path) && plan.showPlayer) {
    m_previewHost->setPlayerVisible(true);
    m_previewHost->setGapVisible(false);
    m_preview->setLoop(true);
    m_preview->setSpeed(1.0);
    m_preview->setPauseOnLoad(!m_emptySeqPlaying && !m_sequencePlaying);
    if (m_previewPath != m_background.path || m_preview->duration() <= 0.0) {
      m_previewPath = m_background.path;
      m_preview->loadFile(m_background.path);
    }
    if (m_emptySeqPlaying || m_sequencePlaying)
      m_preview->setPaused(false);
    else
      m_preview->setPaused(true);
    m_preview->setVolume(0.0);
  } else {
    m_preview->setLoop(false);
    m_previewHost->setPlayerVisible(false);
    m_previewHost->setGapVisible(true);
  }
}

void MainWindow::setPreviewEmptyVisible(bool on) {
  if (m_previewHost)
    m_previewHost->setEmptyVisible(on);
}

void MainWindow::loadPreview(const QString &path, bool /*preserveTransport*/) {
  if (path.isEmpty() || !m_preview)
    return;
  // Tras stop en hueco duration=0: hay que volver a loadfile aunque la ruta coincida.
  if (path == m_previewPath && m_preview->duration() > 0.0)
    return;
  if (isEmptySequencePreview())
    return;
  if (m_previewSequenceMode && !m_previewLocked && !m_followingTimeline)
    return;
  m_previewPath = path;
  if (m_previewHost)
    m_previewHost->setPlayerVisible(true);
  m_preview->setPauseOnLoad(
      vs::pauseAfterFileLoad(false, m_followingTimeline && m_sequencePlaying,
                             vs::pausePrimaryUntilPendingSeekLands(m_pendingSourceSeek, 0.0)));
  m_preview->loadFile(path);
  applyLookPreview();
  if (m_side && m_previewSequenceMode)
    applyCaptionsPreview(m_side->captionsText());
  else if (!m_previewSequenceMode)
    m_preview->setSubtitleFile(QString());
  setPreviewEmptyVisible(false);
  if (m_transport)
    m_transport->setFileCaption(QFileInfo(path).fileName());
}

void MainWindow::onTimelinePlayhead(double /*s*/) {
  if (m_updatingPlayheadFromPreview)
    return;
  if (!m_previewSequenceMode)
    enterSequencePreview();
  else
    followTimelinePreview();
}

void MainWindow::onScrub(int value) {
  if (usesSequenceTimelineScrub()) {
    const double span = m_timeline->spanSeconds();
    const double seqPos = qBound(0.0, (value / 1000.0) * span, span);
    m_updatingPlayheadFromPreview = true;
    m_timeline->setPlayhead(seqPos);
    m_updatingPlayheadFromPreview = false;
    if (isEmptySequencePreview())
      updateEmptySequenceTransport();
    else
      followTimelinePreview();
    return;
  }
  m_previewCtl.onScrub(value);
}

void MainWindow::onPlayPause() {
  if (m_previewSequenceMode && m_timeline) {
    m_previewCtl.playPause();
    if (m_sequencePlaying)
      followTimelinePreview();
    updatePlayIcon(m_sequencePlaying);
    if (m_sequencePlaying && m_timeline->sequenceTrackId() != 0 && m_studioStatus) {
      m_studioStatus->setNotice(
          QStringLiteral("Secuencia en pista extra — el export usa la pista 0"));
    }
    return;
  }
  m_previewCtl.playPause();
}

void MainWindow::onSkipBack() { skipTimeline(-5.0); }

void MainWindow::onSkipForward() { skipTimeline(5.0); }

void MainWindow::stepPlayheadFrames(int frames) {
  const double fps = vs::defaultSequenceFps();
  if (!vs::transportSkipUsesTimeline(m_previewSequenceMode)) {
    if (!m_preview)
      return;
    const double dur = m_preview->duration();
    const double next =
        vs::stepPlayheadByFrames(m_preview->position(), frames, fps, 0.0, dur > 0.0 ? dur : -1.0);
    m_preview->seek(next);
    m_preview->setPaused(true);
    updatePlayIcon(false);
    return;
  }
  m_previewCtl.nudgeFrames(frames, fps);
  followTimelinePreview(true);
  updatePlayIcon(false);
}

void MainWindow::updatePlayIcon(bool playing) {
  if (!m_playBtn)
    return;
  m_playBtn->setIconResource(playing ? QStringLiteral(":/icons/pause.svg")
                                     : QStringLiteral(":/icons/play.svg"));
}

void MainWindow::bindTimelineClipsToProxies() {
  if (!m_timeline || m_timeline->clips().isEmpty())
    return;
  const QVector<vs::engine::Asset> assets = vs::engine::parseAssets(EngineBridge::listAssetsJson());
  QVector<TimelineClip> clips = m_timeline->clips();
  if (vs::timeline::bindClipsToProxies(clips, assets) <= 0)
    return;
  for (const TimelineClip &c : clips)
    m_timeline->invalidateMediaForClip(c);
  m_timeline->setClips(clips);
  m_timeline->refreshVisibleMediaPreviews();
}

void MainWindow::removeTimelineClipsForAssets(const QVector<vs::engine::Asset> &assets) {
  if (!m_timeline || assets.isEmpty())
    return;
  const QVector<TimelineClip> clips = m_timeline->clips();
  const QVector<TimelineClip> next = vs::timeline::withoutClipsForAssets(clips, assets);
  if (next.size() == clips.size())
    return;
  m_timeline->setClips(next);
}

void MainWindow::pollProxies() {
  const int proxyN = EngineBridge::proxyPendingCount();
  // Skip full library rebuild when proxy pressure unchanged (JSON short-circuit still helps).
  const bool proxyChanged = m_lastProxyPendingCount < 0 || proxyN != m_lastProxyPendingCount;
  if (proxyChanged)
    refreshAssets();
  else if (m_mediaLibrary)
    m_mediaLibrary->setProxyPendingCount(proxyN);

  const qint64 now = QDateTime::currentMSecsSinceEpoch();
  const bool statusDue =
      m_lastStatusPollMs <= 0 || (now - m_lastStatusPollMs) >= 2500 || proxyChanged || m_dirty;
  if (statusDue) {
    updateStatus();
    m_lastStatusPollMs = now;
  }

  // Jobs FFI: while Automate visible, proxy pressure changed, or a busy job is known.
  const bool automateVisible =
      m_leftStack && m_automate && m_leftStack->currentWidget() == m_automate;
  if (m_automate && (proxyChanged || automateVisible || m_jobsPollNeeded)) {
    m_automate->refreshJobs();
    m_jobsPollNeeded = m_automate->needsJobPolling();
  }

  // Sin proxies ni jobs en vuelo no hay nada que refrescar: bajar el ritmo
  // ahorra una consulta FFI+SQLite por tick durante toda la sesión.
  if (m_proxyTimer) {
    const bool busy = proxyN > 0 || m_jobsPollNeeded || automateVisible || m_exportBusy;
    const int wanted =
        busy ? mainwindow_detail::kProxyPollBusyMs : mainwindow_detail::kProxyPollIdleMs;
    if (m_proxyTimer->interval() != wanted)
      m_proxyTimer->setInterval(wanted);
  }

  if (m_timeline && !m_timeline->clips().isEmpty()) {
    if (m_lastProxyPendingCount >= 0 && proxyN < m_lastProxyPendingCount)
      bindTimelineClipsToProxies();
    m_lastProxyPendingCount = proxyN;
  } else {
    m_lastProxyPendingCount = proxyN;
  }
  if (m_previewLocked || m_followingTimeline || m_previewSequenceMode ||
      (m_timeline && !m_timeline->clips().isEmpty()) ||
      (m_automate && m_automate->hasAwaitingReview()))
    return;
  if (m_mediaLibrary) {
    const QString id = m_mediaLibrary->currentAssetId();
    if (!id.isEmpty() && m_preview)
      loadPreview(EngineBridge::scrubPath(id));
  }
}

void MainWindow::onPosition(double s) {
  if (isEmptySequencePreview())
    return;
  if (m_emptySeqPlaying && m_timeline && m_timeline->playheadInGap(m_timeline->playhead()))
    return;
  m_previewCtl.onPosition(s);
  updateSequenceCompositor();
  if (vs::previewMixesTimelineAudio(m_previewSequenceMode))
    applyPreviewVolume();
}

void MainWindow::onDuration(double s) {
  if (m_pendingSourceSeek >= 0.0 && m_preview) {
    if (vs::dropPendingSeek(m_pendingSourceSeek, s, true)) {
      m_pendingSourceSeek = -1.0;
    } else {
      m_preview->seek(m_pendingSourceSeek);
      if (vs::unpauseAfterDurationSeek(m_sequencePlaying, m_pendingSourceSeek,
                                       m_preview->position()))
        m_preview->setPaused(false);
    }
  }
  updateTransportClocks();
  if (vs::previewMixesTimelineAudio(m_previewSequenceMode))
    applyPreviewVolume();
  if (s <= 0.5 || !m_timeline || m_pendingDurationIds.isEmpty())
    return;
  auto clips = m_timeline->clips();
  QStringList updatedIds;
  bool changed = false;
  for (TimelineClip &c : clips) {
    if (m_pendingDurationIds.contains(c.id)) {
      if (qAbs(c.duration - 10.0) < 0.05)
        c.duration = s;
      c.mediaDuration = s;
      updatedIds.append(c.id);
      changed = true;
    }
  }
  if (changed) {
    m_timeline->setClips(clips);
    for (const QString &id : updatedIds) {
      for (const TimelineClip &c : m_timeline->clips()) {
        if (c.id == id) {
          m_timeline->invalidateMediaForClip(c);
          break;
        }
      }
      const auto currentClips = m_timeline->clips();
      for (const TimelineClip &c : currentClips) {
        if (c.id != id)
          continue;
        m_timeline->applyLaneResolve(c.id, c.track, c.start);
        break;
      }
    }
    m_timeline->refreshVisibleMediaPreviews();
  }
  m_pendingDurationIds.clear();
}

void MainWindow::followTimelinePreview(bool exactSeek) {
  if (!m_previewSequenceMode) {
    stopEmptySequencePlayback();
    if (m_transport)
      m_transport->setPreviewModeSequence(false);
    applyPreviewVolume();
    return;
  }
  if (!m_timeline || m_timeline->clips().isEmpty()) {
    stopEmptySequencePlayback();
    m_followingTimeline = true;
    if (m_preview) {
      m_preview->stopPlayback();
      m_preview->setSubtitleFile(QString());
    }
    m_previewPath.clear();
    const bool canvasContent = m_canvas && !m_canvas->elements().isEmpty();
    if (m_previewHost) {
      m_previewHost->setPlayerVisible(false);
      m_previewHost->setGapVisible(true);
      m_previewHost->setEmptyText(QStringLiteral("Secuencia vacía"),
                                  QStringLiteral("Añade clips a la línea de tiempo."));
    }
    setPreviewEmptyVisible(!canvasContent);
    if (m_transport) {
      m_transport->setPreviewModeSequence(true);
      m_transport->setFileCaption(QString());
      m_transport->setProxyBadge(QString());
    }
    updateEmptySequenceTransport();
    applyPreviewVolume();
    applyGapBackgroundPreview();
    return;
  }
  if (!m_previewCtl.previewPlan().useTimelineClock &&
      vs::sequenceFollowStopsGapClock(m_sequencePlaying))
    stopGapTimer();
  m_previewCtl.follow(exactSeek);
  const TimelineClip *program =
      m_timeline ? m_timeline->programClipAt(m_timeline->playhead()) : nullptr;
  m_seqClockClipId = program ? program->id : QString();
  applyGapBackgroundPreview();
  if (m_transport) {
    m_transport->setPreviewModeSequence(true);
    const TimelineClip *c = program;
    if (!c) {
      if (m_timeline->sequenceTrackId() != 0) {
        m_transport->setFileCaption(
            vs::formatPreviewCaption(vs::PreviewClockMode::Sequence, QString(), true));
        m_transport->setProxyBadge(QStringLiteral("Pista extra"));
      } else {
        m_transport->setFileCaption(QString());
        m_transport->setProxyBadge(QString());
      }
    } else if (c->track != 0) {
      m_transport->setFileCaption(
          vs::formatPreviewCaption(vs::PreviewClockMode::Sequence, c->label, true));
      m_transport->setProxyBadge(QStringLiteral("Pista extra"));
    } else {
      const QString badge = c->path.contains(QStringLiteral("/proxies/"))
                                ? QStringLiteral("Vista previa")
                                : QString();
      m_transport->setFileCaption(
          vs::formatPreviewCaption(vs::PreviewClockMode::Sequence, c->label, false));
      m_transport->setProxyBadge(badge);
    }
  }
  applyPreviewVolume();
  syncTitleAnimPreview();
  updateEmptySequenceTransport();
  updateSequenceCompositor();
}

void MainWindow::applyPreviewModeToggle(bool sequenceMode) {
  const bool hasAsset = m_mediaLibrary && !m_mediaLibrary->currentAssetId().isEmpty();
  switch (vs::resolvePreviewToggle(sequenceMode, hasAsset)) {
  case vs::PreviewToggleResult::EnterSequence:
    enterSequencePreview();
    break;
  case vs::PreviewToggleResult::EnterMedia:
    enterMediaPreview(m_mediaLibrary->currentAssetId());
    break;
  case vs::PreviewToggleResult::RejectMediaNoAsset:
    if (m_transport)
      m_transport->setPreviewModeSequence(true);
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Selecciona un medio en la biblioteca"));
    break;
  }
}

void MainWindow::enterSequencePreview() {
  const bool keepPlaying =
      vs::keepPlayingOnPreviewModeSwitch() && m_preview && !m_preview->paused();
  m_previewSequenceMode = true;
  lockPreview(false);
  if (keepPlaying)
    m_sequencePlaying = true;
  syncPreviewModeChrome();
  syncProgramCanvasVisible();
  if (m_side)
    applyCaptionsPreview(m_side->captionsText());
  followTimelinePreview();
  if (keepPlaying && usesTimelineClockPlayback()) {
    m_sequencePlaying = true;
    if (!m_emptySeqPlaying) {
      m_emptySeqPlaying = true;
      m_emptySeqClock.start();
      if (m_emptySeqTimer)
        m_emptySeqTimer->start();
    }
    updatePlayIcon(true);
    applyGapBackgroundPreview();
    updateEmptySequenceTransport();
  }
}

void MainWindow::enterMediaPreview(const QString &assetId) {
  if (assetId.isEmpty() || !m_preview)
    return;
  const QString path = EngineBridge::scrubPath(assetId);
  if (path.isEmpty())
    return;
  const bool keepPlaying = vs::keepPlayingOnPreviewModeSwitch() && !m_preview->paused();
  stopEmptySequencePlayback();
  lockPreview(false);
  m_followingTimeline = false;
  m_previewSequenceMode = false;
  m_sequencePlaying = false;
  syncPreviewModeChrome();
  syncProgramCanvasVisible();
  if (m_previewHost) {
    m_previewHost->setGapVisible(false);
    m_previewHost->setPlayerVisible(true);
    m_previewHost->setEmptyVisible(false);
  }
  m_preview->setSubtitleFile(QString());
  const double speed = m_transport ? m_transport->speedCombo()->currentData().toDouble() : 1.0;
  m_preview->setSpeed(speed > 0.01 ? speed : 1.0);
  m_preview->setLoop(m_transport && m_transport->loopButton() &&
                     m_transport->loopButton()->isChecked());
  m_preview->setPauseOnLoad(!keepPlaying);
  loadPreview(path);
  if (m_transport) {
    m_transport->setFileCaption(QFileInfo(path).fileName());
    if (!vs::mediaPreviewShowsSequenceProxyBadge())
      m_transport->setProxyBadge(QString());
  }
  applyLookPreview();
  applyPreviewVolume();
  if (keepPlaying)
    m_preview->setPaused(false);
  else
    m_preview->setPaused(true);
  updatePlayIcon(keepPlaying);
  updateTransportClocks();
  if (m_scrub && m_preview->duration() > 0.0) {
    const QSignalBlocker block(m_scrub);
    const double dur = m_preview->duration();
    m_scrub->setValue(
        static_cast<int>(qBound(0.0, (m_preview->position() / dur) * 1000.0, 1000.0)));
  }
}

void MainWindow::syncPreviewModeChrome() {
  if (!m_transport)
    return;
  m_transport->setPreviewModeSequence(m_previewSequenceMode);
  const bool hasAsset = m_mediaLibrary && !m_mediaLibrary->currentAssetId().isEmpty();
  m_transport->setMediaModeEnabled(hasAsset);
}

void MainWindow::syncProgramCanvasVisible() {
  if (m_previewHost)
    m_previewHost->setProgramOverlaysVisible(vs::previewShowsProgramCanvas(m_previewSequenceMode),
                                             vs::previewShowsAspectGuide(m_previewSequenceMode));
  else if (m_canvas)
    m_canvas->setVisible(vs::previewShowsProgramCanvas(m_previewSequenceMode));
}

void MainWindow::skipTimeline(double seconds) {
  if (!vs::transportSkipUsesTimeline(m_previewSequenceMode)) {
    if (!m_preview)
      return;
    double next = m_preview->position() + seconds;
    if (next < 0.0)
      next = 0.0;
    const double dur = m_preview->duration();
    if (dur > 0.0 && next > dur)
      next = dur;
    m_preview->seek(next);
    return;
  }
  m_previewCtl.skip(seconds);
  if (usesSequenceTimelineScrub())
    updateEmptySequenceTransport();
}

bool MainWindow::isEmptySequencePreview() const {
  return m_previewSequenceMode && m_timeline && m_timeline->clips().isEmpty();
}

bool MainWindow::usesTimelineClockPlayback() const {
  if (!m_previewSequenceMode || !m_timeline)
    return false;
  return m_previewCtl.previewPlan().useTimelineClock;
}

bool MainWindow::usesSequenceTimelineScrub() const { return m_previewSequenceMode && m_timeline; }

void MainWindow::stopGapTimer() {
  m_emptySeqPlaying = false;
  m_seqClockClipId.clear();
  m_emptySeqClock.invalidate();
  if (m_emptySeqTimer)
    m_emptySeqTimer->stop();
}

void MainWindow::stopEmptySequencePlayback() {
  m_sequencePlaying = false;
  stopGapTimer();
  updatePlayIcon(false);
}

void MainWindow::updateEmptySequenceTransport() {
  if (!usesSequenceTimelineScrub() || !m_timeline || !m_transport)
    return;
  const double t = m_timeline->playhead();
  const double span = qMax(0.01, m_timeline->spanSeconds());
  m_transport->setClock(vs::formatPrimaryClock(vs::PreviewClockMode::Sequence, t, span));
  if (m_scrub) {
    const QSignalBlocker block(m_scrub);
    m_scrub->setValue(static_cast<int>(qBound(0.0, (t / span) * 1000.0, 1000.0)));
  }
}

void MainWindow::tickEmptySequence() {
  if (!usesTimelineClockPlayback() || !m_timeline || !m_emptySeqPlaying) {
    if (m_sequencePlaying && m_emptySeqPlaying) {
      stopGapTimer();
      followTimelinePreview();
      if (m_preview)
        m_preview->setPaused(false);
      updatePlayIcon(true);
      return;
    }
    stopEmptySequencePlayback();
    return;
  }
  const double speed = m_transport ? m_transport->speedCombo()->currentData().toDouble() : 1.0;
  const double span = m_timeline->spanSeconds();
  // Delta real: con un delta fijo por tick, cualquier retraso del bucle de
  // eventos desincronizaba el reloj de hueco respecto al de reproducción.
  const qint64 elapsedMs = m_emptySeqClock.isValid() ? m_emptySeqClock.restart() : 0;
  const double dt = elapsedMs > 0 ? qMin(elapsedMs, qint64(250)) / 1000.0 : 0.0;
  double t = m_timeline->playhead() + dt * speed;
  if (t >= span - 0.001) {
    if (m_transport && m_transport->loopButton() && m_transport->loopButton()->isChecked()) {
      t = 0.0;
    } else {
      t = span;
      stopEmptySequencePlayback();
    }
  }
  m_updatingPlayheadFromPreview = true;
  m_timeline->setPlayhead(t);
  m_updatingPlayheadFromPreview = false;
  if (!isEmptySequencePreview()) {
    const TimelineClip *seq = m_timeline->programClipAt(t);
    const QString id = seq ? seq->id : QString();
    if (id != m_seqClockClipId) {
      m_seqClockClipId = id;
      followTimelinePreview();
    } else if (m_sequencePlaying && seq && m_preview && m_preview->duration() > 0.0) {
      // Mismo clip: mpv tiene que seguir en play. Si queda pausado, solo se
      // ve un fotograma y no hay audio del recorte.
      const double clipSpeed = seq->speed > 0.01 ? seq->speed : 1.0;
      const double src = qMax(0.0, vs::sourceFromTimeline(seq->start, seq->sourceIn, t, clipSpeed));
      m_preview->setSpeed(clipSpeed * speed);
      if (vs::followShouldIssueSeek(m_preview->position(), src, m_pendingSourceSeek, false)) {
        m_pendingSourceSeek = src;
        m_preview->seek(src);
      }
      if (vs::pausePrimaryUntilPendingSeekLands(m_pendingSourceSeek, m_preview->position()))
        m_preview->setPrimaryPaused(true);
      else
        m_preview->setPaused(false);
    }
  }
  updateEmptySequenceTransport();
  applyPreviewVolume();
  updateSequenceCompositor();
  if (m_titleAnimIn || m_titleAnimOut)
    syncTitleAnimPreview();
  if (m_emptySeqPlaying)
    updatePlayIcon(true);
}

void MainWindow::bindPreviewController() {
  m_previewCtl.timeline = m_timeline;
  m_previewCtl.preview = m_preview;
  m_previewCtl.host = m_previewHost;
  m_previewCtl.transport = m_transport;
  m_previewCtl.scrub = m_scrub;
  m_previewCtl.previewPath = &m_previewPath;
  m_previewCtl.following = &m_followingTimeline;
  m_previewCtl.sequenceMode = &m_previewSequenceMode;
  m_previewCtl.updatingPlayhead = &m_updatingPlayheadFromPreview;
  m_previewCtl.scrubbing = &m_scrubbing;
  m_previewCtl.sequencePlaying = &m_sequencePlaying;
  m_previewCtl.pendingSeek = &m_pendingSourceSeek;
  m_previewCtl.lastShownPos = &m_lastShownPos;
  m_previewCtl.lastShownDur = &m_lastShownDur;
  m_previewCtl.loadFile = [this](const QString &path) { loadPreview(path); };
  m_previewCtl.setEmpty = [this](bool on) { setPreviewEmptyVisible(on); };
  m_previewCtl.startGapPlayback = [this] {
    if (m_emptySeqPlaying) {
      if (m_emptySeqTimer && !m_emptySeqTimer->isActive()) {
        m_emptySeqClock.start();
        m_emptySeqTimer->start();
      }
      return;
    }
    m_sequencePlaying = true;
    m_emptySeqPlaying = true;
    m_emptySeqClock.start();
    if (m_emptySeqTimer)
      m_emptySeqTimer->start();
    updatePlayIcon(true);
    applyGapBackgroundPreview();
    updateEmptySequenceTransport();
    applyPreviewVolume();
  };
  m_previewCtl.stopGapTimer = [this] { stopGapTimer(); };
  m_previewCtl.stopGapPlayback = [this] { stopEmptySequencePlayback(); };
  m_previewCtl.isGapPlaybackActive = [this] { return m_emptySeqPlaying; };
  m_previewCtl.refreshPreviewFilters = [this] { applyLookPreview(); };
  m_previewCtl.refreshTitleAnim = [this] { syncTitleAnimPreview(); };
  m_previewCtl.isBackgroundVideo = [this] {
    return m_background.type == QLatin1String("video") && !m_background.path.isEmpty();
  };
  m_previewCtl.onClocks = [this] {
    if (usesSequenceTimelineScrub())
      updateEmptySequenceTransport();
  };
}

void MainWindow::loadSidecarsAsync() {
  const QString script = mainwindow_detail::findSetupSidecarsScript();
  if (script.isEmpty()) {
    QMessageBox::warning(
        this, QStringLiteral("Sidecars"),
        QStringLiteral("No se encontró el instalador.\n"
                       "Desde el repo: cd apps/linux-studio && ./scripts/setup-sidecars.sh"));
    return;
  }
  auto *proc = new QProcess(this);
  proc->setProcessChannelMode(QProcess::MergedChannels);
  connect(proc, qOverload<int, QProcess::ExitStatus>(&QProcess::finished), this,
          [this, proc](int code, QProcess::ExitStatus) {
            const QString out = QString::fromUtf8(proc->readAll().trimmed());
            if (code == 0) {
              QSettings().setValue(QStringLiteral("onboarding/done"), true);
              QMessageBox::information(
                  this, QStringLiteral("Sidecars"),
                  QStringLiteral("Sidecars instalados. Abre Ayuda → Doctor para verificar."));
              vs::doctor::invalidate();
              onDoctor();
            } else {
              QMessageBox::warning(this, QStringLiteral("Sidecars"),
                                   out.isEmpty() ? QStringLiteral("La instalación falló.") : out);
            }
            proc->deleteLater();
          });
  if (m_studioStatus)
    m_studioStatus->setNotice(QStringLiteral("Instalando sidecars…"));
  proc->start(QStringLiteral("bash"), {script});
}

void MainWindow::updateTransportClocks() { m_previewCtl.updateClocks(); }

void MainWindow::applyClipThumb(const QString &mediaPath) {
  if (!m_timeline || mediaPath.isEmpty())
    return;
  const QVector<vs::engine::Asset> assets = vs::engine::parseAssets(EngineBridge::listAssetsJson());
  if (const vs::engine::Asset *a = vs::engine::findByPath(assets, mediaPath)) {
    const QString id = a->id;
    const QString master = a->masterPath;
    const QString proxy = a->proxyPath;
    auto stamp = [this](const QString &path, const QPixmap &px) {
      if (!path.isEmpty())
        m_timeline->setClipThumb(path, px);
    };
    if (!a->thumbPath.isEmpty() && QFileInfo::exists(a->thumbPath)) {
      const QPixmap px(a->thumbPath);
      stamp(mediaPath, px);
      stamp(master, px);
      stamp(proxy, px);
      return;
    }
    if (m_pendingThumbIds.contains(id))
      return;
    m_pendingThumbIds.insert(id);
    QPointer<MainWindow> self(this);
    const QString pathCopy = mediaPath;
    const QString masterCopy = master;
    const QString proxyCopy = proxy;
    runIo([self, id, pathCopy, masterCopy, proxyCopy] {
      const QString generatedThumb = EngineBridge::generateAssetThumb(id);
      QMetaObject::invokeMethod(
          qApp,
          [self, id, pathCopy, masterCopy, proxyCopy, generatedThumb] {
            if (!self)
              return;
            self->m_pendingThumbIds.remove(id);
            if (!self->m_timeline || generatedThumb.isEmpty() || !QFileInfo::exists(generatedThumb))
              return;
            const QPixmap px(generatedThumb);
            self->m_timeline->setClipThumb(pathCopy, px);
            if (!masterCopy.isEmpty() && masterCopy != pathCopy)
              self->m_timeline->setClipThumb(masterCopy, px);
            if (!proxyCopy.isEmpty() && proxyCopy != pathCopy && proxyCopy != masterCopy)
              self->m_timeline->setClipThumb(proxyCopy, px);
          },
          Qt::QueuedConnection);
    });
  }
}

void MainWindow::applyPreviewVolume() {
  if (!m_preview)
    return;
  if (!vs::previewMixesTimelineAudio(m_previewSequenceMode)) {
    m_preview->syncExtraAudio({}, 1.0);
    return;
  }
  const vs::SequencePreviewPlan plan =
      m_timeline ? m_previewCtl.previewPlan() : vs::SequencePreviewPlan{};
  const int voice = m_side ? m_side->voiceMix() : 100;
  const int musicPct = m_side ? m_side->musicMix() : 100;
  double primary = vs::sequencePrimaryMixPercent(plan.kind, voice, musicPct) / 100.0;
  if (m_timeline) {
    const double t = m_timeline->playhead();
    const TimelineClip *seq = m_timeline->programClipAt(t);
    const TimelineClip *under = m_timeline->clipUnderPlayhead();
    QString videoPath;
    QString videoMaster;
    double videoSrc = 0.0;
    if (plan.kind == vs::SequencePreviewKind::SequenceVideo && seq) {
      videoPath = seq->path;
      videoMaster = seq->masterPath;
      videoSrc = qMax(0.0, vs::sourceFromTimeline(seq->start, seq->sourceIn, t, seq->speed));
      if (m_timeline->trackMuted(seq->track))
        primary = 0.0;
      else
        primary *= vs::clipAudioGain(t - seq->start, seq->duration, seq->volume, seq->fadeIn,
                                     seq->fadeOut);
    } else if (plan.kind == vs::SequencePreviewKind::AudioPrimary) {
      const auto primaryCues =
          vs::extraAudioCuesAt(t, 0.0, m_timeline->clips(), m_timeline->tracks(), QString());
      if (!primaryCues.isEmpty()) {
        videoPath = primaryCues[0].path;
        videoSrc = primaryCues[0].sourceTime;
        for (const TimelineClip &c : m_timeline->clips()) {
          if (c.path == videoPath || c.masterPath == videoPath) {
            if (!c.masterPath.isEmpty())
              videoMaster = c.masterPath;
            break;
          }
        }
      }
      if (under && under->path == videoPath) {
        if (m_timeline->trackMuted(under->track))
          primary = 0.0;
        else
          primary *= vs::clipAudioGain(t - under->start, under->duration, under->volume,
                                       under->fadeIn, under->fadeOut);
      }
    } else if (plan.kind == vs::SequencePreviewKind::GapSilent) {
      primary = 0.0;
    } else if (plan.mutePrimary) {
      primary = 0.0;
      videoPath = m_background.path;
    } else if (plan.kind == vs::SequencePreviewKind::Still && seq) {
      videoPath = seq->path;
      videoMaster = seq->masterPath;
      primary = 0.0;
    }
    const auto cues = vs::extraAudioCuesAt(t, videoSrc, m_timeline->clips(), m_timeline->tracks(),
                                           videoPath, videoMaster);
    QVector<vs::ExtraAudioCue> preview = vs::takeExtraAudioPreview(cues);
    const double music = (m_side ? m_side->musicMix() : 100.0) / 100.0;
    for (vs::ExtraAudioCue &cue : preview)
      cue.gain *= music;
    if (!preview.isEmpty())
      m_preview->syncExtraAudio(preview, primary);
    else
      m_preview->syncExtraAudio({}, primary);
    return;
  }
  m_preview->syncExtraAudio({}, primary);
}
