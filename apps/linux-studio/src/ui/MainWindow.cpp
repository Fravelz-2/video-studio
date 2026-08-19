#include "ui/MainWindow.h"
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
#include "ui/RailButton.h"
#include "ui/IconButton.h"
#include "ui/IconHelper.h"
#include "ui/Theme.h"
#include "engine/EngineBridge.h"
#include "preview/MpvWidget.h"
#include "ui/ProjectSession.h"

#include <QApplication>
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

namespace {

enum RailPage : int {
  RailMedios = 0,
  RailTextos = 1,
  RailEfectos = 2,
  RailGrabar = 3,
  RailAuto = 4,
};

} // namespace

QWidget *MainWindow::wrapRegion(QWidget *inner) {
  auto *frame = new QFrame(this);
  frame->setObjectName(QStringLiteral("StudioRegion"));
  auto *lay = new QVBoxLayout(frame);
  lay->setContentsMargins(vs::theme::regionPad, vs::theme::regionPad, vs::theme::regionPad,
                          vs::theme::regionPad);
  lay->setSpacing(0);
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
      {QStringLiteral(":/icons/type.svg"), QStringLiteral("Textos"),
       QStringLiteral("Títulos y subtítulos")},
      {QStringLiteral(":/icons/blend.svg"), QStringLiteral("Efectos"),
       QStringLiteral("Transiciones y animaciones")},
      {QStringLiteral(":/icons/monitor-play.svg"), QStringLiteral("Grabar"),
       QStringLiteral("Grabar pantalla")},
      {QStringLiteral(":/icons/bot.svg"), QStringLiteral("Auto"),
       QStringLiteral("Automatizar")},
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
  m_verticalSplit = new QSplitter(Qt::Vertical, mainCol);
  m_verticalSplit->setHandleWidth(vs::theme::regionGap);
  m_verticalSplit->setChildrenCollapsible(false);

  m_centerSplit = new QSplitter(Qt::Horizontal, m_verticalSplit);
  m_centerSplit->setHandleWidth(vs::theme::regionGap);
  m_centerSplit->setChildrenCollapsible(false);
  auto *split = m_centerSplit;

  auto *mediaInner = new MediaLibraryPanel;
  m_mediaLibrary = mediaInner;
  connect(m_mediaLibrary, &MediaLibraryPanel::importRequested, this, &MainWindow::onImport);
  connect(m_mediaLibrary, &MediaLibraryPanel::importPaths, this, &MainWindow::importPaths);
  connect(m_mediaLibrary, &MediaLibraryPanel::assetSelected, this, &MainWindow::onAssetActivated);
  connect(m_mediaLibrary, &MediaLibraryPanel::assetDoubleClicked, this,
          &MainWindow::onAssetDoubleClicked);

  auto *previewInner = new QWidget;
  auto *prevLay = new QVBoxLayout(previewInner);
  prevLay->setContentsMargins(0, 0, 0, 0);
  prevLay->setSpacing(0);
  m_previewHost = new PreviewHost(previewInner);
  m_preview = m_previewHost->player();
  m_canvas = m_previewHost->overlay();
  m_previewHost->setEmptyText(
      QStringLiteral("Sin clip"),
      QStringLiteral("Importa un vídeo, suéltalo aquí o abre un resultado de Auto (tecla 5)."));
  m_previewHost->setEmptyVisible(true);
  if (!m_preview->error().isEmpty()) {
    m_previewHost->setEmptyText(m_preview->error(),
                                QStringLiteral("Comprueba DISPLAY o Wayland."));
  }
  m_transport = new TransportBar(previewInner);
  m_transport->setPreviewModeSequence(false);
  m_previewSequenceMode = false;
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
  m_capture = new CapturePanel(m_leftStack);
  m_leftStack->addWidget(mediaInner);
  m_leftStack->addWidget(m_side);
  m_leftStack->addWidget(m_motion);
  m_leftStack->addWidget(m_capture);
  m_leftStack->addWidget(m_automate);
  m_mediaPanel = wrapRegion(m_leftStack);
  split->addWidget(m_mediaPanel);
  split->addWidget(wrapRegion(previewInner));
  split->setStretchFactor(1, 1);

  m_inspector = new InspectorPanel;
  m_rightPanel = wrapRegion(m_inspector);
  split->addWidget(m_rightPanel);
  showModule(RailMedios);

  m_verticalSplit->addWidget(m_centerSplit);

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
    b->setAutoRaise(true);
    return b;
  };
  m_toolSelect = makeTool(QStringLiteral(":/icons/mouse-pointer.svg"),
                          QStringLiteral("Seleccionar (V)"));
  m_toolRazor = makeTool(QStringLiteral(":/icons/scissors.svg"),
                         QStringLiteral("Cuchilla (B)"));
  m_toolSelect->setProperty("active", true);
  m_toolSelect->setChecked(true);
  m_toolSnap = makeTool(QStringLiteral(":/icons/magnet.svg"),
                        QStringLiteral("Ajustar a rejilla, cabezal y bordes"));
  m_toolSnap->setChecked(true);
  m_toolSnap->setProperty("active", true);
  m_toolMarker = makeTool(QStringLiteral(":/icons/bookmark.svg"),
                          QStringLiteral("Añadir marcador (M)"));
  m_toolMarker->setCheckable(false);
  auto *zoomIn = new IconButton(QStringLiteral(":/icons/plus.svg"), tlWrap);
  auto *zoomOut = new IconButton(QStringLiteral(":/icons/minus.svg"), tlWrap);
  zoomIn->setObjectName(QStringLiteral("ToolToggle"));
  zoomOut->setObjectName(QStringLiteral("ToolToggle"));
  zoomIn->setFixedSize(32, 32);
  zoomOut->setFixedSize(32, 32);
  zoomIn->setToolTip(QStringLiteral("Acercar (Ctrl+rueda)"));
  zoomOut->setToolTip(QStringLiteral("Alejar (Ctrl+rueda)"));
  auto *addAtHead = new QPushButton(QStringLiteral("Añadir en el cabezal"), tlWrap);
  addAtHead->setToolTip(QStringLiteral("Añade el recurso seleccionado en el cabezal"));
  addAtHead->setCursor(Qt::PointingHandCursor);
  auto *addVideoTrackBtn = new QPushButton(QStringLiteral("+ Vídeo"), tlWrap);
  addVideoTrackBtn->setToolTip(QStringLiteral("Añade una pista de vídeo (máx. 6)"));
  addVideoTrackBtn->setCursor(Qt::PointingHandCursor);
  auto *addAudioTrackBtn = new QPushButton(QStringLiteral("+ Audio"), tlWrap);
  addAudioTrackBtn->setToolTip(QStringLiteral("Añade una pista de audio (máx. 6)"));
  addAudioTrackBtn->setCursor(Qt::PointingHandCursor);
  m_markerGo = new QToolButton(tlWrap);
  m_markerGo->setObjectName(QStringLiteral("ToolToggle"));
  m_markerGo->setText(QStringLiteral("Ir a…"));
  m_markerGo->setToolTip(QStringLiteral("Saltar a un marcador"));
  m_markerGo->setPopupMode(QToolButton::InstantPopup);
  m_markerGo->setMenu(new QMenu(m_markerGo));
  m_markerGo->setCursor(Qt::PointingHandCursor);
  tlTools->addWidget(m_toolSelect);
  tlTools->addWidget(m_toolRazor);
  tlTools->addWidget(m_toolSnap);
  tlTools->addWidget(m_toolMarker);
  tlTools->addWidget(m_markerGo);
  tlTools->addWidget(addAtHead);
  tlTools->addWidget(addVideoTrackBtn);
  tlTools->addWidget(addAudioTrackBtn);
  tlTools->addStretch();
  tlTools->addWidget(zoomOut);
  tlTools->addWidget(zoomIn);
  auto *rangeRow = new QHBoxLayout();
  rangeRow->setSpacing(8);
  m_timeline = new TimelineWidget(tlWrap);
  m_timeline->setMinimumHeight(m_timeline->preferredHeight());
  m_timeline->setEmptyHint(
      QStringLiteral("Importa un vídeo en Medios o abre un resultado de Auto.\nSuelta un recurso de la biblioteca."));
  m_rangeStrip = new TimelineRangeStrip(m_timeline, tlWrap);
  m_createRangeBtn = new QPushButton(QStringLiteral("Crear rango"), tlWrap);
  m_createRangeBtn->setCursor(Qt::PointingHandCursor);
  m_createRangeBtn->setToolTip(
      QStringLiteral("Añade un rango de exportación desde el cabezal (ajusta los extremos después)"));
  m_clearRangeBtn = new QPushButton(QStringLiteral("Limpiar rango"), tlWrap);
  m_clearRangeBtn->setEnabled(false);
  m_clearRangeBtn->setCursor(Qt::PointingHandCursor);
  m_clearRangeBtn->setToolTip(QStringLiteral("Quita la selección de exportación"));
  m_exportClipBtn = new QPushButton(QStringLiteral("Exportar clip"), tlWrap);
  m_exportClipBtn->setObjectName(QStringLiteral("AccentButton"));
  m_exportClipBtn->setEnabled(false);
  m_exportClipBtn->setCursor(Qt::PointingHandCursor);
  m_exportClipBtn->setToolTip(
      QStringLiteral("Exporta solo el tramo marcado (también I / O en el cabezal)"));
  auto *minSpanLabel = new QLabel(QStringLiteral("Duración mín.:"), tlWrap);
  minSpanLabel->setObjectName(QStringLiteral("MutedLabel"));
  m_minSpanSpin = new QDoubleSpinBox(tlWrap);
  m_minSpanSpin->setRange(0.5, 300.0);
  m_minSpanSpin->setDecimals(1);
  m_minSpanSpin->setSingleStep(0.5);
  m_minSpanSpin->setSuffix(QStringLiteral(" s"));
  m_minSpanSpin->setValue(10.0);
  m_minSpanSpin->setToolTip(
      QStringLiteral("Duración mínima del timeline cuando no hay clips (editable, default 10 s)"));
  m_minSpanSpin->setFixedWidth(88);
  rangeRow->addWidget(minSpanLabel);
  rangeRow->addWidget(m_minSpanSpin);
  rangeRow->addWidget(m_rangeStrip, 1);
  rangeRow->addWidget(m_createRangeBtn);
  rangeRow->addWidget(m_clearRangeBtn);
  rangeRow->addWidget(m_exportClipBtn);
  tlLay->addLayout(tlTools);
  tlLay->addLayout(rangeRow);
  tlLay->addWidget(m_timeline, 1);
  m_timelinePanel = wrapRegion(tlWrap);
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
  connect(m_capture, &CapturePanel::recordingFinished, this, [this](const QString &path) {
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
    showModule(RailMedios);
    m_dirty = true;
    m_savedOnce = false;
  });
  connect(m_motion, &MotionPanel::transitionChosen, this, [this](const QString &effect) {
    if (m_timeline)
      m_timeline->setSelectedClipTransition(effect);
    m_dirty = true;
    m_savedOnce = false;
  });
  connect(m_motion, &MotionPanel::animationToggled, this, [this](const QString &effect, bool on) {
    if (m_timeline)
      m_timeline->toggleClipEffect(effect, on);
    m_dirty = true;
    m_savedOnce = false;
  });
  connect(m_exportClipBtn, &QPushButton::clicked, this, &MainWindow::onExportClip);
  connect(m_createRangeBtn, &QPushButton::clicked, this, [this] {
    if (m_timeline)
      m_timeline->createDefaultWorkArea();
  });
  connect(m_clearRangeBtn, &QPushButton::clicked, this, [this] {
    if (m_timeline)
      m_timeline->clearExportRange();
  });
  connect(m_timeline, &TimelineWidget::workAreaChanged, this, &MainWindow::updateExportRangeLabel);
  connect(m_timeline, &TimelineWidget::minSpanChanged, this, [this] {
    m_dirty = true;
    m_savedOnce = false;
    syncChrome();
    if (usesTimelineClockPlayback())
      updateEmptySequenceTransport();
  });
  connect(m_minSpanSpin, qOverload<double>(&QDoubleSpinBox::valueChanged), this, [this](double v) {
    if (m_timeline)
      m_timeline->setMinSpanSeconds(v);
  });
  connect(m_timeline, &TimelineWidget::clipsChanged, this, [this] {
    m_dirty = true;
    m_savedOnce = false;
    syncChrome();
    syncMotionPanel();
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
    if (m_inspector) {
      if (id.isEmpty())
        m_inspector->setContextTitle(QStringLiteral("Inspector"),
                                     QStringLiteral("Selecciona un clip en la pista"));
      else
        m_inspector->setContextTitle(QStringLiteral("Clip"),
                                     QStringLiteral("Recorte lineal A/V"));
    }
    syncMotionPanel();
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
    onScrub(m_scrub->value());
    m_scrubbing = false;
  });
  connect(m_scrub, &QSlider::valueChanged, this, &MainWindow::onScrub);
  connect(m_transport, &TransportBar::playPauseClicked, this, &MainWindow::onPlayPause);
  connect(m_transport, &TransportBar::skipBackClicked, this, &MainWindow::onSkipBack);
  connect(m_transport, &TransportBar::skipForwardClicked, this, &MainWindow::onSkipForward);
  connect(m_transport, &TransportBar::previewModeSequenceToggled, this, [this](bool sequenceMode) {
    if (!sequenceMode) {
      m_previewSequenceMode = false;
      stopEmptySequencePlayback();
      lockPreview(false);
      m_followingTimeline = false;
      if (m_previewHost)
        m_previewHost->setGapVisible(false);
      if (m_mediaLibrary)
        onAssetActivated(m_mediaLibrary->currentAssetId());
      return;
    }
    if (!m_timeline || m_timeline->clips().isEmpty()) {
      m_previewSequenceMode = true;
      lockPreview(false);
      followTimelinePreview();
      return;
    }
    m_previewSequenceMode = true;
    followTimelinePreview();
  });
  connect(m_transport->speedCombo(),
          qOverload<int>(&QComboBox::currentIndexChanged), this, [this](int idx) {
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
  connect(addAtHead, &QPushButton::clicked, this, [this] {
    if (m_mediaLibrary)
      onAssetDoubleClicked(m_mediaLibrary->currentAssetId());
  });
  auto growTimelinePane = [this] {
    if (!m_timeline || !m_verticalSplit)
      return;
    const int widgetNeed = m_timeline->preferredHeight();
    m_timeline->setMinimumHeight(widgetNeed);
    const int paneNeed = widgetNeed + vs::theme::toolbarH + 12;
    QList<int> s = m_verticalSplit->sizes();
    if (s.size() < 2 || s[1] >= paneNeed)
      return;
    const int extra = paneNeed - s[1];
    s[0] = qMax(240, s[0] - extra);
    s[1] += extra;
    m_verticalSplit->setSizes(s);
  };
  connect(addVideoTrackBtn, &QPushButton::clicked, this, [this, growTimelinePane] {
    if (m_timeline)
      m_timeline->addTrack(QStringLiteral("video"));
    growTimelinePane();
  });
  connect(addAudioTrackBtn, &QPushButton::clicked, this, [this, growTimelinePane] {
    if (m_timeline)
      m_timeline->addTrack(QStringLiteral("audio"));
    growTimelinePane();
  });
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
            addPathToTimeline(preview.isEmpty() ? master : preview, name, master, time, track);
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
    m_dirty = true;
    m_savedOnce = false;
    applyPreviewVolume();
    syncChrome();
    growTimelinePane();
  });
  connect(m_timeline, &TimelineWidget::markersChanged, this, [this] {
    m_dirty = true;
    m_savedOnce = false;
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
    m_canvas->beginEdit();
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
  m_emptySeqTimer = new QTimer(this);
  m_emptySeqTimer->setInterval(33);
  connect(m_emptySeqTimer, &QTimer::timeout, this, &MainWindow::tickEmptySequence);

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
  bindPreviewController();
  updateExportRangeLabel();
}

void MainWindow::setRailActive(int index) {
  for (int i = 0; i < m_railButtons.size(); ++i)
    m_railButtons[i]->setActive(i == index);
}

void MainWindow::buildMenus() {
  auto *file = menuBar()->addMenu(QStringLiteral("Archivo"));
  auto *actNew = file->addAction(QStringLiteral("Nuevo proyecto…"), this, &MainWindow::onNewProject);
  actNew->setShortcut(QKeySequence::New);
  auto *actOpen = file->addAction(QStringLiteral("Abrir proyecto…"), this, &MainWindow::onOpenProject);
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
  m_actUndo = edit->addAction(QStringLiteral("Deshacer"));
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
    onPlayPause();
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
  connect(actMarker, &QAction::triggered, this, &MainWindow::addMarkerAtPlayhead);
  auto *actNextMark = edit->addAction(QStringLiteral("Siguiente marcador"));
  actNextMark->setShortcut(QKeySequence(Qt::SHIFT | Qt::Key_M));
  connect(actNextMark, &QAction::triggered, this, [this] { seekRelativeMarker(1); });
  auto *actPrevMark = edit->addAction(QStringLiteral("Marcador anterior"));
  actPrevMark->setShortcut(QKeySequence(Qt::CTRL | Qt::Key_M));
  connect(actPrevMark, &QAction::triggered, this, [this] { seekRelativeMarker(-1); });
  auto *actIn = edit->addAction(QStringLiteral("Marcar entrada (zona de trabajo)"));
  actIn->setShortcut(Qt::Key_I);
  connect(actIn, &QAction::triggered, this, [this] {
    if (m_timeline)
      m_timeline->markWorkIn();
  });
  auto *actOut = edit->addAction(QStringLiteral("Marcar salida (zona de trabajo)"));
  actOut->setShortcut(Qt::Key_O);
  connect(actOut, &QAction::triggered, this, [this] {
    if (m_timeline)
      m_timeline->markWorkOut();
  });
  updateUndoRedoActions();

  auto *view = menuBar()->addMenu(QStringLiteral("Ver"));
  view->addAction(QStringLiteral("Medios"), this, [this] { showModule(RailMedios); })
      ->setShortcut(Qt::Key_1);
  view->addAction(QStringLiteral("Textos"), this, [this] { showModule(RailTextos); })
      ->setShortcut(Qt::Key_2);
  view->addAction(QStringLiteral("Efectos"), this, [this] { showModule(RailEfectos); })
      ->setShortcut(Qt::Key_3);
  view->addAction(QStringLiteral("Grabar"), this, [this] { showModule(RailGrabar); })
      ->setShortcut(Qt::Key_4);
  view->addAction(QStringLiteral("Automatizar"), this, [this] { showModule(RailAuto); })
      ->setShortcut(Qt::Key_5);

  auto *panelsMenu = view->addMenu(QStringLiteral("Paneles"));
  m_actCatalog = panelsMenu->addAction(QStringLiteral("Panel izquierdo"));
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

  m_actTimeline = panelsMenu->addAction(QStringLiteral("Línea de tiempo"));
  m_actTimeline->setCheckable(true);
  m_actTimeline->setChecked(true);
  connect(m_actTimeline, &QAction::triggered, this, [this] {
    togglePanel(m_timelinePanel, m_actTimeline);
  });

  view->addSeparator();
  auto *aspectMenu = view->addMenu(QStringLiteral("Proporción"));
  m_aspectGroup = new QActionGroup(this);
  m_aspectGroup->setExclusive(true);
  const struct {
    const char *id;
    const char *label;
  } aspectOpts[] = {{"16:9", "16:9 horizontal"}, {"9:16", "9:16 vertical"}, {"1:1", "1:1 cuadrado"}};
  for (const auto &opt : aspectOpts) {
    auto *act = aspectMenu->addAction(QString::fromUtf8(opt.label));
    act->setCheckable(true);
    act->setData(QString::fromUtf8(opt.id));
    m_aspectGroup->addAction(act);
    connect(act, &QAction::triggered, this, [this, aspect = QString::fromUtf8(opt.id)] {
      setProjectAspect(aspect);
    });
  }
  if (QAction *first = m_aspectGroup->actions().value(0))
    first->setChecked(true);

  view->addSeparator();
  auto *fullScreen = view->addAction(QStringLiteral("Pantalla completa"));
  fullScreen->setShortcut(QKeySequence(Qt::Key_F11));
  connect(fullScreen, &QAction::triggered, this, &MainWindow::toggleFullscreen);

  auto *help = menuBar()->addMenu(QStringLiteral("Ayuda"));
  help->addAction(QStringLiteral("Doctor (entorno)"), this, &MainWindow::onDoctor);
  auto *actShortcuts = help->addAction(QStringLiteral("Atajos (?)"), this,
                                       &MainWindow::showShortcutsDialog);
  actShortcuts->setShortcuts(
      {QKeySequence(Qt::Key_Question), QKeySequence(Qt::CTRL | Qt::Key_Slash)});
  help->addAction(QStringLiteral("Acerca de"), this, &MainWindow::onAbout);
}

void MainWindow::showShortcutsDialog() {
  auto *dlg = new QDialog(this);
  dlg->setWindowTitle(QStringLiteral("Atajos"));
  dlg->setModal(true);
  auto *grid = new QGridLayout(dlg);
  grid->setContentsMargins(16, 16, 16, 16);
  grid->setHorizontalSpacing(24);
  grid->setVerticalSpacing(6);
  const QStringList rows = {
      QStringLiteral("Espacio"), QStringLiteral("Reproducir / pausa"),
      QStringLiteral("J / K / L"), QStringLiteral("−1 s / pausa / reproducir"),
      QStringLiteral("V / B / Esc"), QStringLiteral("Seleccionar / cuchilla / volver"),
      QStringLiteral("S"), QStringLiteral("Cortar en el cabezal"),
      QStringLiteral("Supr"), QStringLiteral("Borrar con ripple"),
      QStringLiteral("M"), QStringLiteral("Añadir marcador"),
      QStringLiteral("I / O"), QStringLiteral("Entrada / salida de zona de trabajo"),
      QStringLiteral("Mayús+M / Ctrl+M"), QStringLiteral("Siguiente / anterior marcador"),
      QStringLiteral("Clic cabecera"), QStringLiteral("Mute o bloquear pista"),
      QStringLiteral("1–5"), QStringLiteral("Medios / Textos / Efectos / Grabar / Auto"),
      QStringLiteral("Ctrl+N / Ctrl+Mayús+O"), QStringLiteral("Proyecto nuevo / abrir"),
      QStringLiteral("Ctrl+S / Ctrl+E"), QStringLiteral("Guardar / exportar"),
      QStringLiteral("F11"), QStringLiteral("Pantalla completa"),
      QStringLiteral("Ctrl+rueda"), QStringLiteral("Zoom de la línea de tiempo"),
      QStringLiteral("?"), QStringLiteral("Esta lista"),
  };
  auto *keyHead = new QLabel(QStringLiteral("Tecla"), dlg);
  auto *actHead = new QLabel(QStringLiteral("Acción"), dlg);
  QFont bold = keyHead->font();
  bold.setBold(true);
  keyHead->setFont(bold);
  actHead->setFont(bold);
  grid->addWidget(keyHead, 0, 0);
  grid->addWidget(actHead, 0, 1);
  int r = 1;
  for (int i = 0; i + 1 < rows.size(); i += 2) {
    auto *k = new QLabel(rows[i], dlg);
    k->setObjectName(QStringLiteral("MonoLabel"));
    auto *a = new QLabel(rows[i + 1], dlg);
    a->setObjectName(QStringLiteral("MutedLabel"));
    grid->addWidget(k, r, 0);
    grid->addWidget(a, r, 1);
    ++r;
  }
  auto *close = new QPushButton(QStringLiteral("Cerrar"), dlg);
  grid->addWidget(close, r, 0, 1, 2, Qt::AlignRight);
  connect(close, &QPushButton::clicked, dlg, &QDialog::accept);
  dlg->exec();
  dlg->deleteLater();
}

void MainWindow::applyTimelineTool(int tool) {
  if (!m_timeline)
    return;
  const bool razor = tool == 1;
  m_timeline->setTool(razor ? TimelineWidget::Razor : TimelineWidget::Select);
  for (IconButton *b : {m_toolSelect, m_toolRazor}) {
    if (!b)
      continue;
    const bool active = (b == m_toolRazor) == razor;
    b->setProperty("active", active);
    b->setChecked(active);
    b->style()->unpolish(b);
    b->style()->polish(b);
    b->update();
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
  m_onCaptureRail = (index == RailGrabar);
  if (m_leftStack) {
    int page = RailMedios;
    if (index >= RailMedios && index <= RailAuto)
      page = index;
    m_leftStack->setCurrentIndex(page);
  }
  setRailActive(index);
}

void MainWindow::syncMotionPanel() {
  if (!m_motion)
    return;
  const bool has = m_timeline && !m_timeline->selectedClipId().isEmpty();
  m_motion->setClipContext(has, has ? m_timeline->selectedClipEffects() : QStringList());
}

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
    if (!id.isEmpty())
      m_projectId = id;
  }
  m_dirty = false;
  m_savedOnce = true;
  refreshAssets();
  syncChrome();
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

void MainWindow::updateExportRangeLabel() {
  if (!m_timeline)
    return;
  const bool hasRange = m_timeline->hasWorkArea();
  if (m_createRangeBtn)
    m_createRangeBtn->setEnabled(!hasRange);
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
  const QString json =
      QString::fromUtf8(QJsonDocument(root).toJson(QJsonDocument::Compact));
  const int height = exportOpts.value(QStringLiteral("height")).toInt(1080);
  const bool doBurn = exportOpts.value(QStringLiteral("burnCaptions")).toBool(false);
  const QString captions = m_side ? m_side->captionsText() : QString();
  auto *worker = new ExportWorker(json, height, exportOpts.value(QStringLiteral("aspect")).toString(),
                                  doBurn, doBurn ? captions : QString());
  worker->moveToThread(thread);
  connect(thread, &QThread::started, worker, &ExportWorker::run);
  connect(worker, &ExportWorker::finished, this,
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
    EngineBridge::cancelExport();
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
            runTimelineExport(exp, QStringLiteral("Exportando…"), QStringLiteral("Exportación lista"));
            if (dlgPtr)
              dlgPtr->accept();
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
  showModule(RailTextos);
  if (m_side)
    m_side->showCaptionsTab();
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
  if (m_timeline && m_timeline->canUndo())
    m_timeline->undo();
  else if (m_canvas && m_canvas->canUndo())
    m_canvas->undo();
  updateUndoRedoActions();
}

void MainWindow::onRedo() {
  if (m_timeline)
    m_timeline->redo();
  updateUndoRedoActions();
}

void MainWindow::updateUndoRedoActions() {
  const bool canUndo =
      (m_timeline && m_timeline->canUndo()) || (m_canvas && m_canvas->canUndo());
  const bool canRedo = m_timeline && m_timeline->canRedo();
  if (m_actUndo)
    m_actUndo->setEnabled(canUndo);
  if (m_actRedo)
    m_actRedo->setEnabled(canRedo);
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
  box.setText(
      QStringLiteral(
          "FFmpeg: %1\nFFprobe: %2\nWhisper: %3\nOpenCV/cara: %4\nMúsica: %5\n"
          "bed.mp3: %6\nCodificador: %7\nAPI local: %8\nDatos: %9\nRegistros: ")
          .arg(yn(o.value(QStringLiteral("ffmpeg")).toBool()),
               yn(o.value(QStringLiteral("ffprobe")).toBool()),
               yn(o.value(QStringLiteral("whisper")).toBool()),
               yn(o.value(QStringLiteral("face")).toBool()),
               yn(o.value(QStringLiteral("music")).toBool()),
               yn(o.value(QStringLiteral("bed_mp3")).toBool()),
               o.value(QStringLiteral("encoder")).toString(),
               yn(o.value(QStringLiteral("api_local")).toBool()),
               o.value(QStringLiteral("data_root")).toString())
      + o.value(QStringLiteral("state_dir")).toString());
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

void MainWindow::onMixChanged(double /*voice*/) { applyPreviewVolume(); }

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
  if (m_inspector) {
    if (id.isEmpty())
      m_inspector->setContextTitle(QStringLiteral("Inspector"),
                                   QStringLiteral("Selecciona un clip en la pista"));
    else
      m_inspector->setContextTitle(QStringLiteral("Título"),
                                   QStringLiteral("Texto en el canvas"));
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
  if (isEmptySequencePreview())
    return;
  if (m_previewSequenceMode && !m_previewLocked && !m_followingTimeline)
    return;
  m_previewPath = path;
  if (m_previewHost)
    m_previewHost->setPlayerVisible(true);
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
  if (m_timeline) {
    if (ui.contains(QStringLiteral("pps")))
      m_timeline->setPixelsPerSecond(ui.value(QStringLiteral("pps")).toDouble(40.0));
    if (ui.contains(QStringLiteral("playhead")))
      m_timeline->setPlayhead(ui.value(QStringLiteral("playhead")).toDouble());
  }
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
  if (m_timeline) {
    ui.insert(QStringLiteral("pps"), m_timeline->pixelsPerSecond());
    ui.insert(QStringLiteral("playhead"), m_timeline->playhead());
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
    for (QAbstractButton *btn : {saveBtn, discardBtn, cancelBtn}) {
      if (!btn)
        continue;
      btn->setCursor(Qt::PointingHandCursor);
      if (auto *pb = qobject_cast<QPushButton *>(btn)) {
        pb->setAutoDefault(false);
        pb->setDefault(false);
      }
    }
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
  showModule(RailMedios);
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
  if (usesTimelineClockPlayback()) {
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
  if (usesTimelineClockPlayback()) {
    if (m_emptySeqPlaying) {
      m_sequencePlaying = false;
      stopEmptySequencePlayback();
      return;
    }
    const double span = m_timeline->spanSeconds();
    if (m_timeline->playhead() >= span - 0.03)
      m_timeline->setPlayhead(0.0);
    m_sequencePlaying = true;
    m_emptySeqPlaying = true;
    if (m_emptySeqTimer)
      m_emptySeqTimer->start();
    updatePlayIcon(true);
    if (isEmptySequencePreview())
      updateEmptySequenceTransport();
    else
      followTimelinePreview();
    return;
  }
  if (m_previewSequenceMode && m_preview) {
    const bool play = m_preview->paused();
    m_previewCtl.playPause();
    m_sequencePlaying = play;
    updatePlayIcon(play);
    return;
  }
  m_previewCtl.playPause();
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
  const int proxyN = EngineBridge::proxyPendingCount();
  refreshAssets();
  updateStatus();
  if (m_automate)
    m_automate->refreshJobs();
  if (m_timeline && !m_timeline->clips().isEmpty()) {
    if (m_lastProxyPendingCount >= 0 && proxyN < m_lastProxyPendingCount)
      m_timeline->refreshVisibleMediaPreviews();
    m_lastProxyPendingCount = proxyN;
  }
  if (m_previewLocked || m_exportBusy || m_followingTimeline ||
      m_previewSequenceMode ||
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
  doc.aspect = m_projectAspect;
  doc.ui = uiLayoutJson();
  return ProjectSession::encode(doc);
}

void MainWindow::restoreTimeline(const QString &json) {
  if (ProjectSession::isEmpty(json)) {
    resetEditState();
    return;
  }
  const ProjectDocument doc = ProjectSession::decode(json);
  setProjectAspect(doc.aspect, false);
  if (doc.hasLook) {
    m_lookBrightness = doc.look.brightness;
    m_lookContrast = doc.look.contrast;
    m_lookSaturation = doc.look.saturation;
    if (m_inspector)
      m_inspector->setLook(m_lookBrightness, m_lookContrast, m_lookSaturation);
  }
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

void MainWindow::setProjectAspect(const QString &aspect, bool markDirty) {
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
  if (markDirty) {
    m_dirty = true;
    syncChrome();
  }
}

void MainWindow::followTimelinePreview() {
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
    if (m_previewHost) {
      m_previewHost->setPlayerVisible(false);
      m_previewHost->setGapVisible(true);
      m_previewHost->setEmptyText(QStringLiteral("Secuencia vacía"),
                                 QStringLiteral("Añade clips a la línea de tiempo."));
    }
    setPreviewEmptyVisible(true);
    if (m_transport) {
      m_transport->setPreviewModeSequence(true);
      m_transport->setFileCaption(QStringLiteral("__sequence__"));
      m_transport->setProxyBadge(QString());
    }
    updateEmptySequenceTransport();
    applyPreviewVolume();
    return;
  }
  if (!m_timeline->playheadInGap(m_timeline->playhead()))
    stopGapTimer();
  m_previewCtl.follow();
  if (m_transport) {
    m_transport->setPreviewModeSequence(true);
    m_transport->setFileCaption(QStringLiteral("__sequence__"));
  }
  applyPreviewVolume();
}

void MainWindow::skipTimeline(double seconds) {
  m_previewCtl.skip(seconds);
  if (usesTimelineClockPlayback())
    updateEmptySequenceTransport();
}

bool MainWindow::isEmptySequencePreview() const {
  return m_previewSequenceMode && m_timeline && m_timeline->clips().isEmpty();
}

bool MainWindow::usesTimelineClockPlayback() const {
  if (!m_previewSequenceMode || !m_timeline)
    return false;
  if (m_timeline->clips().isEmpty())
    return true;
  return m_timeline->playheadInGap(m_timeline->playhead());
}

void MainWindow::stopGapTimer() {
  m_emptySeqPlaying = false;
  if (m_emptySeqTimer)
    m_emptySeqTimer->stop();
}

void MainWindow::stopEmptySequencePlayback() {
  m_sequencePlaying = false;
  stopGapTimer();
  updatePlayIcon(false);
}

void MainWindow::updateEmptySequenceTransport() {
  if (!usesTimelineClockPlayback() || !m_timeline || !m_transport)
    return;
  const double t = m_timeline->playhead();
  const double span = qMax(0.01, m_timeline->spanSeconds());
  auto fmt = [](double sec) {
    sec = qMax(0.0, sec);
    return QStringLiteral("%1:%2").arg(int(sec) / 60).arg(int(sec) % 60, 2, 10, QChar('0'));
  };
  m_transport->setSourceClock(QString());
  m_transport->setCutClock(
      QStringLiteral("Corte %1 / %2").arg(fmt(t), fmt(span)));
  if (m_scrub) {
    const QSignalBlocker block(m_scrub);
    m_scrub->setValue(static_cast<int>(qBound(0.0, (t / span) * 1000.0, 1000.0)));
  }
}

void MainWindow::tickEmptySequence() {
  if (!usesTimelineClockPlayback() || !m_timeline || !m_emptySeqPlaying) {
    stopEmptySequencePlayback();
    return;
  }
  const double speed =
      m_transport ? m_transport->speedCombo()->currentData().toDouble() : 1.0;
  const double span = m_timeline->spanSeconds();
  double t = m_timeline->playhead() + 0.033 * speed;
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
    followTimelinePreview();
    if (!m_timeline->playheadInGap(m_timeline->playhead()) && m_preview) {
      stopGapTimer();
      if (m_sequencePlaying)
        m_preview->setPaused(false);
      updatePlayIcon(m_sequencePlaying);
    } else {
      updateEmptySequenceTransport();
      updatePlayIcon(true);
    }
  } else {
    updateEmptySequenceTransport();
  }
}

void MainWindow::bindPreviewController() {
  m_previewCtl.timeline = m_timeline;
  m_previewCtl.preview = m_preview;
  m_previewCtl.host = m_previewHost;
  m_previewCtl.transport = m_transport;
  m_previewCtl.scrub = m_scrub;
  m_previewCtl.previewPath = &m_previewPath;
  m_previewCtl.following = &m_followingTimeline;
  m_previewCtl.updatingPlayhead = &m_updatingPlayheadFromPreview;
  m_previewCtl.scrubbing = &m_scrubbing;
  m_previewCtl.sequencePlaying = &m_sequencePlaying;
  m_previewCtl.pendingSeek = &m_pendingSourceSeek;
  m_previewCtl.lastShownPos = &m_lastShownPos;
  m_previewCtl.lastShownDur = &m_lastShownDur;
  m_previewCtl.loadFile = [this](const QString &path) { loadPreview(path); };
  m_previewCtl.setEmpty = [this](bool on) { setPreviewEmptyVisible(on); };
  m_previewCtl.startGapPlayback = [this] {
    if (m_emptySeqPlaying)
      return;
    m_sequencePlaying = true;
    m_emptySeqPlaying = true;
    if (m_emptySeqTimer)
      m_emptySeqTimer->start();
    updatePlayIcon(true);
    updateEmptySequenceTransport();
  };
  m_previewCtl.stopGapPlayback = [this] { stopEmptySequencePlayback(); };
  m_previewCtl.isGapPlaybackActive = [this] { return m_emptySeqPlaying; };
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

void MainWindow::updateTransportClocks() { m_previewCtl.updateClocks(); }

void MainWindow::applyClipThumb(const QString &mediaPath) {
  if (!m_timeline || mediaPath.isEmpty())
    return;
  for (const QJsonValue &v :
       QJsonDocument::fromJson(EngineBridge::listAssetsJson().toUtf8()).array()) {
    const QJsonObject o = v.toObject();
    const QString id = o.value(QStringLiteral("id")).toString();
    const QString thumb = o.value(QStringLiteral("thumb_path")).toString();
    const QString master = o.value(QStringLiteral("master_path")).toString();
    const QString proxy = o.value(QStringLiteral("proxy_path")).toString();
    if (mediaPath != master && mediaPath != proxy && mediaPath != o.value(QStringLiteral("path")).toString())
      continue;
    if (!thumb.isEmpty() && QFileInfo::exists(thumb)) {
      const QPixmap px(thumb);
      m_timeline->setClipThumb(mediaPath, px);
      if (!master.isEmpty() && master != mediaPath)
        m_timeline->setClipThumb(master, px);
      return;
    }
    if (id.isEmpty())
      return;
    const QString generatedThumb = EngineBridge::generateAssetThumb(id);
    if (!generatedThumb.isEmpty() && QFileInfo::exists(generatedThumb)) {
      const QPixmap px(generatedThumb);
      m_timeline->setClipThumb(mediaPath, px);
      if (!master.isEmpty() && master != mediaPath)
        m_timeline->setClipThumb(master, px);
    }
    return;
  }
}

void MainWindow::applyPreviewVolume() {
  if (!m_preview)
    return;
  double vol = m_side ? m_side->voiceMix() : 100.0;
  if (m_timeline) {
    const TimelineClip *c = m_timeline->clipUnderPlayhead();
    if (c && m_timeline->trackMuted(c->track))
      vol = 0.0;
    else if (c && c->track == 0 && m_timeline->trackMuted(0))
      vol = 0.0;
  }
  m_preview->setVolume(vol);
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
    const QString label =
        QStringLiteral("%1  %2 s").arg(m.label).arg(m.time, 0, 'f', 1);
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
