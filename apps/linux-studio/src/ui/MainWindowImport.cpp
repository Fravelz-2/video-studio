#include "ui/MainWindow.h"
#include "ui/MainWindowHelpers.h"
#include "ui/AutomatePanel.h"
#include "ui/EngineJson.h"
#include "ui/FormatBytes.h"
#include "ui/TimelineLane.h"
#include "ui/TimelineWidget.h"
#include "ui/EngineJson.h"
#include "ui/MediaLibraryPanel.h"
#include "ui/PreviewHost.h"
#include "ui/TransportBar.h"
#include "ui/PreviewMode.h"
#include "ui/StudioStatusBar.h"
#include "ui/StillStudioWindow.h"
#include "engine/EngineBridge.h"
#include "preview/MpvWidget.h"
#include "ui/StudioAsync.h"

#include <QApplication>
#include <QFileDialog>
#include <QFileInfo>
#include <QMessageBox>
#include <QPointer>
#include <QUuid>
#include <QVector>

void MainWindow::onImport() {
  const QStringList files = QFileDialog::getOpenFileNames(
      this, QStringLiteral("Importar medios"), QString(),
      QStringLiteral("Vídeo o audio (*.mp4 *.mkv *.mov *.webm *.mp3 *.wav *.m4a);;Todos (*)"));
  if (files.isEmpty())
    return;
  importPaths(files);
}

void MainWindow::importPaths(const QStringList &files) {
  if (files.isEmpty())
    return;

  qint64 need = 0;
  for (const QString &f : files)
    need += QFileInfo(f).size() / 20;
  const qint64 free = EngineBridge::freeSpaceBytes();
  if (free > 0 && need > free) {
    QMessageBox::warning(this, QStringLiteral("Espacio"),
                         QStringLiteral("Puede no haber espacio suficiente para proxies "
                                        "(estimado %1, libre %2).")
                             .arg(vs::formatBytes(need), vs::formatBytes(free)));
  }

  qint64 largeBytes = 0;
  int largeCount = 0;
  for (const QString &f : files) {
    const qint64 sz = QFileInfo(f).size();
    if (vs::engine::importNeedsCopyConfirm(sz)) {
      largeBytes += sz;
      ++largeCount;
    }
  }
  if (largeCount > 0) {
    const auto ans = QMessageBox::question(
        this, QStringLiteral("Importar"),
        QStringLiteral("Hay %1 archivo(s) grandes (%2). Si no se puede usar un enlace, "
                       "se copiarán al proyecto. ¿Continuar?")
            .arg(largeCount)
            .arg(vs::formatBytes(largeBytes)),
        QMessageBox::Yes | QMessageBox::No, QMessageBox::No);
    if (ans != QMessageBox::Yes)
      return;
  }

  if (m_importPending) {
    QMessageBox::information(this, QStringLiteral("Importar"),
                             QStringLiteral("Ya hay una importación en curso. Espera a que "
                                            "termine antes de añadir más medios."));
    return;
  }

  // `importFile` copia el archivo entero: con varios GB esto congelaba la ventana
  // sin ningún progreso. Va al pool y la UI se entera archivo a archivo.
  m_importPending = true;
  const int total = files.size();
  showImportProgress(0, total);
  showModule(mainwindow_detail::RailMedios);

  QPointer<MainWindow> self(this);
  runIo([self, files, total] {
    QString lastId;
    QStringList errors;
    int done = 0;
    for (const QString &f : files) {
      const QString imported = EngineBridge::importFile(f, false);
      if (imported.isEmpty()) {
        // El error es global en el engine: leerlo aquí, antes de otra llamada.
        errors << QStringLiteral("%1: %2").arg(QFileInfo(f).fileName(), EngineBridge::lastError());
      } else {
        const QString id = vs::engine::parseImportedId(imported);
        if (!id.isEmpty())
          lastId = id;
      }
      ++done;
      QMetaObject::invokeMethod(
          qApp,
          [self, done, total] {
            if (self)
              self->showImportProgress(done, total);
          },
          Qt::QueuedConnection);
    }
    QMetaObject::invokeMethod(
        qApp,
        [self, lastId, errors] {
          if (self)
            self->finishImport(lastId, errors);
        },
        Qt::QueuedConnection);
  });
}

void MainWindow::showImportProgress(int done, int total) {
  if (!m_studioStatus)
    return;
  if (done >= total)
    m_studioStatus->setNotice({});
  else
    m_studioStatus->setNotice(QStringLiteral("Importando %1 de %2…").arg(done + 1).arg(total));
}

void MainWindow::finishImport(const QString &lastId, const QStringList &errors) {
  m_importPending = false;
  if (m_studioStatus)
    m_studioStatus->setNotice({});
  refreshAssets();
  updateStatus();
  markDirty();
  if (!errors.isEmpty())
    QMessageBox::warning(this, QStringLiteral("Importar"), errors.join(QLatin1Char('\n')));
  if (lastId.isEmpty())
    return;
  if (m_mediaLibrary)
    m_mediaLibrary->selectAsset(lastId);
  QString name = lastId;
  const QVector<vs::engine::Asset> assets = vs::engine::parseAssets(EngineBridge::listAssetsJson());
  if (const vs::engine::Asset *a = vs::engine::findById(assets, lastId))
    name = a->displayName();
  if (m_automate)
    m_automate->setSelectedAssetId(lastId, name);
}

