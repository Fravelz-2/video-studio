#include "ui/MainWindow.h"
#include "ui/AutomatePanel.h"
#include "ui/TimelineWidget.h"
#include "ui/CanvasOverlay.h"
#include "ui/InspectorPanel.h"
#include "ui/StudioSidePanels.h"
#include "ui/CapturePanel.h"
#include "ui/PhotoPanel.h"
#include "ui/MockupPanel.h"
#include "ui/ProjectsDialog.h"
#include "ui/ExportDialog.h"
#include "engine/EngineBridge.h"
#include "preview/MpvWidget.h"

#include <QAction>
#include <QCloseEvent>
#include <QDesktopServices>
#include <QDir>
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
#include <QListWidget>
#include <QMenuBar>
#include <QMessageBox>
#include <QMimeData>
#include <QPushButton>
#include <QResizeEvent>
#include <QShortcut>
#include <QSlider>
#include <QSplitter>
#include <QStackedWidget>
#include <QStatusBar>
#include <QStyle>
#include <QTimer>
#include <QToolButton>
#include <QUrl>
#include <QVBoxLayout>
#include <QWidget>

QWidget *MainWindow::wrapRegion(QWidget *inner, const char *edge) {
  auto *frame = new QFrame(this);
  frame->setObjectName(QStringLiteral("StudioRegion"));
  frame->setProperty("edge", QString::fromUtf8(edge));
  auto *lay = new QVBoxLayout(frame);
  lay->setContentsMargins(8, 8, 8, 8);
  lay->setSpacing(6);
  lay->addWidget(inner);
  return frame;
}

