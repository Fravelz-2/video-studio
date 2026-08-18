#include "ui/MainWindow.h"
#include "ui/AutomatePanel.h"
#include "ui/TimelineWidget.h"
#include "ui/CanvasOverlay.h"
#include "ui/InspectorPanel.h"
#include "ui/StudioSidePanels.h"
#include "ui/ProjectsDialog.h"
#include "ui/ExportDialog.h"
#include "ui/ExportWorker.h"
#include "ui/PreviewHost.h"
#include "ui/TransportBar.h"
#include "ui/StudioStatusBar.h"
#include "ui/DropZoneWidget.h"
#include "ui/MediaLibraryPanel.h"
#include "ui/RailButton.h"
#include "ui/IconButton.h"
#include "ui/IconHelper.h"
#include "ui/Theme.h"
#include "engine/EngineBridge.h"
#include "preview/MpvWidget.h"

#include <QApplication>
#include <QAction>
#include <QButtonGroup>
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
#include <QWidget>
#include <QUuid>
#include <QPixmap>
#include <QSvgWidget>
#include <QtGlobal>

namespace {
QString fmtClock(double t) {
  t = qMax(0.0, t);
  const int m = int(t) / 60;
  const int sec = int(t) % 60;
  return QStringLiteral("%1:%2").arg(m).arg(sec, 2, 10, QChar('0'));
}
} // namespace

