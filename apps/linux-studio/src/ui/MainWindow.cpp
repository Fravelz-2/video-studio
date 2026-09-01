#include "ui/MainWindow.h"
#include "ui/MainWindowHelpers.h"
#include "ui/AutomatePanel.h"
#include "ui/EngineJson.h"
#include "ui/TimelineWidget.h"
#include "ui/TimelineMediaCache.h"
#include "ui/TimelineRangeStrip.h"
#include "ui/CanvasOverlay.h"
#include "ui/InspectorPanel.h"
#include "ui/StudioSidePanels.h"
#include "ui/ProjectsDialog.h"
#include "ui/ExportDialog.h"
#include "ui/SettingsDialog.h"
#include "ui/PreviewHost.h"
#include "ui/TransportBar.h"
#include "ui/StudioStatusBar.h"
#include "ui/MediaLibraryPanel.h"
#include "ui/CapturePanel.h"
#include "ui/MotionPanel.h"
#include "ui/EffectCatalog.h"
#include "ui/KeyframeMath.h"
#include "ui/BackgroundPanel.h"
#include "ui/RailButton.h"
#include "ui/IconButton.h"
#include "ui/IconHelper.h"
#include "ui/Theme.h"
#include "ui/StudioSplitter.h"
#include "engine/EngineBridge.h"
#include "preview/MpvWidget.h"
#include "ui/ProjectSession.h"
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
#include <QHash>
#include <QHBoxLayout>
#include <QKeyEvent>
#include <QLabel>
#include <QUuid>
#include <QMessageBox>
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