MainWindow::MainWindow(QWidget *parent) : QMainWindow(parent) {
  setWindowTitle(QStringLiteral("Video Studio"));
  resize(1600, 960);

  m_projectId = EngineBridge::currentProject();
  if (m_projectId.isEmpty()) {
    m_projectId = EngineBridge::createProject(m_projectName);
    if (m_projectId.isEmpty()) {
      QMessageBox::critical(this, QStringLiteral("Video Studio"),
                            QStringLiteral("No se pudo crear proyecto:\n%1")
                                .arg(EngineBridge::lastError()));
    }
  } else {
    m_projectName = QStringLiteral("Proyecto local");
  }

  auto *central = new QWidget(this);
  auto *root = new QHBoxLayout(central);
  root->setContentsMargins(0, 0, 0, 0);
  root->setSpacing(0);

  auto *rail = new QFrame(central);
  rail->setObjectName(QStringLiteral("StudioRail"));
  rail->setFixedWidth(84);
  auto *railLay = new QVBoxLayout(rail);
  railLay->setSpacing(6);
  auto *logo = new QLabel(QStringLiteral("VS"), rail);
  logo->setAlignment(Qt::AlignCenter);
  logo->setStyleSheet(QStringLiteral("font-weight:700;font-size:20px;color:#a855f7;"));
  railLay->addWidget(logo);

  struct Mod {
    QString label;
    QString tip;
  };
  const QVector<Mod> modules = {
      {QStringLiteral("Auto"), QStringLiteral("Automatizar")},
      {QStringLiteral("Editar"), QStringLiteral("Inspector")},
      {QStringLiteral("Medios"), QStringLiteral("Subtítulos / Elementos")},
      {QStringLiteral("Captura"), QStringLiteral("Grabación pantalla")},
      {QStringLiteral("Foto"), QStringLiteral("Satélite — sin expansión en este ciclo")},
      {QStringLiteral("Mock"), QStringLiteral("Satélite — sin expansión en este ciclo")},
  };
  for (int i = 0; i < modules.size(); ++i) {
    auto *b = new QPushButton(modules[i].label, rail);
    b->setObjectName(QStringLiteral("RailButton"));
    b->setToolTip(modules[i].tip);
    b->setFixedHeight(48);
    b->setProperty("active", i == 0);
    if (i >= 4) {
      b->setEnabled(false);
      b->setToolTip(QStringLiteral("Satélite — sin expansión en este ciclo (foco Automate)"));
    }
    connect(b, &QPushButton::clicked, this, [this, i] { showModule(i); });
    railLay->addWidget(b);
    m_railButtons.push_back(b);
  }
  railLay->addStretch();
  auto *exportRail = new QPushButton(QStringLiteral("Exportar"), rail);
  exportRail->setObjectName(QStringLiteral("AccentButton"));
  connect(exportRail, &QPushButton::clicked, this, &MainWindow::onExport);
  railLay->addWidget(exportRail);
  root->addWidget(rail);

  auto *mainCol = new QWidget(central);
  auto *mainLay = new QVBoxLayout(mainCol);
  mainLay->setContentsMargins(0, 0, 0, 0);
  mainLay->setSpacing(0);
  m_centerSplit = new QSplitter(Qt::Horizontal, mainCol);
  m_centerSplit->setHandleWidth(1);
  m_centerSplit->setChildrenCollapsible(false);
  auto *split = m_centerSplit;

  auto *mediaInner = new QWidget;
  auto *mediaLay = new QVBoxLayout(mediaInner);
  mediaLay->setContentsMargins(4, 4, 4, 4);
  auto *importBtn = new QPushButton(QStringLiteral("Importar…"), mediaInner);
  importBtn->setObjectName(QStringLiteral("AccentButton"));
  m_assets = new QListWidget(mediaInner);
  m_mediaEmpty = new QLabel(
      QStringLiteral("Suelta un vídeo aquí\no pulsa Importar para empezar"), mediaInner);
  m_mediaEmpty->setObjectName(QStringLiteral("EmptyHint"));
  m_mediaEmpty->setWordWrap(true);
  mediaInner->setAcceptDrops(true);
  mediaInner->installEventFilter(this);
  m_assets->setAcceptDrops(true);
  m_assets->installEventFilter(this);
  mediaLay->addWidget(importBtn);
  mediaLay->addWidget(m_mediaEmpty);
  mediaLay->addWidget(m_assets, 1);
  m_mediaPanel = wrapRegion(mediaInner, "right");
  split->addWidget(m_mediaPanel);

  auto *previewInner = new QWidget;
  auto *prevLay = new QVBoxLayout(previewInner);
  prevLay->setContentsMargins(4, 4, 4, 4);
  m_previewHost = new QWidget(previewInner);
  m_previewHost->setMinimumHeight(280);
  auto *hostLay = new QVBoxLayout(m_previewHost);
  hostLay->setContentsMargins(0, 0, 0, 0);
  m_preview = new MpvWidget(m_previewHost);
  hostLay->addWidget(m_preview, 1);
  m_previewEmpty = new QLabel(QStringLiteral("Sin media en el playhead\nImporta un vídeo o procesa un preset"),
                              m_previewHost);
  m_previewEmpty->setObjectName(QStringLiteral("EmptyHint"));
  m_previewEmpty->setWordWrap(true);
  m_previewEmpty->setAlignment(Qt::AlignCenter);
  m_previewEmpty->raise();
  m_canvas = new CanvasOverlay(m_previewHost);
  m_canvas->setAttribute(Qt::WA_TransparentForMouseEvents, false);
  m_canvas->raise();
  if (m_previewEmpty)
    m_previewEmpty->raise();

  m_scrub = new QSlider(Qt::Horizontal, previewInner);
  m_scrub->setRange(0, 1000);
  auto *transport = new QHBoxLayout();
  auto *playBtn = new QPushButton(QStringLiteral("Reproducir / Pausa"), previewInner);
  m_timeLabel = new QLabel(QStringLiteral("0:00 / 0:00"), previewInner);
  transport->addWidget(playBtn);
  transport->addWidget(m_timeLabel);
  transport->addStretch();
  prevLay->addWidget(m_previewHost, 1);
  prevLay->addWidget(m_scrub);
  prevLay->addLayout(transport);
  split->addWidget(wrapRegion(previewInner, "right"));
  split->setStretchFactor(1, 1);

  m_rightStack = new QStackedWidget;
  m_automate = new AutomatePanel(m_rightStack);
  m_inspector = new InspectorPanel(m_rightStack);
  m_side = new StudioSidePanels(m_rightStack);
  m_capture = new CapturePanel(m_rightStack);
  m_photo = new PhotoPanel(m_rightStack);
  m_mockups = new MockupPanel(m_rightStack);
  m_rightStack->addWidget(m_automate);
  m_rightStack->addWidget(m_inspector);
  m_rightStack->addWidget(m_side);
  m_rightStack->addWidget(m_capture);
  m_rightStack->addWidget(m_photo);
  m_rightStack->addWidget(m_mockups);
  m_rightPanel = wrapRegion(m_rightStack, "none");
  split->addWidget(m_rightPanel);
  m_rightStack->setCurrentIndex(0);
  setRailActive(0);

  mainLay->addWidget(split, 1);

  auto *tlWrap = new QWidget(mainCol);
  auto *tlLay = new QVBoxLayout(tlWrap);
  tlLay->setContentsMargins(0, 0, 0, 0);
  tlLay->setSpacing(6);
  auto *tlTools = new QHBoxLayout();
  auto *sel = new QPushButton(QStringLiteral("Seleccionar"), tlWrap);
  auto *cut = new QPushButton(QStringLiteral("Cuchilla"), tlWrap);
  auto *multi = new QPushButton(QStringLiteral("Multi"), tlWrap);
  auto *snap = new QPushButton(QStringLiteral("Snap"), tlWrap);
  snap->setCheckable(true);
  snap->setChecked(true);
  auto *zoomIn = new QPushButton(QStringLiteral("+"), tlWrap);
  auto *zoomOut = new QPushButton(QStringLiteral("−"), tlWrap);
  tlTools->addWidget(sel);
  tlTools->addWidget(cut);
  tlTools->addWidget(multi);
  tlTools->addWidget(snap);
  tlTools->addStretch();
  tlTools->addWidget(zoomOut);
  tlTools->addWidget(zoomIn);
  m_timeline = new TimelineWidget(tlWrap);
  m_timeline->setEmptyHint(
      QStringLiteral("Importa un clip o aprueba un pack Automate\npara ver la timeline"));
  tlLay->addLayout(tlTools);
  tlLay->addWidget(m_timeline, 1);
  m_timelinePanel = wrapRegion(tlWrap, "top");
  mainLay->addWidget(m_timelinePanel);

  root->addWidget(mainCol, 1);
  setCentralWidget(central);

  buildMenus();
  setupHotkeys();

  connect(importBtn, &QPushButton::clicked, this, &MainWindow::onImport);
  connect(m_automate, &AutomatePanel::importRequested, this, &MainWindow::onImport);
  connect(m_automate, &AutomatePanel::jobActivity, this, &MainWindow::onJobActivity);
  connect(m_automate, &AutomatePanel::previewResult, this, [this](const QString &p) {
    if (m_preview)
      m_preview->loadFile(p);
  });
  connect(m_automate, &AutomatePanel::addResultToTimeline, this, &MainWindow::onAddResultPath);
  connect(m_automate, &AutomatePanel::packReady, this, &MainWindow::onPackReady);
  connect(m_automate, &AutomatePanel::hydrateCaptions, this, &MainWindow::onHydrateCaptions);
  connect(m_timeline, &TimelineWidget::clipsChanged, this, [this] {
    m_dirty = true;
    m_savedOnce = false;
    updateStatus();
  });
  connect(m_assets, &QListWidget::itemSelectionChanged, this, &MainWindow::onAssetActivated);
  connect(m_scrub, &QSlider::sliderPressed, this, [this] { m_scrubbing = true; });
  connect(m_scrub, &QSlider::sliderReleased, this, [this] {
    m_scrubbing = false;
    onScrub(m_scrub->value());
  });
  connect(m_scrub, &QSlider::valueChanged, this, &MainWindow::onScrub);
  connect(playBtn, &QPushButton::clicked, this, &MainWindow::onPlayPause);
  connect(m_preview, &MpvWidget::positionChanged, this, &MainWindow::onPosition);
  connect(m_preview, &MpvWidget::durationChanged, this, &MainWindow::onDuration);
  connect(m_timeline, &TimelineWidget::playheadChanged, this, &MainWindow::onTimelinePlayhead);
  connect(sel, &QPushButton::clicked, this, [this] { m_timeline->setTool(TimelineWidget::Select); });
  connect(cut, &QPushButton::clicked, this, [this] { m_timeline->setTool(TimelineWidget::Razor); });
  connect(multi, &QPushButton::clicked, this, [this] { m_timeline->setTool(TimelineWidget::Multi); });
  connect(snap, &QPushButton::toggled, this, [this](bool on) { m_timeline->setSnap(on); });
  connect(zoomIn, &QPushButton::clicked, this, [this] {
    m_timeline->setPixelsPerSecond(m_timeline->pixelsPerSecond() * 1.2);
  });
  connect(zoomOut, &QPushButton::clicked, this, [this] {
    m_timeline->setPixelsPerSecond(m_timeline->pixelsPerSecond() / 1.2);
  });
  connect(m_canvas, &CanvasOverlay::selectionChanged, this, &MainWindow::onCanvasSelection);
  connect(m_inspector, &InspectorPanel::transformChanged, this, &MainWindow::onTransform);
  connect(m_inspector, &InspectorPanel::textChanged, this, &MainWindow::onTextChanged);
  connect(m_side, &StudioSidePanels::elementAddRequested, this, [this](const QString &kind) {
    auto els = m_canvas->elements();
    CanvasElement el;
    el.id = QStringLiteral("el_%1").arg(els.size());
    el.kind = kind == QLatin1String("texto") ? QStringLiteral("text") : kind;
    el.text = kind;
    els.push_back(el);
    m_canvas->setElements(els);
    m_dirty = true;
    m_savedOnce = false;
  });
  connect(m_side, &StudioSidePanels::captionsChanged, this, &MainWindow::onAutoCaptions);
  connect(m_side, &StudioSidePanels::mixChanged, this, &MainWindow::onMixChanged);
  connect(m_capture, &CapturePanel::recordingFinished, this, [this](const QString &path) {
    EngineBridge::importFile(path, false);
    refreshAssets();
    m_dirty = true;
    m_savedOnce = false;
  });

  m_proxyTimer = new QTimer(this);
  connect(m_proxyTimer, &QTimer::timeout, this, &MainWindow::pollProxies);
  m_proxyTimer->start(1200);

  QTimer::singleShot(0, this, [this] {
    if (m_canvas && m_previewHost)
      m_canvas->setGeometry(m_preview->geometry());
    if (m_previewEmpty && m_preview)
      m_previewEmpty->setGeometry(m_preview->geometry());
    restoreTimeline(EngineBridge::loadProject());
    refreshAssets();
    onHydrateCaptions();
  });

  updateStatus();
}