QWidget *MainWindow::wrapRegion(QWidget *inner, const char *edge) {
  auto *frame = new QFrame(this);
  frame->setObjectName(QStringLiteral("StudioRegion"));
  frame->setProperty("edge", QString::fromUtf8(edge));
  auto *lay = new QVBoxLayout(frame);
  lay->setContentsMargins(vs::theme::regionPad, vs::theme::regionPad, vs::theme::regionPad,
                          vs::theme::regionPad);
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
    const QString name = EngineBridge::currentProjectName();
    if (!name.isEmpty())
      m_projectName = name;
  }
  syncChrome();

  auto *central = new QWidget(this);
  auto *root = new QHBoxLayout(central);
  root->setContentsMargins(0, 0, 0, 0);
  root->setSpacing(0);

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
      {QStringLiteral(":/icons/bot.svg"), QStringLiteral("Auto"),
       QStringLiteral("Automatizar")},
      {QStringLiteral(":/icons/type.svg"), QStringLiteral("Editar"),
       QStringLiteral("Propiedades y look")},
      {QStringLiteral(":/icons/clapperboard.svg"), QStringLiteral("Subs"),
       QStringLiteral("Subtítulos y elementos")},
      {QStringLiteral(":/icons/camera.svg"), QStringLiteral("Captura"),
       QStringLiteral("Grabar pantalla")},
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
  connect(exportRail, &QToolButton::clicked, this, &MainWindow::onExport);
  railLay->addWidget(exportRail);
  root->addWidget(rail);

  auto *mainCol = new QWidget(central);
  m_verticalSplit = new QSplitter(Qt::Vertical, mainCol);
  m_verticalSplit->setHandleWidth(6);
  m_verticalSplit->setChildrenCollapsible(false);

  m_centerSplit = new QSplitter(Qt::Horizontal, m_verticalSplit);
  m_centerSplit->setHandleWidth(6);
  m_centerSplit->setChildrenCollapsible(false);
  auto *split = m_centerSplit;

  auto *mediaInner = new MediaLibraryPanel;
  m_mediaLibrary = mediaInner;
  connect(m_mediaLibrary, &MediaLibraryPanel::importRequested, this, &MainWindow::onImport);
  connect(m_mediaLibrary, &MediaLibraryPanel::importPaths, this, &MainWindow::importPaths);
  connect(m_mediaLibrary, &MediaLibraryPanel::assetSelected, this, &MainWindow::onAssetActivated);
  connect(m_mediaLibrary, &MediaLibraryPanel::assetDoubleClicked, this,
          &MainWindow::onAssetDoubleClicked);
  connect(m_mediaLibrary, &MediaLibraryPanel::recordingFinished, this, [this](const QString &path) {
    const QString json = EngineBridge::importFile(path, false);
    refreshAssets();
    const QString lastId =
        QJsonDocument::fromJson(json.toUtf8()).object().value(QStringLiteral("id")).toString();
    if (!lastId.isEmpty()) {
      if (m_mediaLibrary)
        m_mediaLibrary->selectAsset(lastId);
      QString name = QFileInfo(path).fileName();
      if (m_automate)
        m_automate->setSelectedAssetId(lastId, name);
    }
    showModule(0);
    m_dirty = true;
    m_savedOnce = false;
  });
  m_mediaPanel = wrapRegion(mediaInner, "right");
  split->addWidget(m_mediaPanel);

  auto *previewInner = new QWidget;
  auto *prevLay = new QVBoxLayout(previewInner);
  prevLay->setContentsMargins(4, 4, 4, 0);
  prevLay->setSpacing(0);
  m_previewHost = new PreviewHost(previewInner);
  m_preview = m_previewHost->player();
  m_canvas = m_previewHost->overlay();
  m_previewHost->setEmptyText(
      QStringLiteral("Sin clip"),
      QStringLiteral("Importa un vídeo, suéltalo en la línea de tiempo o procesa un preset"));
  m_previewHost->setEmptyVisible(true);
  if (!m_preview->error().isEmpty()) {
    m_previewHost->setEmptyText(m_preview->error(),
                                QStringLiteral("Comprueba DISPLAY o Wayland."));
  }
  m_transport = new TransportBar(previewInner);
  m_scrub = m_transport->scrub();
  m_timeLabel = m_transport->timeLabel();
  m_playBtn = m_transport->playButton();
  prevLay->addWidget(m_previewHost, 1);
  prevLay->addWidget(m_transport);
  split->addWidget(wrapRegion(previewInner, "right"));
  split->setStretchFactor(1, 1);

  m_rightStack = new QStackedWidget;
  m_automate = new AutomatePanel(m_rightStack);
  m_inspector = new InspectorPanel(m_rightStack);
  m_side = new StudioSidePanels(m_rightStack);
  m_rightStack->addWidget(m_automate);
  m_rightStack->addWidget(m_inspector);
  m_rightStack->addWidget(m_side);
  m_rightPanel = wrapRegion(m_rightStack, "none");
  split->addWidget(m_rightPanel);
  m_rightStack->setCurrentIndex(0);
  setRailActive(0);

  m_verticalSplit->addWidget(m_centerSplit);

  auto *tlWrap = new QWidget;
  auto *tlLay = new QVBoxLayout(tlWrap);
  tlLay->setContentsMargins(8, 6, 8, 6);
  tlLay->setSpacing(6);
  auto *tlTools = new QHBoxLayout();
  tlTools->setSpacing(4);
  m_toolSelect = new QPushButton(QStringLiteral("Seleccionar"), tlWrap);
  m_toolRazor = new QPushButton(QStringLiteral("Cuchilla"), tlWrap);
  m_toolSelect->setObjectName(QStringLiteral("ToolToggle"));
  m_toolRazor->setObjectName(QStringLiteral("ToolToggle"));
  m_toolSelect->setCheckable(true);
  m_toolRazor->setCheckable(true);
  m_toolSelect->setProperty("active", true);
  m_toolSelect->setChecked(true);
  m_toolSelect->setToolTip(QStringLiteral("Seleccionar (V)"));
  m_toolRazor->setToolTip(QStringLiteral("Cuchilla (B)"));
  auto *snap = new QPushButton(QStringLiteral("Imán"), tlWrap);
  snap->setObjectName(QStringLiteral("ToolToggle"));
  snap->setToolTip(QStringLiteral("Ajustar a rejilla, cabezal y bordes"));
  snap->setCheckable(true);
  snap->setChecked(true);
  snap->setProperty("active", true);
  auto *zoomIn = new QPushButton(QStringLiteral("+"), tlWrap);
  auto *zoomOut = new QPushButton(QStringLiteral("−"), tlWrap);
  zoomIn->setFixedWidth(32);
  zoomOut->setFixedWidth(32);
  zoomIn->setToolTip(QStringLiteral("Acercar (Ctrl+rueda)"));
  zoomOut->setToolTip(QStringLiteral("Alejar (Ctrl+rueda)"));
  auto *addAtHead = new QPushButton(QStringLiteral("Añadir en el cabezal"), tlWrap);
  addAtHead->setToolTip(QStringLiteral("Añade el recurso seleccionado en el cabezal"));
  tlTools->addWidget(m_toolSelect);
  tlTools->addWidget(m_toolRazor);
  tlTools->addWidget(snap);
  tlTools->addWidget(addAtHead);
  tlTools->addStretch();
  tlTools->addWidget(zoomOut);
  tlTools->addWidget(zoomIn);
  m_timeline = new TimelineWidget(tlWrap);
  m_timeline->setMinimumHeight(vs::theme::timelineMin);
  m_timeline->setEmptyHint(
      QStringLiteral("Importa un clip o abre un resultado de Auto"));
  tlLay->addLayout(tlTools);
  tlLay->addWidget(m_timeline, 1);
  m_timelinePanel = wrapRegion(tlWrap, "top");
  m_verticalSplit->addWidget(m_timelinePanel);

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
    if (m_centerSplit && settings.contains(QStringLiteral("ui/center")))
      m_centerSplit->restoreState(settings.value(QStringLiteral("ui/center")).toByteArray());
    if (m_verticalSplit && settings.contains(QStringLiteral("ui/vertical")))
      m_verticalSplit->restoreState(settings.value(QStringLiteral("ui/vertical")).toByteArray());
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
  connect(m_automate, &AutomatePanel::ttfpsUpdated, this, &MainWindow::onTtfpsUpdated);
  connect(m_timeline, &TimelineWidget::clipsChanged, this, [this] {
    m_dirty = true;
    m_savedOnce = false;
    syncChrome();
    if (m_timeline) {
      const QString id = m_timeline->selectedClipId();
      double start = 0, src = 0, dur = 0;
      bool linked = false;
      for (const TimelineClip &c : m_timeline->clips()) {
        if (c.id == id) {
          linked = !c.linkedId.isEmpty();
          start = c.start;
          src = c.sourceIn;
          dur = c.duration;
          break;
        }
      }
      m_inspector->setTimelineClip(id, linked, start, src, dur);
      followTimelinePreview();
    }
  });
  connect(m_timeline, &TimelineWidget::selectedClipChanged, this, [this](const QString &id) {
    bool linked = false;
    double start = 0, src = 0, dur = 0;
    if (!id.isEmpty() && m_timeline) {
      for (const TimelineClip &c : m_timeline->clips()) {
        if (c.id == id) {
          linked = !c.linkedId.isEmpty();
          start = c.start;
          src = c.sourceIn;
          dur = c.duration;
          break;
        }
      }
    }
    m_inspector->setTimelineClip(id, linked, start, src, dur);
    if (!id.isEmpty() && m_inspector)
      m_inspector->setContextTitle(QStringLiteral("Clip"),
                                   QStringLiteral("Recorte lineal A/V"));
  });
  connect(m_inspector, &InspectorPanel::lookChanged, this,
          [this](double b, double c, double s) {
            m_lookBrightness = b;
            m_lookContrast = c;
            m_lookSaturation = s;
            applyLookPreview();
            m_dirty = true;
            m_savedOnce = false;
            syncChrome();
          });
  connect(m_automate, &AutomatePanel::openExportFolder, this, [this] {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Carpeta exports abierta"));
  });
  connect(m_timeline, &TimelineWidget::editStateChanged, this, &MainWindow::updateUndoRedoActions);
  connect(m_scrub, &QSlider::sliderPressed, this, [this] { m_scrubbing = true; });
  connect(m_scrub, &QSlider::sliderReleased, this, [this] {
    m_scrubbing = false;
    onScrub(m_scrub->value());
  });
  connect(m_scrub, &QSlider::valueChanged, this, &MainWindow::onScrub);
  connect(m_transport, &TransportBar::playPauseClicked, this, &MainWindow::onPlayPause);
  connect(m_transport, &TransportBar::skipBackClicked, this, &MainWindow::onSkipBack);
  connect(m_transport, &TransportBar::skipForwardClicked, this, &MainWindow::onSkipForward);
  connect(m_transport->speedCombo(),
          qOverload<int>(&QComboBox::currentIndexChanged), this, [this](int idx) {
            if (m_preview)
              m_preview->setSpeed(m_transport->speedCombo()->itemData(idx).toDouble());
          });
  connect(m_preview, &MpvWidget::positionChanged, this, &MainWindow::onPosition);
  connect(m_preview, &MpvWidget::durationChanged, this, &MainWindow::onDuration);
  connect(m_preview, &MpvWidget::pauseChanged, this, [this](bool paused) {
    updatePlayIcon(!paused);
  });
  connect(m_transport, &TransportBar::loopToggled, this, [this](bool on) {
    if (m_preview)
      m_preview->setLoop(on);
  });
  connect(m_timeline, &TimelineWidget::playheadChanged, this, &MainWindow::onTimelinePlayhead);
  connect(m_toolSelect, &QPushButton::clicked, this, [this] { applyTimelineTool(0); });
  connect(m_toolRazor, &QPushButton::clicked, this, [this] { applyTimelineTool(1); });
  connect(addAtHead, &QPushButton::clicked, this, [this] {
    if (m_mediaLibrary)
      onAssetDoubleClicked(m_mediaLibrary->currentAssetId());
  });
  connect(m_timeline, &TimelineWidget::assetDropped, this,
          [this](const QString &id, double time) {
            if (m_timeline)
              m_timeline->setPlayhead(time);
            onAssetDoubleClicked(id);
          });
  connect(snap, &QPushButton::toggled, this, [this, snap](bool on) {
    m_timeline->setSnap(on);
    snap->setProperty("active", on);
    snap->style()->unpolish(snap);
    snap->style()->polish(snap);
  });
  connect(zoomIn, &QPushButton::clicked, this, [this] {
    m_timeline->setPixelsPerSecond(m_timeline->pixelsPerSecond() * 1.2);
  });
  connect(zoomOut, &QPushButton::clicked, this, [this] {
    m_timeline->setPixelsPerSecond(m_timeline->pixelsPerSecond() / 1.2);
  });
  connect(m_centerSplit, &QSplitter::splitterMoved, this, &MainWindow::persistSplitters);
  connect(m_verticalSplit, &QSplitter::splitterMoved, this, &MainWindow::persistSplitters);
  connect(m_studioStatus, &StudioStatusBar::projectClicked, this, &MainWindow::onProjects);
  connect(m_canvas, &CanvasOverlay::selectionChanged, this, &MainWindow::onCanvasSelection);
  connect(m_canvas, &CanvasOverlay::elementMoved, this,
          [this](const QString &id, const QRectF &rect) {
            QString text;
            for (const CanvasElement &el : m_canvas->elements()) {
              if (el.id == id) {
                text = el.text;
                break;
              }
            }
            if (m_inspector)
              m_inspector->setTarget(id, QStringLiteral("text"), text, rect);
          });
  connect(m_inspector, &InspectorPanel::transformChanged, this, &MainWindow::onTransform);
  connect(m_inspector, &InspectorPanel::textChanged, this, &MainWindow::onTextChanged);
  connect(m_side, &StudioSidePanels::elementAddRequested, this, [this](const QString &kind) {
    Q_UNUSED(kind);
    auto els = m_canvas->elements();
    CanvasElement el;
    el.id = QStringLiteral("el_%1").arg(els.size());
    el.kind = QStringLiteral("text");
    el.text = QStringLiteral("Título");
    els.push_back(el);
    m_canvas->setElements(els);
    m_dirty = true;
    m_savedOnce = false;
  });
  connect(m_side, &StudioSidePanels::captionsChanged, this, &MainWindow::onAutoCaptions);
  connect(m_side, &StudioSidePanels::mixChanged, this, &MainWindow::onMixChanged);

  m_proxyTimer = new QTimer(this);
  connect(m_proxyTimer, &QTimer::timeout, this, &MainWindow::pollProxies);
  m_proxyTimer->start(1200);

  QTimer::singleShot(0, this, [this] {
    const QString json = EngineBridge::loadProject();
    restoreTimeline(json);
    refreshAssets();
    onHydrateCaptions();
    QSettings settings;
    if (!settings.value(QStringLiteral("onboarding/done")).toBool()) {
      QTimer::singleShot(400, this, &MainWindow::onFirstRun);
    }
  });

  updateStatus();
}

