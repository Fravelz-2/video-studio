#include "ui/MainWindow.h"
#include "ui/MainWindowHelpers.h"
#include "ui/AutomatePanel.h"
#include "ui/TimelineWidget.h"
#include "ui/TimelineRangeStrip.h"
#include "ui/CanvasOverlay.h"
#include "ui/InspectorPanel.h"
#include "ui/StudioSidePanels.h"
#include "ui/ProjectsDialog.h"
#include "ui/ExportDialog.h"
#include "ui/ExportWorker.h"
#include "ui/PreviewHost.h"
#include "ui/TransportBar.h"
#include "ui/StudioStatusBar.h"
#include "ui/MediaLibraryPanel.h"
#include "ui/CapturePanel.h"
#include "ui/MotionPanel.h"
#include "ui/StillStudioWindow.h"
#include "ui/RailButton.h"
#include "ui/IconButton.h"
#include "ui/IconHelper.h"
#include "ui/Theme.h"
#include "engine/EngineBridge.h"
#include "preview/MpvWidget.h"
#include "ui/ProjectSession.h"
#include "ui/StudioAsync.h"
#include "ui/SequencePlayback.h"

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
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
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
#include <thread>

void MainWindow::onProjects() { onOpenProject(); }

void MainWindow::onNewProject() {
  ProjectsDialog dlg(this);
  dlg.setInitialTab(1);
  if (dlg.exec() == QDialog::Accepted)
    applyOpenedProject(dlg);
}

void MainWindow::onOpenProject() {
  ProjectsDialog dlg(this);
  dlg.setInitialTab(0);
  if (dlg.exec() == QDialog::Accepted)
    applyOpenedProject(dlg);
}

void MainWindow::applyOpenedProject(ProjectsDialog &dlg) {
  resetEditState();
  if (dlg.isOpenExisting()) {
    m_projectId = dlg.openedProjectId();
    m_projectName = dlg.selectedTemplate();
    restoreTimeline(EngineBridge::loadProject());
  } else {
    m_projectName = dlg.selectedTemplate();
    const QString id = EngineBridge::createProject(m_projectName);
    if (id.isEmpty()) {
      QMessageBox::warning(
          this, QStringLiteral("Nuevo proyecto"),
          QStringLiteral("No se pudo crear el proyecto.\n%1").arg(EngineBridge::lastError()));
      return;
    }
    m_projectId = id;
  }
  m_dirty = false;
  refreshAssets();
  syncChrome();
}

void MainWindow::onSave() {
  if (!EngineBridge::saveProject(timelineJson())) {
    QMessageBox::warning(this, QStringLiteral("Guardar"), EngineBridge::lastError());
    return;
  }
  m_dirty = false;
  clearAutosave();
  if (m_studioStatus)
    m_studioStatus->setNotice(QStringLiteral("Proyecto guardado"));
  syncChrome();
}

QString MainWindow::activeProjectId() const {
  return m_projectId.isEmpty() ? EngineBridge::currentProject() : m_projectId;
}

void MainWindow::clearAutosave() {
  ProjectSession::clearAutosave(EngineBridge::dataRoot(), activeProjectId());
}

void MainWindow::autosaveTick() {
  if (!m_dirty || m_restoringProject || m_exportBusy)
    return;
  const QString projectId = activeProjectId();
  if (projectId.isEmpty())
    return;
  if (!ProjectSession::writeAutosave(EngineBridge::dataRoot(), projectId, timelineJson()))
    return;
  if (m_studioStatus)
    m_studioStatus->setNotice(QStringLiteral("Autoguardado"));
}