void MainWindow::setRailActive(int index) {
  for (int i = 0; i < m_railButtons.size(); ++i) {
    m_railButtons[i]->setProperty("active", i == index);
    m_railButtons[i]->style()->unpolish(m_railButtons[i]);
    m_railButtons[i]->style()->polish(m_railButtons[i]);
  }
}

void MainWindow::buildMenus() {
  auto *file = menuBar()->addMenu(QStringLiteral("Proyecto"));
  file->addAction(QStringLiteral("Nuevo / Plantillas…"), this, &MainWindow::onProjects);
  file->addAction(QStringLiteral("Importar…"), this, &MainWindow::onImport);
  file->addAction(QStringLiteral("Guardar"), this, &MainWindow::onSave);
  file->addAction(QStringLiteral("Exportar…"), this, &MainWindow::onExport);
  file->addSeparator();
  file->addAction(QStringLiteral("Salir"), this, &QWidget::close);

  auto *edit = menuBar()->addMenu(QStringLiteral("Editar"));
  edit->addAction(QStringLiteral("Deshacer"), this, &MainWindow::onUndo);
  edit->addAction(QStringLiteral("Rehacer"), this, &MainWindow::onRedo);

  auto *view = menuBar()->addMenu(QStringLiteral("Ver"));
  view->addAction(QStringLiteral("Automatizar"), this, [this] { showModule(0); });
  view->addAction(QStringLiteral("Inspector"), this, [this] { showModule(1); });

  auto *panelsMenu = view->addMenu(QStringLiteral("Paneles"));
  m_actCatalog = panelsMenu->addAction(QStringLiteral("Catálogo"));
  m_actCatalog->setCheckable(true);
  m_actCatalog->setChecked(true);
  connect(m_actCatalog, &QAction::triggered, this, [this] {
    togglePanel(m_mediaPanel, m_actCatalog);
  });

  m_actInspectorPanel = panelsMenu->addAction(QStringLiteral("Inspector"));
  m_actInspectorPanel->setCheckable(true);
  m_actInspectorPanel->setChecked(true);
  connect(m_actInspectorPanel, &QAction::triggered, this, [this] {
    togglePanel(m_rightPanel, m_actInspectorPanel);
  });

  m_actTimeline = panelsMenu->addAction(QStringLiteral("Timeline"));
  m_actTimeline->setCheckable(true);
  m_actTimeline->setChecked(true);
  connect(m_actTimeline, &QAction::triggered, this, [this] {
    togglePanel(m_timelinePanel, m_actTimeline);
  });

  view->addSeparator();
  auto *fullScreen = view->addAction(QStringLiteral("Pantalla completa"));
  fullScreen->setShortcut(QKeySequence(Qt::Key_F11));
  connect(fullScreen, &QAction::triggered, this, &MainWindow::toggleFullscreen);

  auto *help = menuBar()->addMenu(QStringLiteral("Ayuda"));
  help->addAction(QStringLiteral("Doctor (entorno)"), this, &MainWindow::onDoctor);
  help->addAction(QStringLiteral("Atajos (?)"), this, [this] {
    QMessageBox::information(
        this, QStringLiteral("Atajos"),
        QStringLiteral("Espacio reproducir · J/K/L · M marcador · V/B/A herramientas\n"
                       "Ctrl+S guardar · Ctrl+E exportar · F11 pantalla completa · Esc seleccionar"));
  });
}