void MainWindow::setRailActive(int index) {
  for (int i = 0; i < m_railButtons.size(); ++i)
    m_railButtons[i]->setActive(i == index);
}

void MainWindow::buildMenus() {
  auto *file = menuBar()->addMenu(QStringLiteral("Archivo"));
  auto *actNew = file->addAction(QStringLiteral("Nuevo proyecto…"), this, &MainWindow::onProjects);
  actNew->setShortcut(QKeySequence::New);
  auto *actOpen = file->addAction(QStringLiteral("Abrir proyecto…"), this, &MainWindow::onProjects);
  actOpen->setShortcut(QKeySequence(Qt::CTRL | Qt::SHIFT | Qt::Key_O));
  auto *actImport = file->addAction(QStringLiteral("Importar…"), this, &MainWindow::onImport);
  actImport->setShortcuts({QKeySequence::Open, QKeySequence(Qt::CTRL | Qt::Key_I)});
  auto *actSave = file->addAction(QStringLiteral("Guardar"), this, &MainWindow::onSave);
  actSave->setShortcut(QKeySequence::Save);
  auto *actExport = file->addAction(QStringLiteral("Exportar…"), this, &MainWindow::onExport);
  actExport->setShortcut(QKeySequence(Qt::CTRL | Qt::Key_E));
  file->addSeparator();
  file->addAction(QStringLiteral("Salir"), this, &QWidget::close)->setShortcut(QKeySequence::Quit);

  auto *edit = menuBar()->addMenu(QStringLiteral("Editar"));
  m_actUndo = edit->addAction(QStringLiteral("Deshacer corte"));
  m_actUndo->setShortcut(QKeySequence::Undo);
  connect(m_actUndo, &QAction::triggered, this, &MainWindow::onUndo);
  m_actRedo = edit->addAction(QStringLiteral("Rehacer"));
  m_actRedo->setShortcut(QKeySequence::Redo);
  connect(m_actRedo, &QAction::triggered, this, &MainWindow::onRedo);
  edit->addSeparator();
  auto *actPlay = edit->addAction(QStringLiteral("Reproducir / Pausa"));
  actPlay->setShortcut(Qt::Key_Space);
  connect(actPlay, &QAction::triggered, this, &MainWindow::onPlayPause);
  auto *actJogBack = edit->addAction(QStringLiteral("Retroceder 1 s"));
  actJogBack->setShortcut(Qt::Key_J);
  connect(actJogBack, &QAction::triggered, this, [this] { skipTimeline(-1.0); });
  auto *actPause = edit->addAction(QStringLiteral("Pausa"));
  actPause->setShortcut(Qt::Key_K);
  connect(actPause, &QAction::triggered, this, [this] {
    if (m_preview)
      m_preview->setPaused(true);
  });
  auto *actPlayOnly = edit->addAction(QStringLiteral("Reproducir"));
  actPlayOnly->setShortcut(Qt::Key_L);
  connect(actPlayOnly, &QAction::triggered, this, [this] {
    if (m_followingTimeline && m_timeline &&
        m_timeline->playheadInGap(m_timeline->playhead())) {
      skipTimeline(0.0);
    }
    if (m_preview)
      m_preview->setPaused(false);
  });
  edit->addSeparator();
  auto *actSelect = edit->addAction(QStringLiteral("Herramienta seleccionar"));
  actSelect->setShortcut(Qt::Key_V);
  connect(actSelect, &QAction::triggered, this, [this] { applyTimelineTool(0); });
  auto *actRazor = edit->addAction(QStringLiteral("Herramienta cuchilla"));
  actRazor->setShortcut(Qt::Key_B);
  connect(actRazor, &QAction::triggered, this, [this] { applyTimelineTool(1); });
  auto *actEscSelect = edit->addAction(QStringLiteral("Volver a seleccionar"));
  actEscSelect->setShortcut(Qt::Key_Escape);
  connect(actEscSelect, &QAction::triggered, this, [this] { applyTimelineTool(0); });
  auto *actSplit = edit->addAction(QStringLiteral("Cortar en el cabezal"));
  actSplit->setShortcut(Qt::Key_S);
  connect(actSplit, &QAction::triggered, this, [this] {
    if (m_timeline)
      m_timeline->splitAtPlayhead();
  });
  auto *actRipple = edit->addAction(QStringLiteral("Borrar clip (ripple)"));
  actRipple->setShortcut(Qt::Key_Delete);
  connect(actRipple, &QAction::triggered, this, [this] {
    if (!m_timeline)
      return;
    m_timeline->rippleDeleteSelected();
    m_dirty = true;
    m_savedOnce = false;
  });
  auto *actMarker = edit->addAction(QStringLiteral("Añadir marcador"));
  actMarker->setShortcut(Qt::Key_M);
  connect(actMarker, &QAction::triggered, this, [this] {
    if (m_timeline)
      m_timeline->addMarker(m_timeline->playhead(), QStringLiteral("M"));
  });
  updateUndoRedoActions();

  auto *view = menuBar()->addMenu(QStringLiteral("Ver"));
  view->addAction(QStringLiteral("Automatizar"), this, [this] { showModule(0); })
      ->setShortcut(Qt::Key_1);
  view->addAction(QStringLiteral("Editar"), this, [this] { showModule(1); })->setShortcut(Qt::Key_2);
  view->addAction(QStringLiteral("Subtítulos"), this, [this] { showModule(2); })
      ->setShortcut(Qt::Key_3);
  view->addAction(QStringLiteral("Captura"), this, [this] { showModule(3); })->setShortcut(Qt::Key_4);

  auto *panelsMenu = view->addMenu(QStringLiteral("Paneles"));
  m_actCatalog = panelsMenu->addAction(QStringLiteral("Biblioteca"));
  m_actCatalog->setCheckable(true);
  m_actCatalog->setChecked(true);
  connect(m_actCatalog, &QAction::triggered, this, [this] {
    togglePanel(m_mediaPanel, m_actCatalog);
  });

  m_actInspectorPanel = panelsMenu->addAction(QStringLiteral("Panel derecho"));
  m_actInspectorPanel->setCheckable(true);
  m_actInspectorPanel->setChecked(true);
  connect(m_actInspectorPanel, &QAction::triggered, this, [this] {
    togglePanel(m_rightPanel, m_actInspectorPanel);
  });

  m_actTimeline = panelsMenu->addAction(QStringLiteral("Línea de tiempo"));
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
  auto *actShortcuts = help->addAction(QStringLiteral("Atajos (?)"), this, [this] {
    QMessageBox::information(this, QStringLiteral("Atajos"), shortcutsHelp());
  });
  actShortcuts->setShortcuts(
      {QKeySequence(Qt::Key_Question), QKeySequence(Qt::CTRL | Qt::Key_Slash)});
  help->addAction(QStringLiteral("Acerca de"), this, &MainWindow::onAbout);
}