void MainWindow::maybeRecoverAutosave() {
  const QString root = EngineBridge::dataRoot();
  const QString projectId = activeProjectId();
  if (root.isEmpty() || projectId.isEmpty())
    return;
  const QString json = ProjectSession::readAutosave(root, projectId);
  if (json.isEmpty() || ProjectSession::isEmpty(json))
    return;

  QMessageBox box(this);
  box.setWindowTitle(QStringLiteral("Recuperar trabajo"));
  box.setText(QStringLiteral("La sesión anterior se cerró sin guardar.\n"
                             "Hay un autoguardado más reciente que el proyecto."));
  auto *recoverBtn = box.addButton(QStringLiteral("Recuperar"), QMessageBox::AcceptRole);
  auto *discardBtn = box.addButton(QStringLiteral("Descartar"), QMessageBox::DestructiveRole);
  for (QAbstractButton *btn : {recoverBtn, discardBtn}) {
    btn->setCursor(Qt::PointingHandCursor);
    if (auto *pb = qobject_cast<QPushButton *>(btn)) {
      pb->setAutoDefault(false);
      pb->setDefault(false);
    }
  }
  box.exec();
  if (box.clickedButton() == discardBtn) {
    ProjectSession::clearAutosave(root, projectId);
    return;
  }
  restoreTimeline(json);
  // Lo recuperado sigue sin estar en el proyecto: que se vea como pendiente.
  markDirty();
  if (m_studioStatus)
    m_studioStatus->setNotice(QStringLiteral("Trabajo recuperado del autoguardado"));
}

void MainWindow::updateExportRangeLabel() {
  if (!m_timeline)
    return;
  const bool hasClips = !m_timeline->clips().isEmpty();
  if (m_rangeBar)
    m_rangeBar->setVisible(hasClips);
  if (m_createRangeBtn)
    m_createRangeBtn->setVisible(hasClips);
  if (m_clearRangeBtn)
    m_clearRangeBtn->setVisible(hasClips);
  if (m_exportClipBtn)
    m_exportClipBtn->setVisible(hasClips);
  const bool hasRange = m_timeline->hasWorkArea();
  if (m_createRangeBtn)
    m_createRangeBtn->setEnabled(hasClips && !hasRange);
  if (!hasRange) {
    if (m_exportClipBtn)
      m_exportClipBtn->setEnabled(false);
    if (m_clearRangeBtn)
      m_clearRangeBtn->setEnabled(false);
    return;
  }
  if (m_exportClipBtn)
    m_exportClipBtn->setEnabled(true);
  if (m_clearRangeBtn)
    m_clearRangeBtn->setEnabled(true);
}

void MainWindow::runTimelineExport(const QJsonObject &exportOpts, const QString &busyNotice,
                                   const QString &doneNotice) {
  if (!vs::timelineDurationsReady(m_pendingDurationIds.size())) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Esperando la duración de los clips…"));
    return;
  }
  if (m_exportBusy) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Exportación en curso…"));
    return;
  }
  m_exportBusy = true;
  lockPreview(true);
  if (m_studioStatus)
    m_studioStatus->setNotice(busyNotice);

  auto *thread = new QThread(this);
  QJsonObject root = QJsonDocument::fromJson(timelineJson().toUtf8()).object();
  root.insert(QStringLiteral("export"), exportOpts);
  const QString json = QString::fromUtf8(QJsonDocument(root).toJson(QJsonDocument::Compact));
  const int height = exportOpts.value(QStringLiteral("height")).toInt(1080);
  const bool doBurn = exportOpts.value(QStringLiteral("burnCaptions")).toBool(false);
  const QString captions = m_side ? m_side->captionsText() : QString();
  auto *worker =
      new ExportWorker(json, height, exportOpts.value(QStringLiteral("aspect")).toString(), doBurn,
                       doBurn ? captions : QString());
  worker->moveToThread(thread);
  connect(thread, &QThread::started, worker, &ExportWorker::run);
  connect(
      worker, &ExportWorker::finished, this,
      [this, thread, worker, doneNotice](const QString &path) {
        m_exportBusy = false;
        if (m_studioStatus)
          m_studioStatus->setNotice(doneNotice);
        QMessageBox box(this);
        box.setWindowTitle(QStringLiteral("Exportar"));
        box.setText(QStringLiteral("Exportación lista.\n%1\n¿Reproducir el archivo?").arg(path));
        auto *playBtn = box.addButton(QStringLiteral("Reproducir"), QMessageBox::YesRole);
        auto *keepBtn = box.addButton(QStringLiteral("Seguir en el corte"), QMessageBox::NoRole);
        box.setDefaultButton(qobject_cast<QPushButton *>(keepBtn));
        box.exec();
        if (box.clickedButton() == playBtn) {
          lockPreview(true);
          loadPreview(path);
        }
        thread->quit();
        worker->deleteLater();
      });
  connect(worker, &ExportWorker::failed, this, [this, thread, worker](const QString &err) {
    m_exportBusy = false;
    if (!err.contains(QStringLiteral("cancel"), Qt::CaseInsensitive))
      QMessageBox::warning(this, QStringLiteral("Exportar"),
                           err.isEmpty() ? QStringLiteral("Timeline vacía o sin rutas de media.")
                                         : err);
    if (m_studioStatus)
      m_studioStatus->setNotice(err.contains(QStringLiteral("cancel"))
                                    ? QStringLiteral("Exportación cancelada")
                                    : QStringLiteral("Exportación falló"));
    thread->quit();
    worker->deleteLater();
  });
  connect(thread, &QThread::finished, thread, &QObject::deleteLater);
  thread->start();
}

