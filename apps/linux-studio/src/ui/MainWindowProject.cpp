#include "ui/MainWindow.h"
#include "ui/MainWindowHelpers.h"
#include "ui/AutomatePanel.h"
#include "ui/EngineJson.h"
#include "ui/TimelineWidget.h"
#include "ui/TimelineRangeStrip.h"
#include "ui/CanvasOverlay.h"
#include "ui/InspectorPanel.h"
#include "ui/StudioSidePanels.h"
#include "ui/ProjectsDialog.h"
#include "ui/ExportDialog.h"
#include "ui/ExportQueue.h"
#include "ui/ExportClipIsolate.h"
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
#include <QUrl>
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
  m_projectPath = EngineBridge::currentProjectPath();
  m_dirty = false;
  refreshAssets();
  syncChrome();
}

void MainWindow::onSave() {
  if (m_projectPath.isEmpty()) {
    onSaveAs();
    return;
  }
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

void MainWindow::onSaveAs() {
  QString start = m_projectPath;
  if (start.isEmpty()) {
    const QString home = QDir::homePath();
    const QString es = QDir(home).filePath(QStringLiteral("Documentos"));
    const QString en = QDir(home).filePath(QStringLiteral("Documents"));
    const QString root = QDir(es).exists() || !QDir(en).exists() ? es : en;
    const QString dest = QDir(root).filePath(QStringLiteral("Video Studio"));
    QDir().mkpath(dest);
    start = QDir(dest).filePath(m_projectName + QStringLiteral(".vstudio"));
  }
  QString path =
      QFileDialog::getSaveFileName(this, QStringLiteral("Guardar proyecto"), start,
                                   QStringLiteral("Proyecto Video Studio (*.vstudio);;Todos (*)"));
  if (path.isEmpty())
    return;
  if (!path.endsWith(QLatin1String(".vstudio"), Qt::CaseInsensitive))
    path += QStringLiteral(".vstudio");
  if (!EngineBridge::saveProjectAs(path, timelineJson())) {
    QMessageBox::warning(this, QStringLiteral("Guardar como"), EngineBridge::lastError());
    return;
  }
  m_projectPath = path;
  m_projectId = EngineBridge::currentProject();
  const QString name = EngineBridge::currentProjectName();
  if (!name.isEmpty())
    m_projectName = name;
  m_dirty = false;
  clearAutosave();
  if (m_studioStatus)
    m_studioStatus->setNotice(QStringLiteral("Proyecto guardado"));
  syncChrome();
}

QString MainWindow::activeProjectId() const {
  return m_projectId.isEmpty() ? EngineBridge::currentProject() : m_projectId;
}

QString MainWindow::autosaveFilePath() const {
  if (!m_projectPath.isEmpty())
    return ProjectSession::autosaveSidecarPath(m_projectPath);
  return ProjectSession::untitledAutosavePath(EngineBridge::dataRoot());
}

void MainWindow::rematchTimelineMedia(const QString &oldPath, const QString &newPath) {
  if (!m_timeline || oldPath.isEmpty() || newPath.isEmpty() || oldPath == newPath)
    return;
  QVector<TimelineClip> clips = m_timeline->clips();
  bool changed = false;
  for (TimelineClip &c : clips) {
    if (c.masterPath == oldPath) {
      c.masterPath = newPath;
      changed = true;
    }
    if (c.path == oldPath) {
      c.path = newPath;
      changed = true;
    }
  }
  if (changed)
    m_timeline->setClips(clips);
}

void MainWindow::clearAutosave() {
  ProjectSession::clearAutosaveAt(autosaveFilePath());
  ProjectSession::clearAutosave(EngineBridge::dataRoot(), activeProjectId());
}

void MainWindow::autosaveTick() {
  if (!m_dirty || m_restoringProject)
    return;
  const QString path = autosaveFilePath();
  if (path.isEmpty())
    return;
  if (!ProjectSession::writeAutosaveAt(path, timelineJson()))
    return;
  if (m_studioStatus)
    m_studioStatus->setNotice(QStringLiteral("Autoguardado"));
}

void MainWindow::maybeRecoverAutosave() {
  const QString root = EngineBridge::dataRoot();
  const QString projectId = activeProjectId();
  QString json = ProjectSession::readAutosaveAt(autosaveFilePath());
  if (json.isEmpty() || ProjectSession::isEmpty(json))
    json = ProjectSession::readAutosave(root, projectId);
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
    clearAutosave();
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

void MainWindow::ensureExportUi() {
  if (!m_exportQueue) {
    m_exportQueue = new ExportQueue(this);
    connect(m_exportQueue, &ExportQueue::updated, this, [this] {
      m_exportBusy = m_exportQueue && m_exportQueue->isBusy();
      if (m_exportDlg)
        m_exportDlg->setQueue(m_exportQueue->model(), m_exportQueue->recentPaths());
      if (m_studioStatus) {
        const QString line = m_exportQueue->statusLine();
        if (!line.isEmpty())
          m_studioStatus->setNotice(line);
      }
    });
    connect(m_exportQueue, &ExportQueue::notice, this, [this](const QString &text) {
      if (m_studioStatus)
        m_studioStatus->setNotice(text);
    });
  }
  if (!m_exportDlg) {
    m_exportDlg = new ExportDialog(EngineBridge::hwEncoder(), this);
    connect(m_exportDlg, &ExportDialog::sequenceRequested, this,
            [this] { enqueueExportSequence(false); });
    connect(m_exportDlg, &ExportDialog::clipsRequested, this, &MainWindow::enqueueExportClips);
    connect(m_exportDlg, &ExportDialog::audioOnlyRequested, this, &MainWindow::enqueueExportAudio);
    connect(m_exportDlg, &ExportDialog::stillRequested, this, &MainWindow::enqueueExportStill);
    connect(m_exportDlg, &ExportDialog::cancelJobRequested, this, [this](const QString &id) {
      if (m_exportQueue)
        m_exportQueue->cancelJob(id);
    });
    connect(m_exportDlg, &ExportDialog::cancelQueuedRequested, this, [this] {
      if (m_exportQueue)
        m_exportQueue->cancelQueued();
    });
    connect(m_exportDlg, &ExportDialog::openFolderRequested, this, [this] {
      const QString path = EngineBridge::dataRoot() + QStringLiteral("/exports");
      QDesktopServices::openUrl(QUrl::fromLocalFile(path));
      if (m_studioStatus)
        m_studioStatus->setNotice(QStringLiteral("Carpeta exports abierta"));
    });
    connect(m_exportDlg, &ExportDialog::playPathRequested, this, [this](const QString &path) {
      if (!path.isEmpty())
        loadPreview(path);
    });
  }
  refreshExportDialog();
}

void MainWindow::refreshExportDialog() {
  if (!m_exportDlg)
    return;
  m_exportDlg->setDefaultAspect(m_projectAspect);
  m_exportDlg->setDefaultStem(m_projectName);
  const QString srt = m_side ? m_side->captionsText() : QString();
  m_exportDlg->setCaptionsAvailable(!srt.trimmed().isEmpty());
  m_exportDlg->setOutputHint(EngineBridge::dataRoot() + QStringLiteral("/exports/"));
  QJsonObject root = QJsonDocument::fromJson(timelineJson().toUtf8()).object();
  const vs::ClipExportCounts n = vs::clipExportCounts(root);
  m_exportDlg->setClipCounts(n.video, n.looseAudio);
  if (m_exportQueue)
    m_exportDlg->setQueue(m_exportQueue->model(), m_exportQueue->recentPaths());
}

static vs::ExportJob jobFromDialog(ExportDialog *dlg, vs::ExportKind kind, const QString &title,
                                   const QString &captions) {
  vs::ExportJob j;
  j.kind = kind;
  j.title = title;
  if (!dlg)
    return j;
  j.height = dlg->heightPx();
  j.aspect = dlg->aspect();
  j.quality = dlg->quality();
  j.fileStem = dlg->fileStem();
  j.burnCaptions = dlg->burnCaptions();
  j.writeSidecarSrt = dlg->writeSidecarSrt();
  j.captionsSrt = captions;
  j.audioOnly = kind == vs::ExportKind::AudioOnly;
  return j;
}

static QString snapshotWithOptionalRange(const QString &timelineJson, TimelineWidget *timeline,
                                         bool withRange) {
  QJsonObject root = QJsonDocument::fromJson(timelineJson.toUtf8()).object();
  if (withRange && timeline && timeline->hasWorkArea()) {
    QJsonObject exp = root.value(QStringLiteral("export")).toObject();
    exp.insert(QStringLiteral("rangeIn"), timeline->workAreaIn());
    exp.insert(QStringLiteral("rangeOut"), timeline->workAreaOut());
    root.insert(QStringLiteral("export"), exp);
  }
  return QString::fromUtf8(QJsonDocument(root).toJson(QJsonDocument::Compact));
}

void MainWindow::enqueueExportSequence(bool requireRange) {
  if (!vs::timelineDurationsReady(m_pendingDurationIds.size())) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Esperando la duración de los clips…"));
    return;
  }
  if (requireRange && (!m_timeline || !m_timeline->hasWorkArea())) {
    QMessageBox::information(
        this, QStringLiteral("Exportar clip"),
        QStringLiteral("Marca un rango con «Crear rango» y ajusta los extremos en la barra "
                       "encima de la línea de tiempo.\n\nTambién puedes usar I (entrada) y O "
                       "(salida) con el cabezal."));
    return;
  }
  ensureExportUi();
  const bool withRange = requireRange || (m_timeline && m_timeline->hasWorkArea());
  vs::ExportJob job =
      jobFromDialog(m_exportDlg, vs::ExportKind::Sequence,
                    withRange ? QStringLiteral("Secuencia (rango)") : QStringLiteral("Secuencia"),
                    m_side ? m_side->captionsText() : QString());
  job.timelineJson = snapshotWithOptionalRange(timelineJson(), m_timeline, withRange);
  m_exportQueue->enqueue(std::move(job));
}

void MainWindow::enqueueExportClips() {
  if (!vs::timelineDurationsReady(m_pendingDurationIds.size())) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Esperando la duración de los clips…"));
    return;
  }
  ensureExportUi();
  const QJsonObject root = QJsonDocument::fromJson(timelineJson().toUtf8()).object();
  const QVector<vs::ClipExportSpec> specs = vs::clipExportJobs(root);
  if (specs.isEmpty()) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("No hay clips exportables."));
    return;
  }
  const QString captions = m_side ? m_side->captionsText() : QString();
  const QString stem = m_exportDlg->fileStem();
  int i = 0;
  for (const vs::ClipExportSpec &spec : specs) {
    ++i;
    vs::ExportJob job = jobFromDialog(
        m_exportDlg, spec.audioOnly ? vs::ExportKind::AudioOnly : vs::ExportKind::Clip, spec.title,
        captions);
    job.timelineJson = QString::fromUtf8(QJsonDocument(spec.json).toJson(QJsonDocument::Compact));
    job.fileStem = QStringLiteral("%1_%2").arg(stem).arg(i, 2, 10, QLatin1Char('0'));
    job.audioOnly = spec.audioOnly;
    job.burnCaptions = spec.audioOnly ? false : job.burnCaptions;
    m_exportQueue->enqueue(std::move(job));
  }
}