QString MainWindow::shortcutsHelp() const {
  return QStringLiteral(
      "Espacio — reproducir / pausa\n"
      "J — retroceder 1 s · K — pausa · L — reproducir (no shuttle)\n"
      "V — seleccionar · B — cuchilla · S — cortar en el cabezal\n"
      "Supr — borrar con ripple el clip seleccionado\n"
      "M — marcador · Esc — herramienta seleccionar\n"
      "1–4 — Auto / Editar / Subs / Captura\n"
      "Ctrl+N proyecto · Ctrl+O importar · Ctrl+S guardar · Ctrl+E exportar · Ctrl+I importar\n"
      "F11 pantalla completa · Ctrl+rueda zoom de la línea de tiempo");
}

void MainWindow::applyTimelineTool(int tool) {
  if (!m_timeline)
    return;
  const bool razor = tool == 1;
  m_timeline->setTool(razor ? TimelineWidget::Razor : TimelineWidget::Select);
  for (QPushButton *b : {m_toolSelect, m_toolRazor}) {
    if (!b)
      continue;
    const bool active = (b == m_toolRazor) == razor;
    b->setProperty("active", active);
    b->setChecked(active);
    b->style()->unpolish(b);
    b->style()->polish(b);
  }
}

void MainWindow::lockPreview(bool on) { m_previewLocked = on; }

static bool focusIsTextInput() {
  QWidget *w = QApplication::focusWidget();
  return qobject_cast<QLineEdit *>(w) || qobject_cast<QPlainTextEdit *>(w) ||
         qobject_cast<QTextEdit *>(w) || qobject_cast<QAbstractSpinBox *>(w);
}

bool MainWindow::eventFilter(QObject *watched, QEvent *event) {
  Q_UNUSED(watched);
  if (event->type() == QEvent::ShortcutOverride && focusIsTextInput()) {
    auto *ke = static_cast<QKeyEvent *>(event);
    if (!(ke->modifiers() & (Qt::ControlModifier | Qt::AltModifier | Qt::MetaModifier))) {
      event->accept();
      return true;
    }
  }
  return QMainWindow::eventFilter(watched, event);
}

void MainWindow::setupHotkeys() {
  qApp->installEventFilter(this);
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
  if (index == 3 && m_mediaLibrary) {
    m_onCaptureRail = true;
    m_mediaLibrary->switchToCaptureTab();
    setRailActive(index);
    return;
  }
  if (m_onCaptureRail && m_mediaLibrary) {
    m_mediaLibrary->switchToProjectTab();
    m_onCaptureRail = false;
  }
  if (m_rightStack)
    m_rightStack->setCurrentIndex(qBound(index, 0, m_rightStack->count() - 1));
  setRailActive(index);
}

void MainWindow::onProjects() {
  ProjectsDialog dlg(this);
  if (dlg.exec() == QDialog::Accepted) {
    resetEditState();
    if (dlg.isOpenExisting()) {
      m_projectId = dlg.openedProjectId();
      m_projectName = dlg.selectedTemplate();
      restoreTimeline(EngineBridge::loadProject());
    } else {
      m_projectName = dlg.selectedTemplate();
      const QString id = EngineBridge::createProject(m_projectName);
      if (!id.isEmpty())
        m_projectId = id;
    }
    m_dirty = false;
    m_savedOnce = true;
    refreshAssets();
    syncChrome();
  }
}

void MainWindow::onSave() {
  if (!EngineBridge::saveProject(timelineJson())) {
    QMessageBox::warning(this, QStringLiteral("Guardar"), EngineBridge::lastError());
    return;
  }
  m_dirty = false;
  m_savedOnce = true;
  if (m_studioStatus)
    m_studioStatus->setNotice(QStringLiteral("Proyecto guardado"));
  syncChrome();
}