void MainWindow::onExportClip() {
  if (!m_timeline) {
    return;
  }
  if (!m_timeline->hasWorkArea()) {
    QMessageBox::information(
        this, QStringLiteral("Exportar clip"),
        QStringLiteral("Marca un rango con «Crear rango» y ajusta los extremos en la barra "
                       "encima de la línea de tiempo.\n\nTambién puedes usar I (entrada) y O "
                       "(salida) con el cabezal."));
    return;
  }
  QJsonObject exp;
  exp.insert(QStringLiteral("height"), 1080);
  exp.insert(QStringLiteral("aspect"), m_projectAspect);
  exp.insert(QStringLiteral("burnCaptions"), false);
  exp.insert(QStringLiteral("rangeIn"), m_timeline->workAreaIn());
  exp.insert(QStringLiteral("rangeOut"), m_timeline->workAreaOut());
  runTimelineExport(exp, QStringLiteral("Exportando clip…"), QStringLiteral("Clip exportado"));
}

void MainWindow::onExport() {
  if (!vs::timelineDurationsReady(m_pendingDurationIds.size())) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Esperando la duración de los clips…"));
    return;
  }
  if (m_exportBusy) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Exportación en curso…"));
    return;
  }
  ExportDialog dlg(EngineBridge::hwEncoder(), this);
  dlg.setDefaultAspect(m_projectAspect);
  const QString srt = m_side ? m_side->captionsText() : QString();
  dlg.setCaptionsAvailable(!srt.trimmed().isEmpty());
  dlg.setOutputHint(EngineBridge::dataRoot() + QStringLiteral("/exports/"));
  QPointer<ExportDialog> dlgPtr = &dlg;
  connect(&dlg, &ExportDialog::cancelExportRequested, this, [this] {
    if (!EngineBridge::cancelExport() && m_studioStatus)
      m_studioStatus->setNotice(
          QStringLiteral("No se pudo cancelar: %1").arg(EngineBridge::lastError()));
  });
  connect(&dlg, &ExportDialog::exportRequested, this,
          [this, dlgPtr](int h, const QString &aspect, bool burn) {
            if (m_exportBusy)
              return;
            QJsonObject exp;
            exp.insert(QStringLiteral("height"), h);
            exp.insert(QStringLiteral("aspect"), aspect);
            exp.insert(QStringLiteral("burnCaptions"), burn);
            dlgPtr->setBusy(true);
            runTimelineExport(exp, QStringLiteral("Exportando…"),
                              QStringLiteral("Exportación lista"));
            if (dlgPtr)
              dlgPtr->accept();
          });
  dlg.exec();
  if (m_exportBusy && !EngineBridge::cancelExport() && m_studioStatus)
    m_studioStatus->setNotice(
        QStringLiteral("No se pudo cancelar: %1").arg(EngineBridge::lastError()));
}