void MainWindow::setupHotkeys() {
  auto sc = [this](const QKeySequence &k, auto fn) {
    auto *s = new QShortcut(k, this);
    connect(s, &QShortcut::activated, this, fn);
  };
  sc(Qt::Key_Space, [this] { onPlayPause(); });
  sc(Qt::Key_K, [this] { if (m_preview) m_preview->setPaused(true); });
  sc(Qt::Key_L, [this] { if (m_preview) m_preview->setPaused(false); });
  sc(Qt::Key_J, [this] {
    if (m_preview)
      m_preview->seek(qMax(0.0, m_preview->position() - 1.0));
  });
  sc(QKeySequence::Undo, [this] { onUndo(); });
  sc(QKeySequence::Redo, [this] { onRedo(); });
  sc(QKeySequence::Save, [this] { onSave(); });
  sc(QKeySequence(Qt::CTRL | Qt::Key_E), [this] { onExport(); });
  sc(Qt::Key_Escape, [this] { m_timeline->setTool(TimelineWidget::Select); });
  sc(Qt::Key_V, [this] { m_timeline->setTool(TimelineWidget::Select); });
  sc(Qt::Key_B, [this] { m_timeline->setTool(TimelineWidget::Razor); });
  sc(Qt::Key_A, [this] { m_timeline->setTool(TimelineWidget::Multi); });
  sc(Qt::Key_M, [this] {
    m_timeline->addMarker(m_timeline->playhead(), QStringLiteral("M"));
  });
  sc(Qt::Key_F11, [this] { toggleFullscreen(); });
}