void MainWindow::refreshAssets() {
  if (m_mediaLibrary)
    m_mediaLibrary->setProxyPendingCount(EngineBridge::proxyPendingCount());
  if (m_mediaLibrary)
    m_mediaLibrary->refreshAssets();
  if (m_stillStudio)
    m_stillStudio->refreshAssets();
  syncPreviewModeChrome();
}

void MainWindow::onAssetActivated(const QString &id) {
  if (id.isEmpty())
    return;
  const QString name = m_mediaLibrary ? m_mediaLibrary->assetName(id) : id;
  if (m_automate)
    m_automate->setSelectedAssetId(id, name);
  const bool clipSelected = m_timeline && !m_timeline->selectedClipId().isEmpty();
  if (vs::librarySelectionEntersMedia(clipSelected))
    enterMediaPreview(id);
}

void MainWindow::onAssetDoubleClicked(const QString &id) {
  if (id.isEmpty())
    return;
  const QString previewPath = EngineBridge::scrubPath(id);
  if (previewPath.isEmpty())
    return;
  QString label = m_mediaLibrary ? m_mediaLibrary->assetName(id) : id;
  QString masterPath = m_mediaLibrary ? m_mediaLibrary->assetMasterPath(id) : previewPath;
  if (masterPath.isEmpty())
    masterPath = previewPath;
  addPathToTimeline(previewPath, label, masterPath, -1, -1, id);
}

void MainWindow::addPathToTimeline(const QString &previewPath, const QString &label,
                                   const QString &masterPath, double startTime, int trackId,
                                   const QString &assetId) {
  if (previewPath.isEmpty() || !m_preview || !m_timeline)
    return;
  loadPreview(previewPath);
  const QString vidId = QUuid::createUuid().toString(QUuid::WithoutBraces);
  const QString audId = QUuid::createUuid().toString(QUuid::WithoutBraces);
  const QString master = masterPath.isEmpty() ? previewPath : masterPath;
  MediaStreams streams = guessMediaStreams(previewPath, master, label);
  if (!assetId.isEmpty() && m_mediaLibrary) {
    const MediaStreams known = m_mediaLibrary->assetStreams(assetId);
    if (known.known)
      streams = known;
  }
  int dest = trackId;
  if (dest < 0)
    dest = streams.hasVideo ? 0 : 2;
  if (streams.hasVideo && dest >= 0 && !m_timeline->isVideoTrack(dest))
    dest = 0;
  if (m_timeline->trackLocked(dest)) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Pista bloqueada"));
    return;
  }
  const bool destVideo = m_timeline->isVideoTrack(dest);
  TimelineClip c;
  c.id = vidId;
  c.label = label.isEmpty() ? QFileInfo(previewPath).fileName() : label;
  c.path = previewPath;
  c.masterPath = master;
  c.sourceIn = 0;
  c.track = dest;
  c.start = startTime >= 0.0 ? startTime : m_timeline->playhead();
  const bool placeholderDur = !(m_preview->duration() > 0);
  c.duration = placeholderDur ? 10.0 : m_preview->duration();
  c.mediaDuration = placeholderDur ? 0 : m_preview->duration();
  auto clips = m_timeline->clips();
  const int audioTrack = m_timeline->firstUnlockedAudioTrackId();
  const LinkedAvPlan plan =
      planLinkedAv(streams.hasVideo, streams.hasAudio, dest, destVideo, audioTrack);
  if (plan.audioOnly) {
    c.id = audId;
    c.track = plan.audioTrack;
    dest = c.track;
    clips.push_back(c);
  } else if (plan.link) {
    TimelineClip audio;
    audio.id = audId;
    audio.label = c.label + QStringLiteral(" (audio)");
    audio.path = previewPath;
    audio.masterPath = master;
    audio.sourceIn = 0;
    audio.track = plan.audioTrack;
    audio.start = c.start;
    audio.duration = c.duration;
    audio.mediaDuration = c.mediaDuration;
    audio.linkedId = c.id;
    c.linkedId = audio.id;
    c.track = plan.videoTrack;
    clips.push_back(c);
    clips.push_back(audio);
  } else {
    clips.push_back(c);
  }
  m_timeline->setClips(clips);
  m_timeline->applyLaneResolve(c.id, dest, c.start);
  if (plan.link)
    m_timeline->applyLaneResolve(audId, plan.audioTrack, c.start);
  int shownVideo = c.track;
  int shownAudio = plan.audioTrack;
  for (const TimelineClip &placed : m_timeline->clips()) {
    if (placed.id == c.id)
      shownVideo = placed.track;
    if (plan.link && placed.id == audId)
      shownAudio = placed.track;
  }
  if (plan.link)
    m_timeline->ensureTracksVisible(shownVideo, shownAudio);
  else
    m_timeline->ensureTracksVisible(shownVideo);
  applyClipThumb(previewPath);
  m_pendingDurationIds.clear();
  if (placeholderDur) {
    m_pendingDurationIds.append(c.id);
    if (plan.link)
      m_pendingDurationIds.append(audId);
  }
  setPreviewEmptyVisible(false);
  markDirty();
  followTimelinePreview();
}