void MainWindow::onJobActivity(const QString &text) {
  m_jobStatusText = text;
  m_jobsPollNeeded = true;
  updateStatus();
}

void MainWindow::onAddResultPath(const QString &path) {
  if (path.isEmpty())
    return;
  addPathToTimeline(path, QFileInfo(path).fileName());
}

void MainWindow::onAutoCaptions(const QString &payload) {
  if (payload == QLatin1String("__auto_asr__")) {
    onHydrateCaptions();
    return;
  }
  applyCaptionsPreview(payload);
  markDirty();
}

void MainWindow::onHydrateCaptions() {
  if (!m_side)
    return;
  m_side->showCaptionsTab();
  QString srt;
  if (!m_captionsJobId.isEmpty())
    srt = EngineBridge::jobCaptions(m_captionsJobId, m_captionsPreset);
  if (srt.trimmed().isEmpty())
    srt = EngineBridge::latestCaptions();
  if (srt.trimmed().isEmpty()) {
    m_side->setCaptionsText(QString());
    m_side->setCaptionsError(m_captionsJobId.isEmpty()
                                 ? QStringLiteral("No hay SRT. Ejecuta Automate con subtítulos.")
                                 : QStringLiteral("Este job no tiene SRT."));
    if (m_preview)
      m_preview->setSubtitleFile(QString());
    return;
  }
  m_side->setCaptionsText(srt);
  m_side->setCaptionsError(QString());
  applyCaptionsPreview(srt);
}

void MainWindow::onTtfpsUpdated(double seconds) {
  if (m_studioStatus)
    m_studioStatus->setTtfps(seconds);
}

void MainWindow::onOpenInEditor(const QString &path, const QString &srtPath, const QString &jobId,
                                const QString &preset) {
  if (path.isEmpty())
    return;
  addPathToTimeline(path, QFileInfo(path).fileName(), path);
  loadPreview(path);
  setPreviewEmptyVisible(false);
  QString srtBody;
  if (!srtPath.isEmpty() && QFileInfo::exists(srtPath)) {
    QFile f(srtPath);
    if (f.open(QIODevice::ReadOnly))
      srtBody = QString::fromUtf8(f.readAll());
  }
  m_captionsJobId = jobId;
  m_captionsPreset = preset;
  if (srtBody.trimmed().isEmpty() && !jobId.isEmpty())
    srtBody = EngineBridge::jobCaptions(jobId, preset);
  if (m_side && !srtBody.trimmed().isEmpty())
    m_side->setCaptionsText(srtBody);
  applyCaptionsPreview(srtBody);
  lockPreview(true);
  m_workPreviewPath = path;
  showModule(mainwindow_detail::RailTextos);
  if (m_side)
    m_side->showCaptionsTab();
  markDirty();
}

void MainWindow::onPackReady(const QString &path) {
  if (path.isEmpty() || !m_preview)
    return;
  loadPreview(path);
  setPreviewEmptyVisible(false);
}

void MainWindow::onUndo() {
  if (m_timeline && m_timeline->canUndo())
    m_timeline->undo();
  else if (m_canvas && m_canvas->canUndo())
    m_canvas->undo();
  updateUndoRedoActions();
}

void MainWindow::onRedo() {
  if (m_timeline && m_timeline->canRedo())
    m_timeline->redo();
  else if (m_canvas && m_canvas->canRedo())
    m_canvas->redo();
  updateUndoRedoActions();
}

void MainWindow::updateUndoRedoActions() {
  const bool canUndo = (m_timeline && m_timeline->canUndo()) || (m_canvas && m_canvas->canUndo());
  const bool canRedo = (m_timeline && m_timeline->canRedo()) || (m_canvas && m_canvas->canRedo());
  if (m_actUndo)
    m_actUndo->setEnabled(canUndo);
  if (m_actRedo)
    m_actRedo->setEnabled(canRedo);
}