void MainWindow::enqueueExportAudio() {
  if (!vs::timelineDurationsReady(m_pendingDurationIds.size())) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Esperando la duración de los clips…"));
    return;
  }
  ensureExportUi();
  vs::ExportJob job =
      jobFromDialog(m_exportDlg, vs::ExportKind::AudioOnly, QStringLiteral("Solo audio"),
                    m_side ? m_side->captionsText() : QString());
  job.timelineJson = snapshotWithOptionalRange(timelineJson(), m_timeline,
                                               m_timeline && m_timeline->hasWorkArea());
  job.audioOnly = true;
  job.burnCaptions = false;
  m_exportQueue->enqueue(std::move(job));
}

void MainWindow::enqueueExportStill() {
  ensureExportUi();
  if (!m_timeline) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("No hay línea de tiempo."));
    return;
  }
  const double t = m_timeline->playhead();
  if (m_timeline->playheadInGap(t)) {
    if (m_studioStatus)
      m_studioStatus->setNotice(
          QStringLiteral("El cabezal está en un hueco (no hay clip de vídeo)."));
    return;
  }
  vs::ExportJob job =
      jobFromDialog(m_exportDlg, vs::ExportKind::Thumbnail, QStringLiteral("Miniatura"), QString());
  job.timelineJson = timelineJson();
  job.stillAtSec = t;
  m_exportQueue->enqueue(std::move(job));
}