MainWindow::MainWindow(QWidget *parent) : QMainWindow(parent) {
  setWindowTitle(QStringLiteral("Video Studio"));
  resize(1600, 960);

  m_projectId = EngineBridge::currentProject();
  m_projectPath = EngineBridge::currentProjectPath();
  if (m_projectId.isEmpty()) {
    m_projectId = EngineBridge::createProject(m_projectName);
    m_projectPath.clear();
    if (m_projectId.isEmpty()) {
      QMessageBox::critical(
          this, QStringLiteral("Video Studio"),
          QStringLiteral("No se pudo crear proyecto:\n%1").arg(EngineBridge::lastError()));
    }
  } else {
    const QString name = EngineBridge::currentProjectName();
    if (!name.isEmpty())
      m_projectName = name;
  }
  syncChrome();

  auto *central = new QWidget(this);
  auto *root = new QHBoxLayout(central);
  root->setContentsMargins(vs::theme::regionGap, vs::theme::regionGap, vs::theme::regionGap,
                           vs::theme::regionGap);
  root->setSpacing(vs::theme::regionGap);

  auto *rail = new QFrame(central);
  rail->setObjectName(QStringLiteral("StudioRail"));
  rail->setFixedWidth(vs::theme::railWidth);
  auto *railLay = new QVBoxLayout(rail);
  railLay->setSpacing(4);
  railLay->setContentsMargins(vs::theme::railPad, vs::theme::railPad, vs::theme::railPad,
                              vs::theme::railPad + 2);
  auto *logo = new QSvgWidget(QStringLiteral(":/icons/logo.svg"), rail);
  logo->setFixedSize(vs::theme::railLogoSz, vs::theme::railLogoSz);
  logo->setAccessibleName(QStringLiteral("Video Studio"));
  railLay->addWidget(logo, 0, Qt::AlignHCenter);

  auto *modulesScroll = new QScrollArea(rail);
  modulesScroll->setObjectName(QStringLiteral("RailModulesScroll"));
  modulesScroll->setWidgetResizable(true);
  modulesScroll->setHorizontalScrollBarPolicy(Qt::ScrollBarAlwaysOff);
  modulesScroll->setVerticalScrollBarPolicy(Qt::ScrollBarAlwaysOff);
  modulesScroll->setFrameShape(QFrame::NoFrame);
  auto *modulesWrap = new QWidget(modulesScroll);
  auto *modulesLay = new QVBoxLayout(modulesWrap);
  modulesLay->setSpacing(4);
  modulesLay->setContentsMargins(0, 0, 0, 0);

  struct Mod {
    QString icon;
    QString label;
    QString tip;
    bool satellite = false;
  };
  const QVector<Mod> modules = {
      {QStringLiteral(":/icons/film.svg"), QStringLiteral("Medios"),
       QStringLiteral("Archivos del proyecto")},
      {QStringLiteral(":/icons/image.svg"), QStringLiteral("Fondo"),
       QStringLiteral("Color, degradado, imagen o vídeo de fondo")},
      {QStringLiteral(":/icons/type.svg"), QStringLiteral("Textos"),
       QStringLiteral("Títulos y subtítulos")},
      {QStringLiteral(":/icons/blend.svg"), QStringLiteral("Efectos"),
       QStringLiteral("Transiciones y animaciones")},
      {QStringLiteral(":/icons/monitor-play.svg"), QStringLiteral("Grabar"),
       QStringLiteral("Grabar pantalla")},
      {QStringLiteral(":/icons/bot.svg"), QStringLiteral("Auto"),
       QStringLiteral("Automatizar (preajustes y cola)")},
  };
  for (int i = 0; i < modules.size(); ++i) {
    auto *b = new RailButton(modules[i].icon, modules[i].label, modulesWrap);
    b->setToolTip(modules[i].tip);
    b->setAccessibleName(modules[i].tip);
    b->setActive(i == 0);
    connect(b, &QToolButton::clicked, this, [this, i] { showModule(i); });
    modulesLay->addWidget(b);
    m_railButtons.push_back(b);
  }
  modulesLay->addStretch();
  modulesScroll->setWidget(modulesWrap);
  railLay->addWidget(modulesScroll, 1);

  auto *exportRail = new QToolButton(rail);
  exportRail->setObjectName(QStringLiteral("RailExportButton"));
  exportRail->setToolButtonStyle(Qt::ToolButtonTextUnderIcon);
  exportRail->setText(QStringLiteral("Exportar"));
  exportRail->setAutoRaise(false);
  exportRail->setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Fixed);
  exportRail->setFixedHeight(vs::theme::railItemH);
  exportRail->setIcon(
      IconHelper::tinted(QStringLiteral(":/icons/upload.svg"), Qt::white, vs::theme::railIconSz));
  exportRail->setIconSize(QSize(vs::theme::railIconSz, vs::theme::railIconSz));
  exportRail->setAccessibleName(QStringLiteral("Exportar"));
  exportRail->setToolTip(QStringLiteral("Exportar (Ctrl+E)"));
  exportRail->setCursor(Qt::PointingHandCursor);
  connect(exportRail, &QToolButton::clicked, this, &MainWindow::onExport);
  railLay->addWidget(exportRail);
  root->addWidget(rail);

  auto *mainCol = new QWidget(central);
  m_verticalSplit = new StudioStackSplit(mainCol);
  m_verticalSplit->setTopMin(160);
  m_verticalSplit->setBottomMin(vs::theme::timelineMin);

  m_centerSplit = new StudioSplitter(Qt::Horizontal, m_verticalSplit);
  auto *split = m_centerSplit;

  auto *mediaInner = new MediaLibraryPanel;
  m_mediaLibrary = mediaInner;
  connect(m_mediaLibrary, &MediaLibraryPanel::importRequested, this, &MainWindow::onImport);
  connect(m_mediaLibrary, &MediaLibraryPanel::importPaths, this, &MainWindow::importPaths);
  connect(m_mediaLibrary, &MediaLibraryPanel::assetSelected, this, &MainWindow::onAssetActivated);
  connect(m_mediaLibrary, &MediaLibraryPanel::assetDoubleClicked, this,
          &MainWindow::onAssetDoubleClicked);
  connect(m_mediaLibrary, &MediaLibraryPanel::libraryChanged, this, &MainWindow::markDirty);
  connect(m_mediaLibrary, &MediaLibraryPanel::assetsDeleted, this,
          &MainWindow::removeTimelineClipsForAssets);
  connect(m_mediaLibrary, &MediaLibraryPanel::assetRelinked, this,
          [this](const QString &, const QString &oldPath, const QString &newPath) {
            rematchTimelineMedia(oldPath, newPath);
            markDirty();
          });

  m_previewColumn = new QWidget;
  auto *prevLay = new QVBoxLayout(m_previewColumn);
  prevLay->setContentsMargins(0, 0, 0, 0);
  prevLay->setSpacing(0);
  m_previewHost = new PreviewHost(m_previewColumn);
  m_preview = m_previewHost->player();
  m_canvas = m_previewHost->overlay();
  m_previewHost->setEmptyText(QStringLiteral("Sin clip"),
                              QStringLiteral("Suelta un vídeo aquí o impórtalo."));
  m_previewHost->setEmptyVisible(true);
  if (!m_preview->error().isEmpty()) {
    m_previewHost->setEmptyText(m_preview->error(), QStringLiteral("Comprueba DISPLAY o Wayland."));
  }
  m_transport = new TransportBar(m_previewColumn);
  m_previewSequenceMode = true;
  syncPreviewModeChrome();
  m_scrub = m_transport->scrub();
  m_timeLabel = m_transport->timeLabel();
  m_playBtn = m_transport->playButton();
  prevLay->addWidget(m_previewHost, 1);
  prevLay->addWidget(m_transport);
  setProjectAspect(QStringLiteral("16:9"), false);

  m_leftStack = new QStackedWidget;
  m_automate = new AutomatePanel(m_leftStack);
  m_side = new StudioSidePanels(m_leftStack);
  m_motion = new MotionPanel(m_leftStack);
  m_backgroundPanel = new BackgroundPanel(m_leftStack);
  m_capture = new CapturePanel(m_leftStack);
  m_leftStack->addWidget(mediaInner);
  m_leftStack->addWidget(m_backgroundPanel);
  m_leftStack->addWidget(m_side);
  m_leftStack->addWidget(m_motion);
  m_leftStack->addWidget(m_capture);
  m_leftStack->addWidget(m_automate);
  m_mediaPanel = wrapRegion(m_leftStack);
  m_mediaPanel->setMinimumWidth(vs::theme::catalogMin);
  mainwindow_detail::ignoreStackedSizeHints(m_leftStack);
  split->addWidget(m_mediaPanel);
  auto *centerWrap = wrapRegion(m_previewColumn);
  centerWrap->setMinimumWidth(200);
  split->addWidget(centerWrap);
  split->setStretchFactor(1, 1);

  m_inspector = new InspectorPanel;
  m_rightPanel = wrapRegion(m_inspector);
  m_rightPanel->setMinimumWidth(vs::theme::inspectorMin);
  split->addWidget(m_rightPanel);

  showModule(mainwindow_detail::RailMedios);

  auto *tlWrap = new QWidget;
  auto *tlLay = new QVBoxLayout(tlWrap);
  tlLay->setContentsMargins(8, 6, 8, 6);
  tlLay->setSpacing(6);
  auto *tlTools = new QHBoxLayout();
  tlTools->setSpacing(4);
  auto makeTool = [tlWrap](const QString &icon, const QString &tip) {
    auto *b = new IconButton(icon, tlWrap);
    b->setObjectName(QStringLiteral("ToolToggle"));
    b->setCheckable(true);
    b->setFixedSize(32, 32);
    b->setToolTip(tip);
    // Botones solo-icono: sin esto un lector de pantalla solo dice "botón".
    b->setAccessibleName(tip);
    b->setAutoRaise(true);
    return b;
  };
  m_toolSelect =
      makeTool(QStringLiteral(":/icons/mouse-pointer.svg"), QStringLiteral("Seleccionar (V)"));
  m_toolRazor = makeTool(QStringLiteral(":/icons/scissors.svg"),
                         QStringLiteral("Cuchilla: cortar al clic (C)"));
  m_toolSplit = makeTool(QStringLiteral(":/icons/split-playhead.svg"),
                         QStringLiteral("Partir en el cabezal (B)"));
  m_toolSplit->setCheckable(false);
  m_toolSelect->setProperty("active", true);
  m_toolSelect->setChecked(true);
  m_toolSnap = makeTool(QStringLiteral(":/icons/magnet.svg"),
                        QStringLiteral("Ajustar a rejilla, cabezal y bordes"));
  m_toolSnap->setChecked(true);
  m_toolSnap->setProperty("active", true);
  m_toolMarker =
      makeTool(QStringLiteral(":/icons/bookmark.svg"), QStringLiteral("Añadir marcador (M)"));
  m_toolMarker->setCheckable(false);
  auto *zoomIn = new IconButton(QStringLiteral(":/icons/plus.svg"), tlWrap);
  auto *zoomOut = new IconButton(QStringLiteral(":/icons/minus.svg"), tlWrap);
  zoomIn->setObjectName(QStringLiteral("ToolToggle"));
  zoomOut->setObjectName(QStringLiteral("ToolToggle"));
  zoomIn->setFixedSize(32, 32);
  zoomOut->setFixedSize(32, 32);
  zoomIn->setToolTip(QStringLiteral("Acercar (Ctrl+rueda)"));
  zoomOut->setToolTip(QStringLiteral("Alejar (Ctrl+rueda)"));
  zoomIn->setAccessibleName(zoomIn->toolTip());
  zoomOut->setAccessibleName(zoomOut->toolTip());
  auto *zoomSlider = new QSlider(Qt::Horizontal, tlWrap);
  zoomSlider->setObjectName(QStringLiteral("TimelineZoom"));
  zoomSlider->setRange(5, 400);
  zoomSlider->setValue(40);
  zoomSlider->setFixedWidth(110);
  zoomSlider->setToolTip(QStringLiteral("Zoom de la línea de tiempo"));
  zoomSlider->setAccessibleName(QStringLiteral("Zoom de la línea de tiempo"));
  m_markerGo = new QToolButton(tlWrap);
  m_markerGo->setObjectName(QStringLiteral("ToolToggle"));
  m_markerGo->setText(QStringLiteral("Ir a…"));
  m_markerGo->setToolTip(QStringLiteral("Saltar a un marcador"));
  m_markerGo->setPopupMode(QToolButton::InstantPopup);
  m_markerGo->setMenu(new QMenu(m_markerGo));
  m_markerGo->setCursor(Qt::PointingHandCursor);
  m_createRangeBtn = new QPushButton(QStringLiteral("Crear rango"), tlWrap);
  m_createRangeBtn->setCursor(Qt::PointingHandCursor);
  m_createRangeBtn->setToolTip(QStringLiteral(
      "Añade un rango de exportación desde el cabezal (ajusta los extremos después)"));
  m_createRangeBtn->setVisible(false);
  m_clearRangeBtn = new QPushButton(QStringLiteral("Limpiar rango"), tlWrap);
  m_clearRangeBtn->setEnabled(false);
  m_clearRangeBtn->setCursor(Qt::PointingHandCursor);
  m_clearRangeBtn->setToolTip(QStringLiteral("Quita la selección de exportación"));
  m_clearRangeBtn->setVisible(false);
  m_exportClipBtn = new QPushButton(QStringLiteral("Exportar clip"), tlWrap);
  m_exportClipBtn->setObjectName(QStringLiteral("AccentButton"));
  m_exportClipBtn->setEnabled(false);
  m_exportClipBtn->setCursor(Qt::PointingHandCursor);
  m_exportClipBtn->setToolTip(
      QStringLiteral("Exporta solo el tramo marcado (también I / O en el cabezal)"));
  m_exportClipBtn->setVisible(false);
  tlTools->addWidget(m_toolSelect);
  tlTools->addWidget(m_toolRazor);
  tlTools->addWidget(m_toolSplit);
  tlTools->addWidget(m_toolSnap);
  tlTools->addWidget(m_toolMarker);
  tlTools->addWidget(m_markerGo);
  tlTools->addStretch();
  tlTools->addWidget(m_createRangeBtn);
  tlTools->addWidget(m_clearRangeBtn);
  tlTools->addWidget(m_exportClipBtn);
  tlTools->addWidget(zoomOut);
  tlTools->addWidget(zoomSlider);
  tlTools->addWidget(zoomIn);
  // Strip a ancho completo y alineado con el timeline (mismas coords X / pps).
  auto *rangeBar = new QWidget(tlWrap);
  rangeBar->setObjectName(QStringLiteral("TimelineRangeBar"));
  auto *rangeRow = new QHBoxLayout(rangeBar);
  rangeRow->setContentsMargins(0, 0, 0, 0);
  rangeRow->setSpacing(0);
  m_timeline = new TimelineWidget(tlWrap);
  m_timeline->setFilmstripRepeat(SettingsDialog::filmstripRepeat());
  m_timeline->setMinSpanSeconds(SettingsDialog::minSpanSeconds());
  if (m_previewHost)
    m_previewHost->setCompositorCache(m_timeline->mediaCache());
  if (m_timeline->mediaCache()) {
    connect(m_timeline->mediaCache(), &TimelineMediaCache::mediaReady, this,
            [this] { updateSequenceCompositor(); });
  }
  m_timeline->setEmptyHint(QStringLiteral("Suelta un vídeo aquí o impórtalo."));
  m_rangeStrip = new TimelineRangeStrip(m_timeline, rangeBar);
  rangeRow->addWidget(m_rangeStrip, 1);
  m_rangeBar = rangeBar;
  m_rangeBar->setVisible(false);
  tlLay->addLayout(tlTools);
  tlLay->addWidget(m_rangeBar);
  tlLay->addWidget(m_timeline, 1);
  m_timelinePanel = wrapRegion(tlWrap);
  m_timelinePanel->setMinimumHeight(vs::theme::timelineMin);
  m_verticalSplit->setPanes(m_centerSplit, m_timelinePanel);
  m_verticalSplit->setBottomHeight(vs::theme::timelineDefault);

  auto *mainLay = new QVBoxLayout(mainCol);
  mainLay->setContentsMargins(0, 0, 0, 0);
  mainLay->addWidget(m_verticalSplit, 1);

  root->addWidget(mainCol, 1);
  setCentralWidget(central);

  m_studioStatus = new StudioStatusBar(this);
  statusBar()->addPermanentWidget(m_studioStatus, 1);
  statusBar()->setSizeGripEnabled(false);

  buildMenus();
  setupHotkeys();
  applyDefaultLayout();
  {
    QSettings settings;
    const int ver = settings.value(QStringLiteral("ui/layoutVersion")).toInt();
    if (ver < mainwindow_detail::kUiLayoutVersion) {
      settings.remove(QStringLiteral("ui/center"));
      settings.remove(QStringLiteral("ui/vertical"));
      settings.remove(QStringLiteral("ui/timelineH"));
      settings.setValue(QStringLiteral("ui/layoutVersion"), mainwindow_detail::kUiLayoutVersion);
    } else {
      if (m_centerSplit && settings.contains(QStringLiteral("ui/center")))
        m_centerSplit->restoreState(settings.value(QStringLiteral("ui/center")).toByteArray());
      if (m_verticalSplit && settings.contains(QStringLiteral("ui/timelineH")))
        m_verticalSplit->setBottomHeight(settings.value(QStringLiteral("ui/timelineH")).toInt());
    }
  }

  connect(m_automate, &AutomatePanel::importRequested, this, &MainWindow::onImport);
  connect(m_automate, &AutomatePanel::importPathsRequested, this, &MainWindow::importPaths);
  connect(m_automate, &AutomatePanel::jobActivity, this, &MainWindow::onJobActivity);
  connect(m_automate, &AutomatePanel::previewResult, this, [this](const QString &p) {
    lockPreview(true);
    loadPreview(p);
  });
  connect(m_automate, &AutomatePanel::addResultToTimeline, this, &MainWindow::onAddResultPath);
  connect(m_automate, &AutomatePanel::packReady, this, &MainWindow::onPackReady);
  connect(m_automate, &AutomatePanel::hydrateCaptions, this, &MainWindow::onHydrateCaptions);
  connect(m_automate, &AutomatePanel::openInEditor, this, &MainWindow::onOpenInEditor);
  connect(m_automate, &AutomatePanel::exportTimelineRequested, this, &MainWindow::onExport);
  connect(m_automate, &AutomatePanel::ttfpsUpdated, this, &MainWindow::onTtfpsUpdated);
  connect(m_capture, &CapturePanel::recordingFinished, this, [this](const QString &path) {
    const QString json = EngineBridge::importFile(path, false);
    if (json.isEmpty()) {
      // La grabación existe en disco pero no entró en la biblioteca: decirlo,
      // en vez de saltar a Auto con un asset que no está.
      QMessageBox::warning(this, QStringLiteral("Grabar"),
                           QStringLiteral("La grabación se guardó en %1 pero no se pudo "
                                          "importar.\n%2")
                               .arg(path, EngineBridge::lastError()));
      return;
    }
    refreshAssets();
    const QString lastId = vs::engine::parseImportedId(json);
    if (!lastId.isEmpty()) {
      if (m_mediaLibrary)
        m_mediaLibrary->selectAsset(lastId);
      QString name = QFileInfo(path).fileName();
      if (m_automate)
        m_automate->setSelectedAssetId(lastId, name);
    }
    showModule(mainwindow_detail::RailAuto);
    markDirty();
  });
  connect(m_motion, &MotionPanel::transitionChosen, this, [this](const QString &effect) {
    if (m_timeline)
      m_timeline->setSelectedClipTransition(effect);
    markDirty();
    applyLookPreview();
    updateSequenceCompositor();
  });
  connect(m_motion, &MotionPanel::transitionDurationChanged, this, [this](double seconds) {
    if (m_timeline)
      m_timeline->setSelectedClipTransitionDuration(seconds);
    markDirty();
    applyLookPreview();
    updateSequenceCompositor();
  });
  connect(m_motion, &MotionPanel::filtersChanged, this, [this](const QVector<ClipFilter> &fx) {
    QVector<ClipFilter> sandboxed = fx;
    for (ClipFilter &f : sandboxed) {
      if (f.id != QLatin1String("lut3d") || f.path.isEmpty() || !vs::lutPathSafe(f.path))
        continue;
      const QString root = EngineBridge::dataRoot();
      if (root.isEmpty())
        continue;
      const QFileInfo fi(f.path);
      const QString canonical = fi.canonicalFilePath();
      if (!canonical.isEmpty() && canonical.startsWith(root)) {
        f.path = canonical;
        continue;
      }
      const QString destDir = root + QStringLiteral("/luts");
      QDir().mkpath(destDir);
      QString dest = destDir + QLatin1Char('/') + fi.fileName();
      if (QFile::exists(dest) && QFileInfo(dest).canonicalFilePath() != canonical)
        dest = destDir + QLatin1Char('/') + fi.completeBaseName() + QLatin1Char('-') +
               QString::number(qHash(canonical.isEmpty() ? f.path : canonical), 16) +
               QStringLiteral(".cube");
      if (!QFile::exists(dest))
        QFile::copy(f.path, dest);
      if (QFile::exists(dest))
        f.path = dest;
    }
    if (m_timeline)
      m_timeline->setSelectedClipFilters(sandboxed);
    markDirty();
    applyLookPreview();
    updateSequenceCompositor();
  });
  connect(m_motion, &MotionPanel::titleAnimToggled, this, [this](bool animIn, bool animOut) {
    noteCompositionEdit();
    m_titleAnimIn = animIn;
    m_titleAnimOut = animOut;
    syncTitleAnimPreview();
    markDirty();
  });
  if (m_backgroundPanel) {
    m_backgroundPanel->setBackground(m_background);
    connect(m_backgroundPanel, &BackgroundPanel::backgroundChanged, this,
            [this](const ProjectBackground &bg) { setProjectBackground(bg, true); });
  }
  connect(m_exportClipBtn, &QPushButton::clicked, this, &MainWindow::onExportClip);
  connect(m_createRangeBtn, &QPushButton::clicked, this, [this] {
    if (m_timeline)
      m_timeline->createDefaultWorkArea();
  });
  connect(m_clearRangeBtn, &QPushButton::clicked, this, [this] {
    if (m_timeline)
      m_timeline->clearExportRange();
  });
  connect(m_timeline, &TimelineWidget::workAreaChanged, this, [this] {
    updateExportRangeLabel();
    markDirty();
  });
  connect(m_timeline, &TimelineWidget::minSpanChanged, this, [this] {
    markDirty();
    syncChrome();
    if (usesSequenceTimelineScrub())
      updateEmptySequenceTransport();
  });
  connect(m_timeline, &TimelineWidget::clipsChanged, this, [this] {
    markDirty();
    syncChrome();
    syncMotionPanel();
    updateExportRangeLabel();
    if (m_timeline) {
      syncInspectorFromClip(m_timeline->selectedClipId());
      syncClipOverlay();
      followTimelinePreview();
      applyLookPreview();
    }
  });
  connect(m_timeline, &TimelineWidget::selectedClipChanged, this, [this](const QString &id) {
    syncInspectorFromClip(id);
    syncClipOverlay();
    applyLookPreview();
    if (m_inspector) {
      if (id.isEmpty())
        m_inspector->setContextTitle(QStringLiteral("Inspector"),
                                     QStringLiteral("Selecciona un clip"));
      else
        m_inspector->setContextTitle(QStringLiteral("Clip"), QStringLiteral("Velocidad y audio"));
    }
    syncMotionPanel();
    if (!id.isEmpty())
      enterSequencePreview();
  });
  connect(m_inspector, &InspectorPanel::lookChanged, this,
          [this](double b, double c, double s, double temp, double tint, const QString &preset) {
            noteCompositionEdit();
            m_lookBrightness = b;
            m_lookContrast = c;
            m_lookSaturation = s;
            m_lookTemperature = temp;
            m_lookTint = tint;
            m_lookPreset = preset;
            applyLookPreview();
            markDirty();
          });
  connect(m_inspector, &InspectorPanel::maskChanged, this, [this](ClipMask m) {
    if (!m_timeline)
      return;
    ClipMask cur = m_timeline->selectedClipMask();
    if (m.enabled && !cur.enabled)
      m.rect = QRectF(0.15, 0.15, 0.7, 0.7);
    else
      m.rect = cur.rect;
    m_timeline->setSelectedClipMask(m);
    syncClipOverlay();
    markDirty();
  });
  connect(m_inspector, &InspectorPanel::sphericalChanged, this, [this](const ClipSpherical &s) {
    if (!m_timeline)
      return;
    ClipSpherical next = s;
    if (!s.enabled) {
      next = m_timeline->selectedClipSpherical();
      next.enabled = false;
    }
    m_timeline->setSelectedClipSpherical(next);
    syncClipOverlay();
    applyLookPreview();
    markDirty();
  });
  connect(m_inspector, &InspectorPanel::fillChanged, this,
          [this](const QString &id, const QString &fill) {
            if (!m_canvas)
              return;
            auto els = m_canvas->elements();
            for (CanvasElement &el : els) {
              if (el.id == id) {
                el.fill = fill;
                break;
              }
            }
            m_canvas->setElements(els);
            markDirty();
          });
  connect(m_automate, &AutomatePanel::openExportFolder, this, [this] {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Carpeta exports abierta"));
  });
  connect(m_timeline, &TimelineWidget::editStateChanged, this, &MainWindow::updateUndoRedoActions);
  connect(m_scrub, &QSlider::sliderPressed, this, [this] { m_scrubbing = true; });
  connect(m_scrub, &QSlider::sliderReleased, this, [this] {
    onScrub(m_scrub->value());
    m_scrubbing = false;
  });
  connect(m_scrub, &QSlider::valueChanged, this, &MainWindow::onScrub);
  connect(m_transport, &TransportBar::playPauseClicked, this, &MainWindow::onPlayPause);
  connect(m_transport, &TransportBar::skipBackClicked, this, &MainWindow::onSkipBack);
  connect(m_transport, &TransportBar::skipForwardClicked, this, &MainWindow::onSkipForward);
  connect(m_transport, &TransportBar::previewModeSequenceToggled, this,
          &MainWindow::applyPreviewModeToggle);
  connect(m_transport->speedCombo(), qOverload<int>(&QComboBox::currentIndexChanged), this,
          [this](int idx) {
            if (m_preview)
              m_preview->setSpeed(m_transport->speedCombo()->itemData(idx).toDouble());
          });
  connect(m_transport, &TransportBar::aspectChanged, this,
          [this](const QString &aspect) { setProjectAspect(aspect); });
  connect(m_preview, &MpvWidget::positionChanged, this, &MainWindow::onPosition);
  connect(m_preview, &MpvWidget::durationChanged, this, &MainWindow::onDuration);
  connect(m_preview, &MpvWidget::pauseChanged, this, [this](bool paused) {
    if (m_emptySeqPlaying)
      return;
    // Pausas transitorias (FILE_LOADED, límites de clip) no cancelan la secuencia.
    if (paused && !vs::mpvPauseClearsSequencePlaying(m_emptySeqPlaying, m_sequencePlaying))
      return;
    if (m_previewSequenceMode && paused)
      m_sequencePlaying = false;
    updatePlayIcon(!paused);
  });
  connect(m_transport, &TransportBar::loopToggled, this, [this](bool on) {
    if (m_preview)
      m_preview->setLoop(on);
  });
  connect(m_timeline, &TimelineWidget::playheadChanged, this, &MainWindow::onTimelinePlayhead);
  connect(m_toolSelect, &QToolButton::clicked, this, [this] { applyTimelineTool(0); });
  connect(m_toolRazor, &QToolButton::clicked, this, [this] { applyTimelineTool(1); });
  connect(m_toolSplit, &QToolButton::clicked, this, [this] {
    if (m_timeline)
      m_timeline->splitAtPlayhead();
  });
  auto growTimelinePane = [this] {
    if (!m_timeline || !m_verticalSplit)
      return;
    const int widgetNeed = m_timeline->preferredHeight();
    const int paneNeed = widgetNeed + vs::theme::toolbarH + 12;
    if (m_verticalSplit->bottomHeight() >= paneNeed)
      return;
    m_verticalSplit->setBottomHeight(paneNeed);
  };
  connect(m_timeline, &TimelineWidget::assetDropped, this,
          [this](const QString &id, double time, int track) {
            if (m_timeline)
              m_timeline->setPlayhead(time);
            if (id.isEmpty())
              return;
            const QString preview = EngineBridge::scrubPath(id);
            QString master = m_mediaLibrary ? m_mediaLibrary->assetMasterPath(id) : preview;
            if (master.isEmpty())
              master = preview;
            const QString name = m_mediaLibrary ? m_mediaLibrary->assetName(id) : id;
            if (preview.isEmpty() && master.isEmpty())
              return;
            addPathToTimeline(preview.isEmpty() ? master : preview, name, master, time, track, id);
          });
  connect(m_timeline, &TimelineWidget::addAtPlayheadRequested, this, [this] {
    if (m_mediaLibrary)
      onAssetDoubleClicked(m_mediaLibrary->currentAssetId());
  });
  connect(m_toolSnap, &QToolButton::toggled, this, [this](bool on) {
    m_timeline->setSnap(on);
    m_toolSnap->setProperty("active", on);
    m_toolSnap->style()->unpolish(m_toolSnap);
    m_toolSnap->style()->polish(m_toolSnap);
    m_toolSnap->update();
  });
  connect(m_toolMarker, &QToolButton::clicked, this, &MainWindow::addMarkerAtPlayhead);
  connect(m_timeline, &TimelineWidget::tracksChanged, this, [this, growTimelinePane] {
    markDirty();
    applyPreviewVolume();
    syncChrome();
    growTimelinePane();
  });
  connect(m_timeline, &TimelineWidget::clipsChanged, this,
          [growTimelinePane] { growTimelinePane(); });
  connect(m_timeline, &TimelineWidget::markersChanged, this, [this] {
    markDirty();
    refreshMarkerMenu();
    syncChrome();
  });
  connect(m_inspector, &InspectorPanel::unlinkRequested, this, [this] {
    if (m_timeline)
      m_timeline->unlinkSelected();
  });
  connect(m_inspector, &InspectorPanel::linkRequested, this, [this] {
    if (m_timeline)
      m_timeline->linkSelected();
  });
  connect(zoomIn, &QPushButton::clicked, this,
          [this] { m_timeline->setPixelsPerSecond(m_timeline->pixelsPerSecond() * 1.2); });
  connect(zoomOut, &QPushButton::clicked, this,
          [this] { m_timeline->setPixelsPerSecond(m_timeline->pixelsPerSecond() / 1.2); });
  connect(zoomSlider, &QSlider::valueChanged, this, [this](int v) {
    if (m_timeline)
      m_timeline->setPixelsPerSecond(double(v));
  });
  connect(m_timeline, &TimelineWidget::viewChanged, this, [this, zoomSlider] {
    if (!m_timeline || !zoomSlider)
      return;
    const QSignalBlocker block(zoomSlider);
    zoomSlider->setValue(int(m_timeline->pixelsPerSecond()));
  });
  connect(m_centerSplit, &QSplitter::splitterMoved, this, &MainWindow::persistSplitters);
  connect(m_verticalSplit, &StudioStackSplit::panesResized, this, &MainWindow::persistSplitters);
  connect(m_studioStatus, &StudioStatusBar::projectClicked, this, &MainWindow::onProjects);
  connect(m_canvas, &CanvasOverlay::selectionChanged, this, &MainWindow::onCanvasSelection);
  connect(m_canvas, &CanvasOverlay::elementMoved, this,
          [this](const QString &id, const QRectF &rect) {
            QString text;
            QString fill;
            for (const CanvasElement &el : m_canvas->elements()) {
              if (el.id == id) {
                text = el.text;
                fill = el.fill;
                break;
              }
            }
            if (m_inspector)
              m_inspector->setTarget(id, QStringLiteral("text"), text, rect, fill);
            markDirty();
          });
  connect(m_canvas, &CanvasOverlay::maskChanged, this, [this](const ClipMask &mask) {
    if (m_timeline)
      m_timeline->setSelectedClipMask(mask, false);
    markDirty();
  });
  connect(m_canvas, &CanvasOverlay::sphericalDelta, this,
          [this](double dYaw, double dPitch, double dFov) {
            if (!m_timeline)
              return;
            ClipSpherical s = m_timeline->selectedClipSpherical();
            if (!s.enabled)
              return;
            s.yaw = std::fmod(s.yaw + dYaw + 540.0, 360.0) - 180.0;
            s.pitch = qBound(-89.0, s.pitch + dPitch, 89.0);
            s.fov = qBound(30.0, s.fov + dFov, 150.0);
            m_timeline->setSelectedClipSpherical(s, false);
            syncInspectorFromClip(m_timeline->selectedClipId());
            applyLookPreview();
            markDirty();
          });
  connect(m_canvas, &CanvasOverlay::clipTransformEditBegan, this, [this] {
    if (m_timeline)
      m_timeline->setSelectedClipTransform(m_timeline->selectedClipTransform(), true);
  });
  connect(m_canvas, &CanvasOverlay::clipTransformEdited, this, [this](const ClipTransform &xf) {
    if (m_timeline)
      m_timeline->setSelectedClipTransform(xf, false);
  });
  connect(m_inspector, &InspectorPanel::transformChanged, this, &MainWindow::onTransform);
  connect(m_inspector, &InspectorPanel::clipTransformChanged, this,
          [this](const ClipTransform &xf) {
            if (m_timeline)
              m_timeline->setSelectedClipTransform(xf, true);
            markDirty();
            applyLookPreview();
            updateSequenceCompositor();
          });
  connect(m_inspector, &InspectorPanel::keyframeToggleRequested, this, [this](const QString &prop) {
    if (!m_timeline)
      return;
    const TimelineClip c = m_timeline->selectedClip();
    if (c.id.isEmpty())
      return;
    const double local = qMax(0.0, m_timeline->playhead() - c.start);
    ClipTransform xf = vs::resolveTransform(c, m_timeline->playhead());
    double value = xf.opacity;
    if (prop == QLatin1String("x"))
      value = xf.x;
    else if (prop == QLatin1String("y"))
      value = xf.y;
    else if (prop == QLatin1String("scale"))
      value = xf.scale;
    else if (prop == QLatin1String("rotation"))
      value = xf.rotation;
    m_timeline->upsertSelectedKeyframe(prop, local, value);
    syncInspectorFromClip(c.id);
    markDirty();
    updateSequenceCompositor();
  });
  connect(m_inspector, &InspectorPanel::textChanged, this, &MainWindow::onTextChanged);
  connect(m_inspector, &InspectorPanel::clipSpeedChanged, this, [this](double speed) {
    if (m_timeline)
      m_timeline->setSelectedClipSpeed(speed);
    markDirty();
    syncChrome();
  });
  connect(m_inspector, &InspectorPanel::clipAudioChanged, this,
          [this](double volume, double fadeIn, double fadeOut) {
            if (m_timeline)
              m_timeline->setSelectedClipAudio(volume, fadeIn, fadeOut);
            applyPreviewVolume();
            markDirty();
            syncChrome();
          });
  connect(m_side, &StudioSidePanels::elementAddRequested, this, [this](const QString &kind) {
    m_canvas->beginEdit();
    auto els = m_canvas->elements();
    CanvasElement el;
    el.id = QStringLiteral("el_%1").arg(els.size());
    if (kind == QLatin1String("image")) {
      el.kind = QStringLiteral("image");
      const QString id = m_mediaLibrary ? m_mediaLibrary->currentAssetId() : QString();
      el.path = m_mediaLibrary && !id.isEmpty() ? m_mediaLibrary->assetMasterPath(id) : QString();
      el.rect = QRectF(0.65, 0.65, 0.25, 0.25);
    } else {
      el.kind = QStringLiteral("text");
      el.text = QStringLiteral("Título");
      el.style = m_side ? m_side->titleStyle() : QStringLiteral("plain");
    }
    els.push_back(el);
    m_canvas->setElements(els);
    markDirty();
    updateSequenceCompositor();
  });
  if (m_previewHost) {
    connect(m_previewHost, &PreviewHost::assetDropped, this, [this](const QString &id) {
      if (id.isEmpty())
        return;
      const QString preview = EngineBridge::scrubPath(id);
      QString master = m_mediaLibrary ? m_mediaLibrary->assetMasterPath(id) : preview;
      if (master.isEmpty())
        master = preview;
      const QString name = m_mediaLibrary ? m_mediaLibrary->assetName(id) : id;
      if (preview.isEmpty() && master.isEmpty())
        return;
      const double t = m_timeline ? m_timeline->playhead() : 0.0;
      addPathToTimeline(preview.isEmpty() ? master : preview, name, master, t, 0, id);
    });
    connect(m_previewHost, &PreviewHost::textPresetDropped, this, [this](const QPointF &norm) {
      if (!m_canvas)
        return;
      m_canvas->beginEdit();
      auto els = m_canvas->elements();
      CanvasElement el;
      el.id = QStringLiteral("el_%1").arg(els.size());
      el.kind = QStringLiteral("text");
      el.text = QStringLiteral("Título");
      el.style = m_side ? m_side->titleStyle() : QStringLiteral("plain");
      el.rect =
          QRectF(qBound(0.0, norm.x() - 0.15, 0.7), qBound(0.0, norm.y() - 0.05, 0.9), 0.3, 0.1);
      els.push_back(el);
      m_canvas->setElements(els);
      m_canvas->setSelected(el.id);
      markDirty();
      onCanvasSelection(el.id);
    });
  }
  if (m_timeline) {
    connect(m_timeline, &TimelineWidget::textPresetDropped, this, [this] {
      if (!m_canvas)
        return;
      m_canvas->beginEdit();
      auto els = m_canvas->elements();
      CanvasElement el;
      el.id = QStringLiteral("el_%1").arg(els.size());
      el.kind = QStringLiteral("text");
      el.text = QStringLiteral("Título");
      el.style = m_side ? m_side->titleStyle() : QStringLiteral("plain");
      els.push_back(el);
      m_canvas->setElements(els);
      m_canvas->setSelected(el.id);
      markDirty();
      onCanvasSelection(el.id);
    });
  }
  connect(m_side, &StudioSidePanels::captionsChanged, this, &MainWindow::onAutoCaptions);
  connect(m_side, &StudioSidePanels::captionsLoadRequested, this, [this] {
    if (m_side)
      m_side->showCaptionsTab();
    onHydrateCaptions();
    markDirty();
  });
  connect(m_side, &StudioSidePanels::mixChanged, this, &MainWindow::onMixChanged);

  m_proxyTimer = new QTimer(this);
  connect(m_proxyTimer, &QTimer::timeout, this, &MainWindow::pollProxies);
  m_proxyTimer->start(mainwindow_detail::kProxyPollBusyMs);
  m_autosaveTimer = new QTimer(this);
  connect(m_autosaveTimer, &QTimer::timeout, this, &MainWindow::autosaveTick);
  m_autosaveTimer->start(30000);
  m_emptySeqTimer = new QTimer(this);
  // 60 ms basta para el cabezal sobre un fondo estático y ahorra la mitad de
  // invalidaciones. El avance se calcula con el reloj real, no con el intervalo.
  m_emptySeqTimer->setInterval(60);
  connect(m_emptySeqTimer, &QTimer::timeout, this, &MainWindow::tickEmptySequence);

  m_compUndoHoldTimer = new QTimer(this);
  m_compUndoHoldTimer->setSingleShot(true);
  connect(m_compUndoHoldTimer, &QTimer::timeout, this, [this] { m_compUndoOpen = false; });

  QTimer::singleShot(0, this, [this] {
    const QString json = EngineBridge::loadProject();
    restoreTimeline(json);
    maybeRecoverAutosave();
    refreshAssets();
    onHydrateCaptions();
    QSettings settings;
    if (!settings.value(QStringLiteral("onboarding/done")).toBool()) {
      QTimer::singleShot(400, this, &MainWindow::onFirstRun);
    }
  });

  updateStatus();
  bindPreviewController();
  updateExportRangeLabel();
}