void MainWindow::onCanvasSelection(const QString &id) {
  QString text;
  QString fill;
  QRectF rect;
  if (m_canvas) {
    for (const CanvasElement &el : m_canvas->elements()) {
      if (el.id == id) {
        text = el.text;
        fill = el.fill;
        rect = el.rect;
        break;
      }
    }
  }
  m_inspector->setTarget(id, QStringLiteral("text"), text, rect, fill);
  if (m_inspector) {
    if (id.isEmpty())
      m_inspector->setContextTitle(QStringLiteral("Inspector"),
                                   QStringLiteral("Selecciona un clip en la pista"));
    else
      m_inspector->setContextTitle(QStringLiteral("Título"), QStringLiteral("Texto en el canvas"));
  }
}

void MainWindow::onTransform(const QString &id, double x, double y, double w, double h) {
  auto els = m_canvas->elements();
  for (CanvasElement &el : els) {
    if (el.id == id) {
      el.rect = QRectF(x, y, w, h);
      break;
    }
  }
  m_canvas->setElements(els);
  markDirty();
}

void MainWindow::onTextChanged(const QString &id, const QString &text) {
  auto els = m_canvas->elements();
  for (CanvasElement &el : els) {
    if (el.id == id) {
      el.text = text;
      break;
    }
  }
  m_canvas->setElements(els);
  markDirty();
  syncChrome();
}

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
                                        "(estimado %1 MB, libre %2 MB).")
                             .arg(need / (1024 * 1024))
                             .arg(free / (1024 * 1024)));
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
        const QString id = QJsonDocument::fromJson(imported.toUtf8())
                               .object()
                               .value(QStringLiteral("id"))
                               .toString();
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
  for (const QJsonValue &v :
       QJsonDocument::fromJson(EngineBridge::listAssetsJson().toUtf8()).array()) {
    const QJsonObject o = v.toObject();
    if (o.value(QStringLiteral("id")).toString() == lastId) {
      name = o.value(QStringLiteral("original_name")).toString();
      break;
    }
  }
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
}

void MainWindow::onAssetActivated(const QString &id) {
  if (id.isEmpty() || !m_preview)
    return;
  stopEmptySequencePlayback();
  lockPreview(false);
  m_followingTimeline = false;
  m_previewSequenceMode = false;
  if (m_transport)
    m_transport->setPreviewModeSequence(false);
  if (m_previewHost)
    m_previewHost->setGapVisible(false);
  if (m_previewHost)
    m_previewHost->setPlayerVisible(true);
  const QString name = m_mediaLibrary ? m_mediaLibrary->assetName(id) : id;
  if (m_automate)
    m_automate->setSelectedAssetId(id, name);
  loadPreview(EngineBridge::scrubPath(id));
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
  addPathToTimeline(previewPath, label, masterPath);
}