void MainWindow::onExportClip() { enqueueExportSequence(true); }

void MainWindow::onExport() {
  if (!vs::timelineDurationsReady(m_pendingDurationIds.size())) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Esperando la duración de los clips…"));
    return;
  }
  ensureExportUi();
  m_exportDlg->show();
  m_exportDlg->raise();
  m_exportDlg->activateWindow();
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
                                 ? QStringLiteral("No hay SRT. Ejecuta Automatizar con subtítulos.")
                                 : QStringLiteral("Esta tarea no tiene SRT."));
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
  lockPreview(false);
  m_previewSequenceMode = true;
  if (m_transport)
    m_transport->setPreviewModeSequence(true);
  addPathToTimeline(path, QFileInfo(path).fileName(), path);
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
  followTimelinePreview();
  QString notice =
      QStringLiteral("Resultado en la línea de tiempo. Revisa el corte y exporta (Ctrl+E).");
  if (!srtBody.trimmed().isEmpty())
    notice += QStringLiteral(" Subtítulos en Textos (tecla 3).");
  if (m_studioStatus)
    m_studioStatus->setNotice(notice);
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
  else {
    CompositionSnapshot cur = captureComposition();
    if (m_compHistory.undo(cur)) {
      m_compUndoOpen = false;
      applyCompositionSnapshot(cur);
    }
  }
  updateUndoRedoActions();
}