void MainWindow::toggleFullscreen() {
  if (isFullScreen())
    showNormal();
  else
    showFullScreen();
}

void MainWindow::togglePanel(QWidget *panel, QAction *action) {
  if (!panel || !action)
    return;
  panel->setVisible(action->isChecked());
}

void MainWindow::showModule(int index) {
  if (m_rightStack)
    m_rightStack->setCurrentIndex(qBound(index, 0, m_rightStack->count() - 1));
  setRailActive(index);
}

void MainWindow::onProjects() {
  ProjectsDialog dlg(this);
  if (dlg.exec() == QDialog::Accepted) {
    m_projectName = dlg.selectedTemplate();
    const QString id = EngineBridge::createProject(m_projectName);
    if (!id.isEmpty())
      m_projectId = id;
    m_dirty = false;
    m_savedOnce = true;
    updateStatus();
  }
}

void MainWindow::onSave() {
  if (!EngineBridge::saveProject(timelineJson())) {
    QMessageBox::warning(this, QStringLiteral("Guardar"), EngineBridge::lastError());
    return;
  }
  m_dirty = false;
  m_savedOnce = true;
  statusBar()->showMessage(QStringLiteral("Proyecto guardado (SQLite local)"), 2500);
  updateStatus();
}

void MainWindow::onExport() {
  ExportDialog dlg(EngineBridge::hwEncoder(), this);
  connect(&dlg, &ExportDialog::exportRequested, this, [this](int h) {
    const QString path =
        EngineBridge::exportTimeline(timelineJson(), h, m_side ? m_side->captionsText() : QString());
    if (path.isEmpty()) {
      QMessageBox::warning(this, QStringLiteral("Exportar"),
                           EngineBridge::lastError().isEmpty()
                               ? QStringLiteral("Timeline vacía o sin rutas de media.")
                               : EngineBridge::lastError());
      return;
    }
    statusBar()->showMessage(QStringLiteral("Export Studio listo: %1").arg(path), 6000);
    if (m_preview) {
      m_preview->loadFile(path);
      if (m_previewEmpty)
        m_previewEmpty->hide();
    }
    QDesktopServices::openUrl(QUrl::fromLocalFile(QFileInfo(path).absolutePath()));
  });
  dlg.exec();
}

void MainWindow::onJobActivity(const QString &text) {
  m_jobStatusText = text;
  updateStatus();
}

void MainWindow::onAddResultPath(const QString &path) {
  if (path.isEmpty() || !m_preview)
    return;
  m_preview->loadFile(path);
  TimelineClip c;
  c.id = QFileInfo(path).baseName();
  c.label = QFileInfo(path).fileName();
  c.path = path;
  c.track = 0;
  c.start = 0;
  c.duration = m_preview->duration() > 0 ? m_preview->duration() : 10;
  auto clips = m_timeline->clips();
  clips.push_back(c);
  m_timeline->setClips(clips);
  if (m_previewEmpty)
    m_previewEmpty->hide();
  m_dirty = true;
  m_savedOnce = false;
}