void MainWindow::addPathToTimeline(const QString &previewPath, const QString &label,
                                   const QString &masterPath, double startTime, int trackId) {
  if (previewPath.isEmpty() || !m_preview || !m_timeline)
    return;
  loadPreview(previewPath);
  const QString vidId = QUuid::createUuid().toString(QUuid::WithoutBraces);
  const QString audId = QUuid::createUuid().toString(QUuid::WithoutBraces);
  const QString master = masterPath.isEmpty() ? previewPath : masterPath;
  const bool isAudioFile = previewPath.endsWith(QStringLiteral(".m4a"), Qt::CaseInsensitive) ||
                           previewPath.endsWith(QStringLiteral(".mp3"), Qt::CaseInsensitive) ||
                           previewPath.endsWith(QStringLiteral(".wav"), Qt::CaseInsensitive);
  int dest = trackId;
  if (dest < 0)
    dest = isAudioFile ? 2 : 0;
  // Si es video pero se soltó en una pista de audio, redirigir a la pista de video
  if (!isAudioFile && dest >= 0 && !m_timeline->isVideoTrack(dest))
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
  const bool linkAv = !isAudioFile && destVideo && dest == 0 && !m_timeline->trackLocked(2);
  if (isAudioFile || !destVideo) {
    c.id = audId;
    c.track = destVideo ? 2 : dest;
    if (m_timeline->isVideoTrack(c.track))
      c.track = 2;
    dest = c.track;
    clips.push_back(c);
  } else if (linkAv) {
    TimelineClip audio;
    audio.id = audId;
    audio.label = c.label + QStringLiteral(" (audio)");
    audio.path = previewPath;
    audio.masterPath = master;
    audio.sourceIn = 0;
    audio.track = 2;
    audio.start = c.start;
    audio.duration = c.duration;
    audio.mediaDuration = c.mediaDuration;
    audio.linkedId = c.id;
    c.linkedId = audio.id;
    clips.push_back(c);
    clips.push_back(audio);
  } else {
    clips.push_back(c);
  }
  m_timeline->setClips(clips);
  m_timeline->applyLaneResolve(c.id, dest, c.start);
  if (linkAv)
    m_timeline->applyLaneResolve(audId, 2, c.start);
  applyClipThumb(previewPath);
  m_pendingDurationIds.clear();
  if (placeholderDur) {
    m_pendingDurationIds.append(c.id);
    if (linkAv)
      m_pendingDurationIds.append(audId);
  }
  setPreviewEmptyVisible(false);
  markDirty();
  followTimelinePreview();
}

void MainWindow::updateStatus() {
  if (m_studioStatus) {
    m_studioStatus->setProjectName(m_projectName);
    if (m_dirty)
      m_studioStatus->setSaveStatus(QStringLiteral("Sin guardar"), QStringLiteral("danger"));
    else
      m_studioStatus->setSaveStatus(QStringLiteral("Guardado"));
    QString job = m_jobStatusText;
    if (job.contains(QStringLiteral("Sin jobs")) || job.contains(QStringLiteral("Sin tareas")) ||
        job.contains(QStringLiteral("idle")))
      job = QStringLiteral("Sin tareas");
    else if (job.length() > 48)
      job = job.left(45) + QStringLiteral("…");
    m_studioStatus->setJobStatus(job);
    m_studioStatus->setEncoder(QStringLiteral("Codificador %1").arg(EngineBridge::hwEncoder()));
    const int proxyN = EngineBridge::proxyPendingCount();
    QString proxyTip;
    if (proxyN > 0) {
      const QJsonObject o =
          QJsonDocument::fromJson(EngineBridge::proxyPendingJson().toUtf8()).object();
      const QJsonArray items = o.value(QStringLiteral("items")).toArray();
      QStringList lines;
      for (const QJsonValue &v : items)
        lines.append(v.toString());
      proxyTip = lines.isEmpty()
                     ? QStringLiteral("Generando proxies…")
                     : QStringLiteral("Pendientes:\n%1").arg(lines.join(QStringLiteral("\n")));
    }
    m_studioStatus->setProxyCount(proxyN, proxyTip);
  }
}

QString MainWindow::timelineJson() const {
  ProjectDocument doc;
  if (m_timeline) {
    doc.clips = m_timeline->clips();
    doc.tracks = m_timeline->tracks();
    doc.markers = m_timeline->markers();
  }
  if (m_canvas)
    doc.canvas = m_canvas->elements();
  if (m_side) {
    doc.captions = m_side->captionsText();
    doc.voiceMix = m_side->voiceMix();
  }
  if (m_timeline && m_timeline->hasWorkArea()) {
    doc.workIn = m_timeline->workAreaIn();
    doc.workOut = m_timeline->workAreaOut();
  }
  if (m_timeline)
    doc.minSpanSeconds = m_timeline->minSpanSeconds();
  doc.look.brightness = m_lookBrightness;
  doc.look.contrast = m_lookContrast;
  doc.look.saturation = m_lookSaturation;
  doc.look.temperature = m_lookTemperature;
  doc.look.tint = m_lookTint;
  doc.look.preset = m_lookPreset;
  doc.background = m_background;
  doc.titleAnimIn = m_titleAnimIn;
  doc.titleAnimOut = m_titleAnimOut;
  doc.aspect = m_projectAspect;
  doc.ui = uiLayoutJson();
  return ProjectSession::encode(doc);
}