void MainWindow::onRedo() {
  if (m_timeline && m_timeline->canRedo())
    m_timeline->redo();
  else if (m_canvas && m_canvas->canRedo())
    m_canvas->redo();
  else {
    CompositionSnapshot cur = captureComposition();
    if (m_compHistory.redo(cur)) {
      m_compUndoOpen = false;
      applyCompositionSnapshot(cur);
    }
  }
  updateUndoRedoActions();
}

void MainWindow::updateUndoRedoActions() {
  const bool canUndo = (m_timeline && m_timeline->canUndo()) || (m_canvas && m_canvas->canUndo()) ||
                       m_compHistory.canUndo();
  const bool canRedo = (m_timeline && m_timeline->canRedo()) || (m_canvas && m_canvas->canRedo()) ||
                       m_compHistory.canRedo();
  if (m_actUndo)
    m_actUndo->setEnabled(canUndo);
  if (m_actRedo)
    m_actRedo->setEnabled(canRedo);
}

MainWindow::CompositionSnapshot MainWindow::captureComposition() const {
  CompositionSnapshot snap;
  snap.look.brightness = m_lookBrightness;
  snap.look.contrast = m_lookContrast;
  snap.look.saturation = m_lookSaturation;
  snap.look.temperature = m_lookTemperature;
  snap.look.tint = m_lookTint;
  snap.look.preset = m_lookPreset;
  snap.background = m_background;
  snap.voiceMix = m_side ? m_side->voiceMix() : 100;
  snap.musicMix = m_side ? m_side->musicMix() : 100;
  snap.titleAnimIn = m_titleAnimIn;
  snap.titleAnimOut = m_titleAnimOut;
  return snap;
}