void MainWindow::onAutoCaptions(const QString &payload) {
  if (payload != QLatin1String("__auto_asr__"))
    return;
  onHydrateCaptions();
}

void MainWindow::onHydrateCaptions() {
  if (!m_side)
    return;
  const QString srt = EngineBridge::latestCaptions();
  if (srt.trimmed().isEmpty()) {
    m_side->setCaptionsText(
        QStringLiteral("1\n00:00:00,000 --> 00:00:02,000\n(Sin SRT aún — ejecuta Solo subtítulos o Talking Head)\n"));
    return;
  }
  m_side->setCaptionsText(srt);
}

void MainWindow::onPackReady(const QString &path) {
  if (path.isEmpty() || !m_preview)
    return;
  m_preview->loadFile(path);
  if (m_previewEmpty)
    m_previewEmpty->hide();
}

void MainWindow::onUndo() {
  if (m_timeline)
    m_timeline->undo();
}

void MainWindow::onRedo() {
  if (m_timeline)
    m_timeline->redo();
}

void MainWindow::onDoctor() {
  const QJsonObject o = QJsonDocument::fromJson(EngineBridge::doctorJson().toUtf8()).object();
  const auto yn = [](bool v) { return v ? QStringLiteral("ok") : QStringLiteral("falta"); };
  QMessageBox::information(
      this, QStringLiteral("Doctor"),
      QStringLiteral("FFmpeg: %1\nFFprobe: %2\nWhisper: %3\nOpenCV/face: %4\nMúsica: %5\n"
                     "Encoder: %6\nDatos: %7\nLogs: %8")
          .arg(yn(o.value(QStringLiteral("ffmpeg")).toBool()),
               yn(o.value(QStringLiteral("ffprobe")).toBool()),
               yn(o.value(QStringLiteral("whisper")).toBool()),
               yn(o.value(QStringLiteral("face")).toBool()),
               yn(o.value(QStringLiteral("music")).toBool()),
               o.value(QStringLiteral("encoder")).toString(),
               o.value(QStringLiteral("data_root")).toString(),
               o.value(QStringLiteral("state_dir")).toString()));
}

void MainWindow::onMixChanged(double voice, double /*music*/) {
  if (m_preview)
    m_preview->setVolume(voice);
}

void MainWindow::onCanvasSelection(const QString &id) {
  m_inspector->setTarget(id, QStringLiteral("text"));
  showModule(1);
}

void MainWindow::onTransform(const QString &id, double x, double y, double w, double h,
                             double /*rot*/) {
  auto els = m_canvas->elements();
  for (CanvasElement &el : els) {
    if (el.id == id) {
      el.rect = QRectF(x, y, w, h);
      break;
    }
  }
  m_canvas->setElements(els);
  m_dirty = true;
  m_savedOnce = false;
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
}

void MainWindow::keyPressEvent(QKeyEvent *event) {
  if (event->key() == Qt::Key_Delete && m_timeline) {
    m_dirty = true;
    m_savedOnce = false;
  }
  QMainWindow::keyPressEvent(event);
}

void MainWindow::resizeEvent(QResizeEvent *event) {
  QMainWindow::resizeEvent(event);
  if (m_canvas && m_preview)
    m_canvas->setGeometry(m_preview->geometry());
  if (m_previewEmpty && m_preview)
    m_previewEmpty->setGeometry(m_preview->geometry());
}

bool MainWindow::eventFilter(QObject *watched, QEvent *event) {
  if (event->type() == QEvent::DragEnter) {
    auto *e = static_cast<QDragEnterEvent *>(event);
    if (e->mimeData()->hasUrls()) {
      e->acceptProposedAction();
      return true;
    }
  }
  if (event->type() == QEvent::Drop) {
    auto *e = static_cast<QDropEvent *>(event);
    QStringList files;
    for (const QUrl &u : e->mimeData()->urls()) {
      if (u.isLocalFile())
        files << u.toLocalFile();
    }
    if (!files.isEmpty()) {
      importPaths(files);
      e->acceptProposedAction();
      return true;
    }
  }
  return QMainWindow::eventFilter(watched, event);
}

void MainWindow::closeEvent(QCloseEvent *event) {
  if (m_dirty && !m_savedOnce) {
    const auto r = QMessageBox::question(
        this, QStringLiteral("Salir"),
        QStringLiteral("Hay cambios sin guardar. ¿Salir igual?"));
    if (r != QMessageBox::Yes) {
      event->ignore();
      return;
    }
  }
  QMainWindow::closeEvent(event);
}