void MainWindow::restoreTimeline(const QString &json) {
  if (ProjectSession::isEmpty(json)) {
    resetEditState();
    return;
  }
  m_restoringProject = true;
  const ProjectDocument doc = ProjectSession::decode(json);
  setProjectAspect(doc.aspect, false);
  if (doc.hasLook) {
    m_lookBrightness = doc.look.brightness;
    m_lookContrast = doc.look.contrast;
    m_lookSaturation = doc.look.saturation;
    m_lookTemperature = doc.look.temperature;
    m_lookTint = doc.look.tint;
    m_lookPreset = doc.look.preset;
    if (m_inspector)
      m_inspector->setLook(m_lookBrightness, m_lookContrast, m_lookSaturation, m_lookTemperature,
                           m_lookTint, m_lookPreset);
  }
  setProjectBackground(doc.background, false);
  m_titleAnimIn = doc.titleAnimIn;
  m_titleAnimOut = doc.titleAnimOut;
  if (m_motion)
    m_motion->setTitleAnim(m_titleAnimIn, m_titleAnimOut);
  if (m_timeline) {
    if (!doc.tracks.isEmpty())
      m_timeline->setTracks(doc.tracks);
    if (!doc.clips.isEmpty())
      m_timeline->setClips(doc.clips);
    m_timeline->setMarkers(doc.markers);
    if (doc.workOut > doc.workIn)
      m_timeline->setWorkArea(doc.workIn, doc.workOut);
    m_timeline->setMinSpanSeconds(doc.minSpanSeconds);
    if (m_minSpanSpin) {
      QSignalBlocker block(m_minSpanSpin);
      m_minSpanSpin->setValue(doc.minSpanSeconds);
    }
    m_timeline->clearEditHistory();
    refreshMarkerMenu();
  }
  restoreUiLayout(doc.ui);
  if (m_canvas && !doc.canvas.isEmpty())
    m_canvas->setElements(doc.canvas);
  if (m_side) {
    if (!doc.captions.isEmpty())
      m_side->setCaptionsText(doc.captions);
    int pct = qRound(doc.voiceMix);
    if (qAbs(doc.voiceMix - 1.0) < 0.001)
      pct = 100;
    else if (doc.voiceMix > 0.0 && doc.voiceMix <= 1.5)
      pct = qRound(doc.voiceMix * 100.0);
    m_side->setVoiceMix(qBound(0, pct, 150));
    applyPreviewVolume();
  }
  if (m_timeline) {
    for (const TimelineClip &c : m_timeline->clips())
      applyClipThumb(c.path);
  }
  followTimelinePreview();
  applyLookPreview();
  syncClipOverlay();
  m_restoringProject = false;
  m_dirty = false;
  syncChrome();
}