void MainWindow::onExport() {
  if (m_exportBusy) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Exportación en curso…"));
    return;
  }
  ExportDialog dlg(EngineBridge::hwEncoder(), this);
  const QString srt = m_side ? m_side->captionsText() : QString();
  dlg.setCaptionsAvailable(!srt.trimmed().isEmpty());
  dlg.setOutputHint(EngineBridge::dataRoot() + QStringLiteral("/exports/"));
  QPointer<ExportDialog> dlgPtr = &dlg;
  connect(&dlg, &ExportDialog::cancelExportRequested, this, [this] {
    EngineBridge::cancelExport();
  });
  connect(&dlg, &ExportDialog::exportRequested, this,
          [this, dlgPtr](int h, const QString &aspect, bool burn) {
    if (m_exportBusy)
      return;
    m_exportBusy = true;
    lockPreview(true);
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Exportando…"));

    auto *thread = new QThread(this);
    const QString json = timelineJson();
    const QString captions = m_side ? m_side->captionsText() : QString();
    const bool doBurn = burn && !captions.trimmed().isEmpty();
    auto *worker = new ExportWorker(json, h, aspect, doBurn, captions);
    worker->moveToThread(thread);
    connect(thread, &QThread::started, worker, &ExportWorker::run);
    connect(worker, &ExportWorker::finished, this,
            [this, thread, worker, dlgPtr](const QString &path) {
      m_exportBusy = false;
      if (m_studioStatus)
        m_studioStatus->setNotice(QStringLiteral("Exportación lista"));
      if (dlgPtr) {
        dlgPtr->setBusy(false);
        dlgPtr->setOutputHint(path);
        dlgPtr->accept();
      }
      QMessageBox box(this);
      box.setWindowTitle(QStringLiteral("Exportar"));
      box.setText(QStringLiteral("Exportación lista.\n¿Reproducir el archivo renderizado o seguir en el corte?"));
      auto *playBtn = box.addButton(QStringLiteral("Reproducir export"), QMessageBox::YesRole);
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
    connect(worker, &ExportWorker::failed, this,
            [this, thread, worker, dlgPtr](const QString &err) {
      m_exportBusy = false;
      if (dlgPtr) {
        dlgPtr->setBusy(false);
        // Keep dialog open so the user can retry after cancel.
      }
      if (!err.contains(QStringLiteral("cancel"), Qt::CaseInsensitive))
        QMessageBox::warning(
            this, QStringLiteral("Exportar"),
            err.isEmpty() ? QStringLiteral("Timeline vacía o sin rutas de media.") : err);
      if (m_studioStatus)
        m_studioStatus->setNotice(err.contains(QStringLiteral("cancel"))
                                      ? QStringLiteral("Exportación cancelada")
                                      : QStringLiteral("Exportación falló"));
      thread->quit();
      worker->deleteLater();
    });
    connect(thread, &QThread::finished, thread, &QObject::deleteLater);
    thread->start();
  });
  dlg.exec();
  if (m_exportBusy)
    EngineBridge::cancelExport();
}

void MainWindow::onJobActivity(const QString &text) {
  m_jobStatusText = text;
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
}

void MainWindow::onHydrateCaptions() {
  if (!m_side)
    return;
  QString srt;
  if (!m_captionsJobId.isEmpty())
    srt = EngineBridge::jobCaptions(m_captionsJobId, m_captionsPreset);
  if (srt.trimmed().isEmpty())
    srt = EngineBridge::latestCaptions();
  if (srt.trimmed().isEmpty()) {
    m_side->setCaptionsText(QString());
    m_side->setCaptionsError(m_captionsJobId.isEmpty()
                                 ? QString()
                                 : QStringLiteral("Este job no tiene SRT."));
    if (m_preview)
      m_preview->setSubtitleFile(QString());
    return;
  }
  m_side->setCaptionsText(srt);
  applyCaptionsPreview(srt);
}

void MainWindow::applyCaptionsPreview(const QString &srtBody) {
  if (!m_preview)
    return;
  if (srtBody.trimmed().isEmpty()) {
    m_preview->setSubtitleFile(QString());
    return;
  }
  const QString tmpPath =
      EngineBridge::dataRoot() + QStringLiteral("/tmp/preview_captions.srt");
  QDir().mkpath(QFileInfo(tmpPath).absolutePath());
  QFile f(tmpPath);
  if (f.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
    f.write(srtBody.toUtf8());
    f.close();
    m_preview->setSubtitleFile(tmpPath);
  }
}

void MainWindow::applyLookPreview() {
  if (m_preview)
    m_preview->setVideoEq(m_lookBrightness, m_lookContrast, m_lookSaturation);
}

void MainWindow::onTtfpsUpdated(double seconds) {
  if (m_studioStatus)
    m_studioStatus->setTtfps(seconds);
}

void MainWindow::onOpenInEditor(const QString &path, const QString &srtPath,
                                const QString &jobId, const QString &preset) {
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
  showModule(2);
  m_dirty = true;
  m_savedOnce = false;
}

void MainWindow::onPackReady(const QString &path) {
  if (path.isEmpty() || !m_preview)
    return;
  loadPreview(path);
  setPreviewEmptyVisible(false);
}

void MainWindow::onUndo() {
  if (m_timeline)
    m_timeline->undo();
  updateUndoRedoActions();
}

void MainWindow::onRedo() {
  if (m_timeline)
    m_timeline->redo();
  updateUndoRedoActions();
}

void MainWindow::updateUndoRedoActions() {
  const bool hasTimeline = m_timeline != nullptr;
  if (m_actUndo)
    m_actUndo->setEnabled(hasTimeline && m_timeline->canUndo());
  if (m_actRedo)
    m_actRedo->setEnabled(hasTimeline && m_timeline->canRedo());
}

static QString findSetupSidecarsScript() {
  const QString appDir = QCoreApplication::applicationDirPath();
  const QStringList candidates = {
      QDir(appDir).absoluteFilePath(QStringLiteral("../scripts/setup-sidecars.sh")),
      QDir(appDir).absoluteFilePath(QStringLiteral("../../scripts/setup-sidecars.sh")),
      QDir(appDir).absoluteFilePath(QStringLiteral("../../../scripts/setup-sidecars.sh")),
      QStringLiteral("apps/linux-studio/scripts/setup-sidecars.sh"),
  };
  for (const QString &c : candidates) {
    if (QFileInfo::exists(c))
      return QFileInfo(c).absoluteFilePath();
  }
  return {};
}

void MainWindow::onDoctor() {
  const QJsonObject o = QJsonDocument::fromJson(EngineBridge::doctorJson().toUtf8()).object();
  const auto yn = [](bool v) { return v ? QStringLiteral("correcto") : QStringLiteral("falta"); };
  QMessageBox box(this);
  box.setWindowTitle(QStringLiteral("Doctor"));
  box.setText(QStringLiteral(
      "FFmpeg: %1\nFFprobe: %2\nWhisper: %3\nOpenCV/cara: %4\nMúsica: %5\n"
      "bed.mp3: %6\nCodificador: %7\nDatos: %8\nRegistros: %9")
                  .arg(yn(o.value(QStringLiteral("ffmpeg")).toBool()),
                       yn(o.value(QStringLiteral("ffprobe")).toBool()),
                       yn(o.value(QStringLiteral("whisper")).toBool()),
                       yn(o.value(QStringLiteral("face")).toBool()),
                       yn(o.value(QStringLiteral("music")).toBool()),
                       yn(o.value(QStringLiteral("bed_mp3")).toBool()),
                       o.value(QStringLiteral("encoder")).toString(),
                       o.value(QStringLiteral("data_root")).toString(),
                       o.value(QStringLiteral("state_dir")).toString()));
  auto *installBtn = box.addButton(QStringLiteral("Instalar sidecars"), QMessageBox::AcceptRole);
  auto *openBtn = box.addButton(QStringLiteral("Abrir carpeta de datos"), QMessageBox::ActionRole);
  box.addButton(QStringLiteral("Cerrar"), QMessageBox::RejectRole);
  box.exec();
  if (box.clickedButton() == installBtn) {
    loadSidecarsAsync();
  } else if (box.clickedButton() == openBtn) {
    QDesktopServices::openUrl(
        QUrl::fromLocalFile(o.value(QStringLiteral("data_root")).toString()));
  }
}

void MainWindow::onFirstRun() {
  const QJsonObject o = QJsonDocument::fromJson(EngineBridge::doctorJson().toUtf8()).object();
  const bool ready = o.value(QStringLiteral("whisper")).toBool();
  if (ready) {
    QSettings().setValue(QStringLiteral("onboarding/done"), true);
    return;
  }
  const auto yn = [](bool v) { return v ? QStringLiteral("correcto") : QStringLiteral("falta"); };
  QMessageBox box(this);
  box.setWindowTitle(QStringLiteral("Configuración inicial"));
  box.setText(QStringLiteral(
      "Para Automatizar con subtítulos hace falta Whisper (faster-whisper). "
      "Cara y música son opcionales."));
  box.setInformativeText(
      QStringLiteral("Whisper: %1\nOpenCV: %2\nMúsica: %3\n\n¿Instalar sidecars ahora?")
          .arg(yn(o.value(QStringLiteral("whisper")).toBool()),
               yn(o.value(QStringLiteral("face")).toBool()),
               yn(o.value(QStringLiteral("music")).toBool())));
  auto *installBtn = box.addButton(QStringLiteral("Instalar sidecars"), QMessageBox::AcceptRole);
  box.addButton(QStringLiteral("Ver doctor"), QMessageBox::ActionRole);
  auto *laterBtn = box.addButton(QStringLiteral("Más tarde"), QMessageBox::RejectRole);
  box.exec();
  if (box.clickedButton() == installBtn) {
    loadSidecarsAsync();
    return;
  }
  if (box.clickedButton() == laterBtn) {
    QSettings().setValue(QStringLiteral("onboarding/done"), true);
    return;
  }
  if (box.buttonRole(box.clickedButton()) == QMessageBox::ActionRole)
    onDoctor();
}

void MainWindow::onMixChanged(double voice) {
  if (m_preview)
    m_preview->setVolume(voice);
}

void MainWindow::onCanvasSelection(const QString &id) {
  QString text;
  QRectF rect;
  if (m_canvas) {
    for (const CanvasElement &el : m_canvas->elements()) {
      if (el.id == id) {
        text = el.text;
        rect = el.rect;
        break;
      }
    }
  }
  m_inspector->setTarget(id, QStringLiteral("text"), text, rect);
  if (!id.isEmpty())
    showModule(1);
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
  m_dirty = true;
  m_savedOnce = false;
  syncChrome();
}

void MainWindow::setPreviewEmptyVisible(bool on) {
  if (m_previewHost)
    m_previewHost->setEmptyVisible(on);
}

void MainWindow::loadPreview(const QString &path, bool /*preserveTransport*/) {
  if (path.isEmpty() || !m_preview || path == m_previewPath)
    return;
  m_previewPath = path;
  m_preview->loadFile(path);
  applyLookPreview();
  if (m_side)
    applyCaptionsPreview(m_side->captionsText());
  setPreviewEmptyVisible(false);
  if (m_transport)
    m_transport->setFileCaption(QFileInfo(path).fileName());
}

void MainWindow::applyDefaultLayout() {
  if (!m_centerSplit || !m_verticalSplit)
    return;
  const QList<int> center = {vs::theme::catalogDefault, 800, vs::theme::inspectorDefault};
  m_centerSplit->setSizes(center);
  const int totalH = qMax(600, height() - 40);
  m_verticalSplit->setSizes({totalH - vs::theme::timelineDefault, vs::theme::timelineDefault});
}

void MainWindow::restoreUiLayout(const QJsonObject &ui) {
  if (!m_centerSplit || !m_verticalSplit || ui.isEmpty())
    return;
  const int cat =
      qBound(vs::theme::catalogMin, ui.value(QStringLiteral("catalog")).toInt(vs::theme::catalogDefault),
             vs::theme::catalogMax);
  const int insp = qBound(vs::theme::inspectorMin,
                          ui.value(QStringLiteral("inspector")).toInt(vs::theme::inspectorDefault),
                          vs::theme::inspectorMax);
  const int tl = qBound(vs::theme::timelineMin,
                        ui.value(QStringLiteral("timeline")).toInt(vs::theme::timelineDefault),
                        vs::theme::timelineMax);
  const int mid = qMax(400, width() - cat - insp - vs::theme::railWidth);
  m_centerSplit->setSizes({cat, mid, insp});
  const int totalH = qMax(400, height() - 40);
  m_verticalSplit->setSizes({totalH - tl, tl});
}

QJsonObject MainWindow::uiLayoutJson() const {
  QJsonObject ui;
  if (m_centerSplit && m_centerSplit->count() >= 3) {
    const QList<int> s = m_centerSplit->sizes();
    ui.insert(QStringLiteral("catalog"), s[0]);
    ui.insert(QStringLiteral("inspector"), s[2]);
  }
  if (m_verticalSplit && m_verticalSplit->count() >= 2) {
    const QList<int> s = m_verticalSplit->sizes();
    ui.insert(QStringLiteral("timeline"), s[1]);
  }
  return ui;
}

void MainWindow::onLayoutChanged() { persistSplitters(); }

void MainWindow::closeEvent(QCloseEvent *event) {
  if (m_dirty && !m_savedOnce) {
    QMessageBox box(this);
    box.setWindowTitle(QStringLiteral("Salir"));
    box.setText(QStringLiteral("Hay cambios sin guardar."));
    auto *saveBtn = box.addButton(QStringLiteral("Guardar"), QMessageBox::AcceptRole);
    auto *discardBtn = box.addButton(QStringLiteral("Descartar"), QMessageBox::DestructiveRole);
    auto *cancelBtn = box.addButton(QStringLiteral("Cancelar"), QMessageBox::RejectRole);
    box.setDefaultButton(qobject_cast<QPushButton *>(saveBtn));
    box.exec();
    if (box.clickedButton() == cancelBtn) {
      event->ignore();
      return;
    }
    if (box.clickedButton() == saveBtn) {
      onSave();
      if (m_dirty) {
        event->ignore();
        return;
      }
    }
    Q_UNUSED(discardBtn);
  }
  persistSplitters();
  QMainWindow::closeEvent(event);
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
    QMessageBox::warning(
        this, QStringLiteral("Espacio"),
        QStringLiteral("Puede no haber espacio suficiente para proxies "
                       "(estimado %1 MB, libre %2 MB).")
            .arg(need / (1024 * 1024))
            .arg(free / (1024 * 1024)));
  }

  QString lastId;
  for (const QString &f : files) {
    const QString imported = EngineBridge::importFile(f, false);
    if (imported.isEmpty()) {
      QMessageBox::warning(this, QStringLiteral("Importar"), EngineBridge::lastError());
      continue;
    }
    const QJsonObject o = QJsonDocument::fromJson(imported.toUtf8()).object();
    const QString id = o.value(QStringLiteral("id")).toString();
    if (!id.isEmpty())
      lastId = id;
  }
  refreshAssets();
  updateStatus();
  m_dirty = true;
  m_savedOnce = false;
  if (!lastId.isEmpty()) {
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
  showModule(0);
}

void MainWindow::refreshAssets() {
  if (m_mediaLibrary)
    m_mediaLibrary->setProxyPendingCount(EngineBridge::proxyPendingCount());
  if (m_mediaLibrary)
    m_mediaLibrary->refreshAssets();
}

void MainWindow::onAssetActivated(const QString &id) {
  if (id.isEmpty() || !m_preview)
    return;
  lockPreview(false);
  m_followingTimeline = false;
  if (m_previewHost)
    m_previewHost->setGapVisible(false);
  QString name = id;
  for (const QJsonValue &v :
       QJsonDocument::fromJson(EngineBridge::listAssetsJson().toUtf8()).array()) {
    const QJsonObject o = v.toObject();
    if (o.value(QStringLiteral("id")).toString() == id) {
      name = o.value(QStringLiteral("original_name")).toString();
      break;
    }
  }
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
  const QString json = EngineBridge::listAssetsJson();
  QString label = id;
  QString masterPath = previewPath;
  for (const QJsonValue &v : QJsonDocument::fromJson(json.toUtf8()).array()) {
    const QJsonObject o = v.toObject();
    if (o.value(QStringLiteral("id")).toString() == id) {
      label = o.value(QStringLiteral("original_name")).toString();
      const QString mp = o.value(QStringLiteral("master_path")).toString();
      if (!mp.isEmpty())
        masterPath = mp;
      break;
    }
  }
  addPathToTimeline(previewPath, label, masterPath);
}

void MainWindow::addPathToTimeline(const QString &previewPath, const QString &label,
                                   const QString &masterPath, double startTime) {
  if (previewPath.isEmpty() || !m_preview || !m_timeline)
    return;
  loadPreview(previewPath);
  const QString vidId = QUuid::createUuid().toString(QUuid::WithoutBraces);
  const QString audId = QUuid::createUuid().toString(QUuid::WithoutBraces);
  const QString master = masterPath.isEmpty() ? previewPath : masterPath;
  const bool isAudio = previewPath.endsWith(QStringLiteral(".m4a"), Qt::CaseInsensitive) ||
                       previewPath.endsWith(QStringLiteral(".mp3"), Qt::CaseInsensitive) ||
                       previewPath.endsWith(QStringLiteral(".wav"), Qt::CaseInsensitive);
  TimelineClip c;
  c.id = vidId;
  c.label = label.isEmpty() ? QFileInfo(previewPath).fileName() : label;
  c.path = previewPath;
  c.masterPath = master;
  c.sourceIn = 0;
  c.track = isAudio ? 2 : 0;
  c.start = startTime >= 0.0 ? startTime : m_timeline->playhead();
  const bool placeholderDur = !(m_preview->duration() > 0);
  c.duration = placeholderDur ? 10.0 : m_preview->duration();
  auto clips = m_timeline->clips();
  if (!isAudio) {
    TimelineClip audio;
    audio.id = audId;
    audio.label = c.label + QStringLiteral(" (audio)");
    audio.path = previewPath;
    audio.masterPath = master;
    audio.sourceIn = 0;
    audio.track = 2;
    audio.start = c.start;
    audio.duration = c.duration;
    audio.linkedId = c.id;
    c.linkedId = audio.id;
    clips.push_back(c);
    clips.push_back(audio);
  } else {
    clips.push_back(c);
  }
  m_timeline->setClips(clips);
  applyClipThumb(previewPath);
  m_pendingDurationIds.clear();
  if (placeholderDur) {
    m_pendingDurationIds.append(c.id);
    if (!isAudio)
      m_pendingDurationIds.append(audId);
  }
  setPreviewEmptyVisible(false);
  m_dirty = true;
  m_savedOnce = false;
  followTimelinePreview();
}

void MainWindow::onTimelinePlayhead(double /*s*/) {
  if (m_updatingPlayheadFromPreview)
    return;
  followTimelinePreview();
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
  if (m_followingTimeline && m_timeline &&
      m_timeline->playheadInGap(m_timeline->playhead())) {
    const double next = m_timeline->nextClipStart(m_timeline->playhead());
    if (next >= 0.0) {
      m_timeline->setPlayhead(next + 1e-3);
      followTimelinePreview();
      if (m_preview)
        m_preview->setPaused(false);
      return;
    }
  }
  if (m_preview)
    m_preview->togglePause();
}

void MainWindow::onSkipBack() { skipTimeline(-5.0); }

void MainWindow::onSkipForward() { skipTimeline(5.0); }

void MainWindow::updatePlayIcon(bool playing) {
  if (!m_playBtn)
    return;
  m_playBtn->setIconResource(playing ? QStringLiteral(":/icons/pause.svg")
                                       : QStringLiteral(":/icons/play.svg"));
}

void MainWindow::pollProxies() {
  refreshAssets();
  updateStatus();
  if (m_automate)
    m_automate->refreshJobs();
  if (m_previewLocked || m_exportBusy || m_followingTimeline ||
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
  if (m_scrubbing || !m_preview)
    return;
  const double dur = m_preview->duration();
  if (dur > 0 && m_scrub) {
    const int v = static_cast<int>((s / dur) * 1000.0);
    if (v != m_scrub->value())
      m_scrub->setValue(v);
  }
  if (m_followingTimeline && m_timeline) {
    const TimelineClip *c = m_timeline->clipAtTime(m_timeline->playhead(), 0);
    if (!c)
      c = m_timeline->clipAtTime(m_timeline->playhead(), 2);
    if (c) {
      if (s >= c->sourceIn + c->duration - 0.05) {
        const double endT = c->start + c->duration;
        const double next = m_timeline->nextClipStart(c->start, c->track);
        m_updatingPlayheadFromPreview = true;
        if (next >= 0.0 && !m_preview->paused()) {
          m_timeline->setPlayhead(next + 1e-3);
          m_updatingPlayheadFromPreview = false;
          followTimelinePreview();
          m_preview->setPaused(false);
          updateTransportClocks();
          return;
        }
        m_timeline->setPlayhead(endT);
        m_updatingPlayheadFromPreview = false;
        if (m_preview)
          m_preview->setPaused(true);
        followTimelinePreview();
        updateTransportClocks();
        return;
      }
      const double tl = c->start + (s - c->sourceIn);
      m_updatingPlayheadFromPreview = true;
      m_timeline->setPlayhead(qBound(c->start, tl, c->start + c->duration));
      m_updatingPlayheadFromPreview = false;
    }
  }
  if (int(s) == int(m_lastShownPos) && int(dur) == int(m_lastShownDur))
    return;
  m_lastShownPos = s;
  m_lastShownDur = dur;
  updateTransportClocks();
}

void MainWindow::onDuration(double s) {
  if (m_pendingSourceSeek >= 0.0 && m_preview) {
    m_preview->seek(m_pendingSourceSeek);
    m_pendingSourceSeek = -1.0;
  }
  updateTransportClocks();
  if (s <= 0.5 || !m_timeline || m_pendingDurationIds.isEmpty())
    return;
  auto clips = m_timeline->clips();
  bool changed = false;
  for (TimelineClip &c : clips) {
    if (m_pendingDurationIds.contains(c.id) && qAbs(c.duration - 10.0) < 0.05) {
      c.duration = s;
      changed = true;
    }
  }
  if (changed)
    m_timeline->setClips(clips);
  m_pendingDurationIds.clear();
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
  QJsonArray clips;
  if (m_timeline) {
    for (const TimelineClip &c : m_timeline->clips()) {
      QJsonObject o;
      o.insert(QStringLiteral("id"), c.id);
      o.insert(QStringLiteral("label"), c.label);
      o.insert(QStringLiteral("path"), c.path);
      o.insert(QStringLiteral("masterPath"), c.masterPath.isEmpty() ? c.path : c.masterPath);
      o.insert(QStringLiteral("timelineStart"), c.start);
      o.insert(QStringLiteral("sourceIn"), c.sourceIn);
      o.insert(QStringLiteral("track"), c.track);
      o.insert(QStringLiteral("start"), c.start);
      o.insert(QStringLiteral("duration"), c.duration);
      if (!c.linkedId.isEmpty())
        o.insert(QStringLiteral("linkedId"), c.linkedId);
      if (!c.effects.isEmpty()) {
        QJsonArray fx;
        for (const QString &e : c.effects)
          fx.append(e);
        o.insert(QStringLiteral("effects"), fx);
      }
      clips.append(o);
    }
  }
  QJsonArray trackArr;
  if (m_timeline) {
    for (const TimelineTrack &tr : m_timeline->tracks()) {
      QJsonObject o;
      o.insert(QStringLiteral("id"), tr.id);
      o.insert(QStringLiteral("type"), tr.type);
      o.insert(QStringLiteral("muted"), tr.muted);
      o.insert(QStringLiteral("locked"), tr.locked);
      trackArr.append(o);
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
  root.insert(QStringLiteral("tracks"), trackArr);
  root.insert(QStringLiteral("canvas"), els);
  root.insert(QStringLiteral("captions"), m_side ? m_side->captionsText() : QString());
  if (m_side) {
    QJsonObject mix;
    mix.insert(QStringLiteral("voice"), m_side->voiceMix());
    mix.insert(QStringLiteral("music"), 0);
    root.insert(QStringLiteral("mix"), mix);
  }
  QJsonObject look;
  look.insert(QStringLiteral("brightness"), m_lookBrightness);
  look.insert(QStringLiteral("contrast"), m_lookContrast);
  look.insert(QStringLiteral("saturation"), m_lookSaturation);
  QJsonObject composition;
  composition.insert(QStringLiteral("look"), look);
  root.insert(QStringLiteral("composition"), composition);
  root.insert(QStringLiteral("ui"), uiLayoutJson());
  return QString::fromUtf8(QJsonDocument(root).toJson(QJsonDocument::Compact));
}

void MainWindow::restoreTimeline(const QString &json) {
  if (json.trimmed().isEmpty() || json.trimmed() == QLatin1String("{}")) {
    resetEditState();
    return;
  }
  const QJsonObject root = QJsonDocument::fromJson(json.toUtf8()).object();
  QVector<TimelineTrack> tracks;
  for (const QJsonValue &v : root.value(QStringLiteral("tracks")).toArray()) {
    const QJsonObject o = v.toObject();
    TimelineTrack tr;
    tr.id = o.value(QStringLiteral("id")).toInt(tracks.size());
    tr.type = o.value(QStringLiteral("type")).toString(QStringLiteral("video"));
    tr.muted = o.value(QStringLiteral("muted")).toBool(false);
    tr.locked = o.value(QStringLiteral("locked")).toBool(false);
    tracks.push_back(tr);
  }
  QVector<TimelineClip> clips;
  for (const QJsonValue &v : root.value(QStringLiteral("clips")).toArray()) {
    const QJsonObject o = v.toObject();
    TimelineClip c;
    c.id = o.value(QStringLiteral("id")).toString();
    c.label = o.value(QStringLiteral("label")).toString();
    c.path = o.value(QStringLiteral("path")).toString();
    c.masterPath = o.value(QStringLiteral("masterPath")).toString();
    if (c.masterPath.isEmpty())
      c.masterPath = c.path;
    c.track = o.value(QStringLiteral("track")).toInt();
    if (c.track != 0 && c.track != 2)
      continue;
    if (o.contains(QStringLiteral("timelineStart"))) {
      c.start = o.value(QStringLiteral("timelineStart")).toDouble();
      c.sourceIn = o.value(QStringLiteral("sourceIn")).toDouble();
    } else if (o.contains(QStringLiteral("sourceIn"))) {
      c.start = o.value(QStringLiteral("start")).toDouble();
      c.sourceIn = o.value(QStringLiteral("sourceIn")).toDouble();
    } else {
      c.sourceIn = o.value(QStringLiteral("start")).toDouble();
      c.start = 0;
    }
    c.duration = o.value(QStringLiteral("duration")).toDouble();
    c.linkedId = o.value(QStringLiteral("linkedId")).toString();
    for (const QJsonValue &ev : o.value(QStringLiteral("effects")).toArray())
      c.effects.append(ev.toString());
    clips.push_back(c);
  }
  const QJsonObject look =
      root.value(QStringLiteral("composition")).toObject().value(QStringLiteral("look")).toObject();
  if (!look.isEmpty()) {
    m_lookBrightness = look.value(QStringLiteral("brightness")).toDouble(0.0);
    m_lookContrast = look.value(QStringLiteral("contrast")).toDouble(1.0);
    m_lookSaturation = look.value(QStringLiteral("saturation")).toDouble(1.0);
    if (m_inspector)
      m_inspector->setLook(m_lookBrightness, m_lookContrast, m_lookSaturation);
  }
  if (m_timeline) {
    if (!tracks.isEmpty())
      m_timeline->setTracks(tracks);
    if (!clips.isEmpty())
      m_timeline->setClips(clips);
    m_timeline->clearEditHistory();
  }
  restoreUiLayout(root.value(QStringLiteral("ui")).toObject());
  QVector<CanvasElement> els;
  for (const QJsonValue &v : root.value(QStringLiteral("canvas")).toArray()) {
    const QJsonObject o = v.toObject();
    CanvasElement el;
    el.id = o.value(QStringLiteral("id")).toString();
    el.kind = o.value(QStringLiteral("kind")).toString();
    if (el.kind != QLatin1String("text") && el.kind != QLatin1String("title"))
      continue;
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
  if (m_timeline) {
    for (const TimelineClip &c : m_timeline->clips())
      applyClipThumb(c.path);
  }
  followTimelinePreview();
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
  m_previewPath.clear();
  m_workPreviewPath.clear();
  m_previewLocked = false;
  if (m_timeline) {
    m_timeline->setClips({});
    m_timeline->setTracks({});
    m_timeline->setPlayhead(0);
    m_timeline->clearEditHistory();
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
  if (m_previewHost) {
    m_previewHost->setGapVisible(false);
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

void MainWindow::followTimelinePreview() {
  if (!m_timeline || !m_preview)
    return;
  if (m_timeline->clips().isEmpty()) {
    m_followingTimeline = false;
    if (m_previewHost)
      m_previewHost->setGapVisible(false);
    setPreviewEmptyVisible(true);
    if (m_transport) {
      m_transport->setProxyBadge(QString());
      m_transport->setCutClock(QString());
    }
    return;
  }
  m_followingTimeline = true;
  const double t = m_timeline->playhead();
  const TimelineClip *c = m_timeline->clipAtTime(t, 0);
  if (!c)
    c = m_timeline->clipAtTime(t, 2);
  const bool gap = c == nullptr;
  if (m_previewHost)
    m_previewHost->setGapVisible(gap);
  setPreviewEmptyVisible(false);
  if (gap) {
    if (m_preview)
      m_preview->setPaused(true);
    updateTransportClocks();
    return;
  }
  const QString path = c->path;
  const double src = m_timeline->mappedSourceTime(t, c->track);
  if (path != m_previewPath) {
    m_pendingSourceSeek = src;
    loadPreview(path);
  } else if (qAbs(m_preview->position() - src) > 0.12) {
    m_preview->seek(src);
  }
  if (m_transport)
    m_transport->setProxyBadge(path.contains(QStringLiteral("/proxies/"))
                                   ? QStringLiteral("Proxy")
                                   : QString());
  updateTransportClocks();
}

void MainWindow::skipTimeline(double seconds) {
  if (!m_timeline)
    return;
  m_followingTimeline = true;
  double t = m_timeline->playhead() + seconds;
  if (t < 0.0)
    t = 0.0;
  if (seconds == 0.0 && m_timeline->playheadInGap(m_timeline->playhead())) {
    const double next = m_timeline->nextClipStart(m_timeline->playhead());
    if (next >= 0.0)
      t = next + 1e-3;
  }
  m_timeline->setPlayhead(t);
  followTimelinePreview();
}

void MainWindow::loadSidecarsAsync() {
  const QString script = findSetupSidecarsScript();
  if (script.isEmpty()) {
    QMessageBox::warning(this, QStringLiteral("Sidecars"),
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

void MainWindow::onAbout() {
  QMessageBox::about(
      this, QStringLiteral("Acerca de Video Studio"),
      QStringLiteral("Video Studio %1\n\nEditor nativo Qt 6 + Rust.\n"
                     "Vista previa: un archivo en libmpv (el clip bajo el cabezal).\n"
                     "Exportación: concat de la pista de vídeo, look, títulos y SRT opcional.\n"
                     "Los huecos de la línea de tiempo no se exportan.")
          .arg(EngineBridge::version()));
}

void MainWindow::persistSplitters() {
  QSettings settings;
  if (m_centerSplit)
    settings.setValue(QStringLiteral("ui/center"), m_centerSplit->saveState());
  if (m_verticalSplit)
    settings.setValue(QStringLiteral("ui/vertical"), m_verticalSplit->saveState());
}

void MainWindow::updateTransportClocks() {
  if (!m_transport)
    return;
  const double srcPos = m_preview ? m_preview->position() : 0.0;
  const double srcDur = m_preview ? m_preview->duration() : 0.0;
  m_transport->setSourceClock(
      QStringLiteral("Fuente %1 / %2").arg(fmtClock(srcPos), fmtClock(srcDur)));
  if (m_timeline && m_followingTimeline) {
    m_transport->setCutClock(
        QStringLiteral("Corte %1 / %2")
            .arg(fmtClock(m_timeline->concatTimeAt(m_timeline->playhead())),
                 fmtClock(m_timeline->concatDuration())));
  } else {
    m_transport->setCutClock(QString());
  }
}

void MainWindow::applyClipThumb(const QString &mediaPath) {
  if (!m_timeline || mediaPath.isEmpty())
    return;
  for (const QJsonValue &v :
       QJsonDocument::fromJson(EngineBridge::listAssetsJson().toUtf8()).array()) {
    const QJsonObject o = v.toObject();
    const QString thumb = o.value(QStringLiteral("thumb_path")).toString();
    const QString master = o.value(QStringLiteral("master_path")).toString();
    const QString proxy = o.value(QStringLiteral("proxy_path")).toString();
    if (mediaPath != master && mediaPath != proxy && mediaPath != o.value(QStringLiteral("path")).toString())
      continue;
    if (!thumb.isEmpty() && QFileInfo::exists(thumb))
      m_timeline->setClipThumb(mediaPath, QPixmap(thumb));
    return;
  }
}
