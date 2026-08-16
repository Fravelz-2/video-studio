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

#include <QCloseEvent>
#include <QDesktopServices>
#include <QDir>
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

QWidget *MainWindow::wrapPanel(QWidget *inner) {
  auto *frame = new QFrame(this);
  frame->setObjectName(QStringLiteral("StudioPanel"));
  auto *lay = new QVBoxLayout(frame);
  lay->setContentsMargins(8, 8, 8, 8);
  lay->addWidget(inner);
  return frame;
}

MainWindow::MainWindow(QWidget *parent) : QMainWindow(parent) {
  setWindowTitle(QStringLiteral("Video Studio"));
  resize(1600, 960);

  m_projectId = EngineBridge::createProject(m_projectName);
  if (m_projectId.isEmpty()) {
    QMessageBox::critical(this, QStringLiteral("Video Studio"),
                          QStringLiteral("No se pudo crear proyecto:\n%1")
                              .arg(EngineBridge::lastError()));
  }

  auto *central = new QWidget(this);
  auto *root = new QHBoxLayout(central);
  root->setContentsMargins(10, 10, 10, 10);
  root->setSpacing(10);

  auto *rail = new QFrame(central);
  rail->setObjectName(QStringLiteral("StudioPanel"));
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
      {QStringLiteral("Foto"), QStringLiteral("Photo")},
      {QStringLiteral("Mock"), QStringLiteral("Mockups 2D")},
  };
  for (int i = 0; i < modules.size(); ++i) {
    auto *b = new QPushButton(modules[i].label, rail);
    b->setObjectName(QStringLiteral("RailButton"));
    b->setToolTip(modules[i].tip);
    b->setFixedHeight(48);
    b->setProperty("active", i == 0);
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
  mainLay->setSpacing(10);
  auto *split = new QSplitter(Qt::Horizontal, mainCol);

  auto *mediaInner = new QWidget;
  auto *mediaLay = new QVBoxLayout(mediaInner);
  mediaLay->setContentsMargins(4, 4, 4, 4);
  auto *importBtn = new QPushButton(QStringLiteral("Importar…"), mediaInner);
  importBtn->setObjectName(QStringLiteral("AccentButton"));
  m_assets = new QListWidget(mediaInner);
  m_mediaEmpty = new QLabel(QStringLiteral("Suelta vídeo o pulsa Importar"), mediaInner);
  m_mediaEmpty->setObjectName(QStringLiteral("EmptyHint"));
  m_mediaEmpty->setWordWrap(true);
  mediaLay->addWidget(importBtn);
  mediaLay->addWidget(m_mediaEmpty);
  mediaLay->addWidget(m_assets, 1);
  split->addWidget(wrapPanel(mediaInner));

  auto *previewInner = new QWidget;
  auto *prevLay = new QVBoxLayout(previewInner);
  prevLay->setContentsMargins(4, 4, 4, 4);
  m_previewHost = new QWidget(previewInner);
  m_previewHost->setMinimumHeight(280);
  auto *hostLay = new QVBoxLayout(m_previewHost);
  hostLay->setContentsMargins(0, 0, 0, 0);
  m_preview = new MpvWidget(m_previewHost);
  hostLay->addWidget(m_preview, 1);
  m_canvas = new CanvasOverlay(m_previewHost);
  m_canvas->setAttribute(Qt::WA_TransparentForMouseEvents, false);
  m_canvas->raise();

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
  split->addWidget(wrapPanel(previewInner));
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
  split->addWidget(wrapPanel(m_rightStack));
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
  m_timeline->setEmptyHint(QStringLiteral("Importa un clip para la timeline"));
  tlLay->addLayout(tlTools);
  tlLay->addWidget(m_timeline, 1);
  mainLay->addWidget(wrapPanel(tlWrap));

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
  edit->addAction(QStringLiteral("Deshacer"), [] {});
  edit->addAction(QStringLiteral("Rehacer"), [] {});

  auto *view = menuBar()->addMenu(QStringLiteral("Ver"));
  view->addAction(QStringLiteral("Automatizar"), this, [this] { showModule(0); });
  view->addAction(QStringLiteral("Inspector"), this, [this] { showModule(1); });
  view->addAction(QStringLiteral("Paneles"), this, [this] { showModule(2); });

  auto *help = menuBar()->addMenu(QStringLiteral("Ayuda"));
  help->addAction(QStringLiteral("Atajos (?)"), this, [this] {
    QMessageBox::information(
        this, QStringLiteral("Atajos"),
        QStringLiteral("Espacio reproducir · J/K/L · M marcador · V/B/A herramientas\n"
                       "Ctrl+S guardar · Ctrl+E exportar · Esc seleccionar"));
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
  sc(QKeySequence::Save, [this] { onSave(); });
  sc(QKeySequence(Qt::CTRL | Qt::Key_E), [this] { onExport(); });
  sc(Qt::Key_Escape, [this] { m_timeline->setTool(TimelineWidget::Select); });
  sc(Qt::Key_V, [this] { m_timeline->setTool(TimelineWidget::Select); });
  sc(Qt::Key_B, [this] { m_timeline->setTool(TimelineWidget::Razor); });
  sc(Qt::Key_A, [this] { m_timeline->setTool(TimelineWidget::Multi); });
  sc(Qt::Key_M, [this] {
    m_timeline->addMarker(m_timeline->playhead(), QStringLiteral("M"));
  });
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
  m_dirty = false;
  m_savedOnce = true;
  statusBar()->showMessage(QStringLiteral("Proyecto guardado (SQLite local)"), 2500);
  updateStatus();
}

void MainWindow::onExport() {
  ExportDialog dlg(EngineBridge::hwEncoder(), this);
  connect(&dlg, &ExportDialog::exportRequested, this, [this](int h) {
    statusBar()->showMessage(
        QStringLiteral("Export %1p · encoder %2 — usa Automatizar o jobs listos")
            .arg(h)
            .arg(EngineBridge::hwEncoder()),
        6000);
    QDesktopServices::openUrl(
        QUrl::fromLocalFile(EngineBridge::dataRoot() + QStringLiteral("/exports")));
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
  c.track = 0;
  c.start = 0;
  c.duration = m_preview->duration() > 0 ? m_preview->duration() : 10;
  auto clips = m_timeline->clips();
  clips.push_back(c);
  m_timeline->setClips(clips);
  m_dirty = true;
  m_savedOnce = false;
}

void MainWindow::onAutoCaptions(const QString &payload) {
  if (payload != QLatin1String("__auto_asr__"))
    return;
  // Pick newest .srt under exports
  QDir dir(EngineBridge::dataRoot() + QStringLiteral("/exports"));
  const auto files = dir.entryList({QStringLiteral("*.srt")}, QDir::Files, QDir::Time);
  if (files.isEmpty()) {
    m_side->setCaptionsText(
        QStringLiteral("1\n00:00:00,000 --> 00:00:02,000\n(Sin SRT aún — ejecuta Solo subtítulos)\n"));
    return;
  }
  QFile f(dir.filePath(files.first()));
  if (f.open(QIODevice::ReadOnly | QIODevice::Text))
    m_side->setCaptionsText(QString::fromUtf8(f.readAll()));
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
  const QString id = item->data(Qt::UserRole).toString();
  QVector<TimelineClip> clips;
  TimelineClip c;
  c.id = id;
  c.label = item->text();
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