void MainWindow::onImport() {
  const QStringList files = QFileDialog::getOpenFileNames(
      this, QStringLiteral("Importar medios"), QString(),
      QStringLiteral("Vídeo (*.mp4 *.mkv *.mov *.webm *.avi *.m4a);;Todos (*)"));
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
    QMessageBox::warning(
        this, QStringLiteral("Espacio"),
        QStringLiteral("Puede no haber espacio suficiente para proxies "
                       "(estimado %1 MB, libre %2 MB).")
            .arg(need / (1024 * 1024))
            .arg(free / (1024 * 1024)));
  }

  for (const QString &f : files) {
    if (EngineBridge::importFile(f, false).isEmpty())
      QMessageBox::warning(this, QStringLiteral("Importar"), EngineBridge::lastError());
  }
  refreshAssets();
  updateStatus();
  m_dirty = true;
  m_savedOnce = false;
  showModule(0);
}

void MainWindow::refreshAssets() {
  const QString json = EngineBridge::listAssetsJson();
  const QJsonArray arr = QJsonDocument::fromJson(json.toUtf8()).array();
  const QString cur =
      m_assets->currentItem() ? m_assets->currentItem()->data(Qt::UserRole).toString()
                              : QString();
  m_assets->clear();
  for (const QJsonValue &v : arr) {
    const QJsonObject o = v.toObject();
    const QString id = o.value(QStringLiteral("id")).toString();
    const QString name = o.value(QStringLiteral("original_name")).toString();
    const bool hasProxy = !o.value(QStringLiteral("proxy_path")).toString().isEmpty();
    auto *item = new QListWidgetItem(
        QStringLiteral("%1%2").arg(name, hasProxy ? QStringLiteral(" · proxy")
                                                  : QStringLiteral(" · master")),
        m_assets);
    item->setData(Qt::UserRole, id);
    if (id == cur)
      m_assets->setCurrentItem(item);
  }
  m_mediaEmpty->setVisible(m_assets->count() == 0);
  if (m_assets->count() > 0 && !m_assets->currentItem())
    m_assets->setCurrentRow(0);
}

void MainWindow::onAssetActivated() {
  auto *item = m_assets->currentItem();
  if (!item || !m_preview)
    return;
  const QString id = item->data(Qt::UserRole).toString();
  if (m_automate)
    m_automate->setSelectedAssetId(id);
  const QString path = EngineBridge::scrubPath(id);
  if (path.isEmpty())
    return;
  m_preview->loadFile(path);
  if (m_previewEmpty)
    m_previewEmpty->hide();
  if (m_canvas && m_preview)
    m_canvas->setGeometry(m_preview->geometry());
}

void MainWindow::onTimelinePlayhead(double s) {
  if (m_preview)
    m_preview->seek(s);
}

void MainWindow::onScrub(int value) {
  if (!m_scrubbing && sender() == m_scrub && !m_scrub->isSliderDown())
    return;
  if (!m_preview)
    return;
  const double dur = m_preview->duration();
  if (dur <= 0)
    return;
  m_preview->seek((value / 1000.0) * dur);
}

void MainWindow::onPlayPause() {
  if (m_preview)
    m_preview->togglePause();
}

void MainWindow::pollProxies() {
  refreshAssets();
  updateStatus();
  if (m_automate)
    m_automate->refreshJobs();
  auto *item = m_assets->currentItem();
  if (item && m_preview) {
    const QString id = item->data(Qt::UserRole).toString();
    const QString path = EngineBridge::scrubPath(id);
    if (path.contains(QStringLiteral("/proxies/"))) {
      static QString last;
      if (path != last) {
        last = path;
        m_preview->loadFile(path);
      }
    }
  }
  if (m_canvas && m_preview)
    m_canvas->setGeometry(m_preview->geometry());
  if (m_previewEmpty && m_preview)
    m_previewEmpty->setGeometry(m_preview->geometry());
}

void MainWindow::onPosition(double s) {
  if (m_scrubbing || !m_preview)
    return;
  const double dur = m_preview->duration();
  if (dur > 0)
    m_scrub->setValue(static_cast<int>((s / dur) * 1000.0));
  if (m_timeline)
    m_timeline->setPlayhead(s);
  m_timeLabel->setText(QStringLiteral("%1 / %2")
                           .arg(QString::number(s, 'f', 1))
                           .arg(QString::number(dur, 'f', 1)));
}