void MainWindow::resetEditState() {
  m_followingTimeline = false;
  m_updatingPlayheadFromPreview = false;
  m_pendingSourceSeek = -1.0;
  m_captionsJobId.clear();
  m_captionsPreset.clear();
  m_pendingDurationIds.clear();
  m_lookBrightness = 0.0;
  m_lookContrast = 1.0;
  m_lookSaturation = 1.0;
  m_lookTemperature = 0.0;
  m_lookTint = 0.0;
  m_lookPreset.clear();
  setProjectBackground(ProjectBackground{}, false);
  setProjectAspect(QStringLiteral("16:9"), false);
  m_previewPath.clear();
  m_workPreviewPath.clear();
  m_previewLocked = false;
  if (m_timeline) {
    m_timeline->setClips({});
    m_timeline->setTracks({});
    m_timeline->setMarkers({});
    m_timeline->setPlayhead(0);
    m_timeline->clearEditHistory();
    refreshMarkerMenu();
  }
  if (m_canvas)
    m_canvas->setElements({});
  if (m_side) {
    m_side->setCaptionsText(QString());
    m_side->setCaptionsError({});
  }
  if (m_inspector) {
    m_inspector->setLook(0.0, 1.0, 1.0);
    m_inspector->setTimelineClip(QString(), false);
  }
  if (m_preview) {
    m_preview->stopPlayback();
    m_preview->setSubtitleFile(QString());
  }
  stopEmptySequencePlayback();
  if (m_previewHost) {
    m_previewHost->setPlayerVisible(false);
    m_previewHost->setGapVisible(true);
    m_previewHost->setEmptyVisible(true);
  }
  if (m_transport) {
    m_transport->setFileCaption(QString());
    m_transport->setProxyBadge(QString());
    m_transport->setSourceClock(QString());
    m_transport->setCutClock(QString());
  }
  m_dirty = false;
}

void MainWindow::syncChrome() {
  const QString dirtyMark = m_dirty ? QStringLiteral("• ") : QString();
  setWindowTitle(QStringLiteral("%1Video Studio — %2").arg(dirtyMark, m_projectName));
  updateStatus();
  updateUndoRedoActions();
}

void MainWindow::markDirty() {
  if (m_restoringProject || m_dirty)
    return;
  m_dirty = true;
  syncChrome();
}

void MainWindow::setProjectAspect(const QString &aspect, bool dirty) {
  const QString normalized = aspect.isEmpty() ? QStringLiteral("16:9") : aspect;
  if (m_projectAspect == normalized && m_previewHost) {
    if (m_transport)
      m_transport->setAspect(normalized);
    if (m_aspectGroup) {
      for (QAction *a : m_aspectGroup->actions()) {
        a->setChecked(a->data().toString() == normalized);
      }
    }
    return;
  }
  m_projectAspect = normalized;
  if (m_previewHost)
    m_previewHost->setAspect(normalized);
  if (m_transport)
    m_transport->setAspect(normalized);
  if (m_aspectGroup) {
    for (QAction *a : m_aspectGroup->actions()) {
      a->setChecked(a->data().toString() == normalized);
    }
  }
  if (dirty)
    markDirty();
}

void MainWindow::refreshMarkerMenu() {
  if (!m_markerGo)
    return;
  QMenu *menu = m_markerGo->menu();
  if (!menu) {
    menu = new QMenu(m_markerGo);
    m_markerGo->setMenu(menu);
  }
  menu->clear();
  if (!m_timeline || m_timeline->markers().isEmpty()) {
    auto *empty = menu->addAction(QStringLiteral("Sin marcadores"));
    empty->setEnabled(false);
    return;
  }
  int i = 0;
  for (const TimelineMarker &m : m_timeline->markers()) {
    const int idx = i++;
    const QString label = QStringLiteral("%1  %2 s").arg(m.label).arg(m.time, 0, 'f', 1);
    menu->addAction(label, this, [this, idx] {
      if (!m_timeline || idx < 0 || idx >= m_timeline->markers().size())
        return;
      m_timeline->setPlayhead(m_timeline->markers()[idx].time);
      followTimelinePreview();
    });
  }
}

void MainWindow::addMarkerAtPlayhead() {
  if (!m_timeline)
    return;
  m_timeline->addMarker(m_timeline->playhead(), QStringLiteral("M"));
}

void MainWindow::seekRelativeMarker(int direction) {
  if (!m_timeline)
    return;
  const int idx = direction > 0 ? m_timeline->nextMarkerIndex(m_timeline->playhead())
                                : m_timeline->prevMarkerIndex(m_timeline->playhead());
  if (idx < 0)
    return;
  const auto marks = m_timeline->markers();
  if (idx >= marks.size())
    return;
  m_timeline->setPlayhead(marks[idx].time);
  followTimelinePreview();
}