void MainWindow::applyCompositionSnapshot(const CompositionSnapshot &snap) {
  m_applyingCompUndo = true;
  m_lookBrightness = snap.look.brightness;
  m_lookContrast = snap.look.contrast;
  m_lookSaturation = snap.look.saturation;
  m_lookTemperature = snap.look.temperature;
  m_lookTint = snap.look.tint;
  m_lookPreset = snap.look.preset;
  if (m_inspector)
    m_inspector->setLook(m_lookBrightness, m_lookContrast, m_lookSaturation, m_lookTemperature,
                         m_lookTint, m_lookPreset);
  setProjectBackground(snap.background, false);
  if (m_side) {
    m_side->setVoiceMix(snap.voiceMix);
    m_side->setMusicMix(snap.musicMix);
  }
  m_titleAnimIn = snap.titleAnimIn;
  m_titleAnimOut = snap.titleAnimOut;
  if (m_motion)
    m_motion->setTitleAnim(m_titleAnimIn, m_titleAnimOut);
  applyLookPreview();
  applyPreviewVolume();
  syncTitleAnimPreview();
  m_applyingCompUndo = false;
  markDirty();
}

void MainWindow::noteCompositionEdit() {
  if (m_restoringProject || m_applyingCompUndo)
    return;
  if (!m_compUndoOpen) {
    m_compHistory.push(captureComposition());
    m_compUndoOpen = true;
  }
  if (m_compUndoHoldTimer)
    m_compUndoHoldTimer->start(450);
  updateUndoRedoActions();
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
      const QStringList lines = vs::engine::parseProxyPending(EngineBridge::proxyPendingJson());
      proxyTip = lines.isEmpty()
                     ? QStringLiteral("Generando vista previa…")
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
    doc.musicMix = m_side->musicMix();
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
  if (m_mediaLibrary)
    doc.library = m_mediaLibrary->library();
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
    if (!doc.clips.isEmpty()) {
      m_timeline->setClips(doc.clips);
      bindTimelineClipsToProxies();
    }
    m_timeline->setMarkers(doc.markers);
    if (doc.workOut > doc.workIn)
      m_timeline->setWorkArea(doc.workIn, doc.workOut);
    m_timeline->setMinSpanSeconds(doc.minSpanSeconds);
    m_timeline->clearEditHistory();
    refreshMarkerMenu();
  }
  restoreUiLayout(doc.ui);
  if (m_mediaLibrary)
    m_mediaLibrary->setLibrary(doc.library);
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
    int musicPct = qRound(doc.musicMix);
    if (qAbs(doc.musicMix - 1.0) < 0.001)
      musicPct = 100;
    else if (doc.musicMix > 0.0 && doc.musicMix <= 1.5)
      musicPct = qRound(doc.musicMix * 100.0);
    m_side->setMusicMix(qBound(0, musicPct, 150));
    applyPreviewVolume();
  }
  if (m_timeline) {
    for (const TimelineClip &c : m_timeline->clips()) {
      applyClipThumb(c.path);
      if (!c.masterPath.isEmpty() && c.masterPath != c.path)
        applyClipThumb(c.masterPath);
    }
  }
  if (m_previewSequenceMode) {
    enterSequencePreview();
  } else if (m_mediaLibrary && !m_mediaLibrary->currentAssetId().isEmpty()) {
    enterMediaPreview(m_mediaLibrary->currentAssetId());
  } else {
    m_followingTimeline = false;
    syncPreviewModeChrome();
    syncProgramCanvasVisible();
    applyPreviewVolume();
  }
  syncClipOverlay();
  m_restoringProject = false;
  m_dirty = false;
  m_compHistory.clear();
  m_compUndoOpen = false;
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
    m_side->setVoiceMix(100);
    m_side->setMusicMix(100);
  }
  m_titleAnimIn = false;
  m_titleAnimOut = false;
  if (m_motion)
    m_motion->setTitleAnim(false, false);
  m_compHistory.clear();
  m_compUndoOpen = false;
  if (m_inspector) {
    m_inspector->setLook(0.0, 1.0, 1.0);
    m_inspector->setTimelineClip(QString(), false);
  }
  if (m_mediaLibrary)
    m_mediaLibrary->setLibrary({});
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