void MainWindow::onDuration(double s) {
  m_timeLabel->setText(QStringLiteral("%1 / %2")
                           .arg(QString::number(m_preview ? m_preview->position() : 0, 'f', 1))
                           .arg(QString::number(s, 'f', 1)));
  // Update timeline clip duration for current asset
  auto *item = m_assets->currentItem();
  if (!item || s <= 0)
    return;
  if (m_timeline && !m_timeline->clips().isEmpty())
    return;
  const QString id = item->data(Qt::UserRole).toString();
  QVector<TimelineClip> clips;
  TimelineClip c;
  c.id = id;
  c.label = item->text();
  c.path = EngineBridge::scrubPath(id);
  c.track = 0;
  c.start = 0;
  c.duration = s;
  clips.push_back(c);
  m_timeline->setClips(clips);
}

void MainWindow::updateStatus() {
  const QString save = m_dirty ? QStringLiteral("sin guardar") : QStringLiteral("guardado");
  const QString job = m_jobStatusText.isEmpty() ? QStringLiteral("idle") : m_jobStatusText;
  statusBar()->showMessage(
      QStringLiteral("%1 · engine %2 · encoder %3 · proxies %4 · %5 · %6")
          .arg(m_projectName, EngineBridge::version(), EngineBridge::hwEncoder())
          .arg(EngineBridge::proxyPendingCount())
          .arg(save, job));
}

QString MainWindow::timelineJson() const {
  QJsonArray clips;
  if (m_timeline) {
    for (const TimelineClip &c : m_timeline->clips()) {
      QJsonObject o;
      o.insert(QStringLiteral("id"), c.id);
      o.insert(QStringLiteral("label"), c.label);
      o.insert(QStringLiteral("path"), c.path);
      o.insert(QStringLiteral("track"), c.track);
      o.insert(QStringLiteral("start"), c.start);
      o.insert(QStringLiteral("duration"), c.duration);
      clips.append(o);
    }
  }
  QJsonArray els;
  if (m_canvas) {
    for (const CanvasElement &el : m_canvas->elements()) {
      QJsonObject o;
      o.insert(QStringLiteral("id"), el.id);
      o.insert(QStringLiteral("kind"), el.kind);
      o.insert(QStringLiteral("text"), el.text);
      o.insert(QStringLiteral("x"), el.rect.x());
      o.insert(QStringLiteral("y"), el.rect.y());
      o.insert(QStringLiteral("w"), el.rect.width());
      o.insert(QStringLiteral("h"), el.rect.height());
      els.append(o);
    }
  }
  QJsonObject root;
  root.insert(QStringLiteral("clips"), clips);
  root.insert(QStringLiteral("canvas"), els);
  root.insert(QStringLiteral("captions"), m_side ? m_side->captionsText() : QString());
  return QString::fromUtf8(QJsonDocument(root).toJson(QJsonDocument::Compact));
}

void MainWindow::restoreTimeline(const QString &json) {
  if (json.trimmed().isEmpty() || json.trimmed() == QLatin1String("{}"))
    return;
  const QJsonObject root = QJsonDocument::fromJson(json.toUtf8()).object();
  QVector<TimelineClip> clips;
  for (const QJsonValue &v : root.value(QStringLiteral("clips")).toArray()) {
    const QJsonObject o = v.toObject();
    TimelineClip c;
    c.id = o.value(QStringLiteral("id")).toString();
    c.label = o.value(QStringLiteral("label")).toString();
    c.path = o.value(QStringLiteral("path")).toString();
    c.track = o.value(QStringLiteral("track")).toInt();
    c.start = o.value(QStringLiteral("start")).toDouble();
    c.duration = o.value(QStringLiteral("duration")).toDouble();
    clips.push_back(c);
  }
  if (m_timeline && !clips.isEmpty())
    m_timeline->setClips(clips);
  QVector<CanvasElement> els;
  for (const QJsonValue &v : root.value(QStringLiteral("canvas")).toArray()) {
    const QJsonObject o = v.toObject();
    CanvasElement el;
    el.id = o.value(QStringLiteral("id")).toString();
    el.kind = o.value(QStringLiteral("kind")).toString();
    el.text = o.value(QStringLiteral("text")).toString();
    el.rect = QRectF(o.value(QStringLiteral("x")).toDouble(), o.value(QStringLiteral("y")).toDouble(),
                     o.value(QStringLiteral("w")).toDouble(), o.value(QStringLiteral("h")).toDouble());
    els.push_back(el);
  }
  if (m_canvas && !els.isEmpty())
    m_canvas->setElements(els);
  const QString caps = root.value(QStringLiteral("captions")).toString();
  if (m_side && !caps.isEmpty())
    m_side->setCaptionsText(caps);
}
