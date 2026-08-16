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
#include "engine/EngineBridge.h"
#include "preview/MpvWidget.h"

#include <QCloseEvent>
#include <QFileDialog>
#include <QFileInfo>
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
#include <QShortcut>
#include <QSlider>
#include <QSplitter>
#include <QStackedWidget>
#include <QStatusBar>
#include <QTimer>
#include <QVBoxLayout>
#include <QWidget>

MainWindow::MainWindow(QWidget *parent) : QMainWindow(parent) {
  setWindowTitle(QStringLiteral("Video Studio — Linux"));
  resize(1600, 960);

  m_projectId = EngineBridge::createProject(QStringLiteral("Proyecto local"));
  if (m_projectId.isEmpty()) {
    QMessageBox::critical(this, QStringLiteral("Video Studio"),
                          QStringLiteral("No se pudo crear proyecto:\n%1")
                              .arg(EngineBridge::lastError()));
  }

  auto *central = new QWidget(this);
  auto *root = new QHBoxLayout(central);

  auto *rail = new QWidget(central);
  rail->setFixedWidth(72);
  rail->setStyleSheet(QStringLiteral("background:#1a1a1a;"));
  auto *railLay = new QVBoxLayout(rail);
  auto *logo = new QLabel(QStringLiteral("VS"), rail);
  logo->setAlignment(Qt::AlignCenter);
  logo->setStyleSheet(QStringLiteral("color:#e8e8e8;font-weight:700;font-size:18px;"));
  railLay->addWidget(logo);
  const QStringList modules = {QStringLiteral("Auto"), QStringLiteral("Edit"),
                               QStringLiteral("Media"), QStringLiteral("Cap"),
                               QStringLiteral("Photo"), QStringLiteral("Mock")};
  for (int i = 0; i < modules.size(); ++i) {
    auto *b = new QPushButton(modules[i], rail);
    b->setFixedHeight(40);
    connect(b, &QPushButton::clicked, this, [this, i] { showModule(i); });
    railLay->addWidget(b);
  }
  railLay->addStretch();
  root->addWidget(rail);

  auto *mainCol = new QWidget(central);
  auto *mainLay = new QVBoxLayout(mainCol);
  auto *split = new QSplitter(Qt::Horizontal, mainCol);

  auto *mediaPanel = new QWidget(split);
  auto *mediaLay = new QVBoxLayout(mediaPanel);
  auto *importBtn = new QPushButton(QStringLiteral("Importar…"), mediaPanel);
  m_assets = new QListWidget(mediaPanel);
  mediaLay->addWidget(importBtn);
  mediaLay->addWidget(m_assets);
  split->addWidget(mediaPanel);

  auto *previewPanel = new QWidget(split);
  auto *prevLay = new QVBoxLayout(previewPanel);
  auto *previewStack = new QWidget(previewPanel);
  auto *stackLay = new QVBoxLayout(previewStack);
  stackLay->setContentsMargins(0, 0, 0, 0);
  m_preview = new MpvWidget(previewStack);
  m_canvas = new CanvasOverlay(previewStack);
  m_canvas->setAttribute(Qt::WA_TransparentForMouseEvents, false);
  // Simple stack: preview then transparent-ish overlay in a splitter-like layout
  stackLay->addWidget(m_preview, 1);
  // Overlay as sibling drawn above via raise — use absolute for demo:
  m_canvas->setParent(m_preview);
  m_canvas->setGeometry(m_preview->rect());
  m_canvas->raise();

  m_scrub = new QSlider(Qt::Horizontal, previewPanel);
  m_scrub->setRange(0, 1000);
  auto *transport = new QHBoxLayout();
  auto *playBtn = new QPushButton(QStringLiteral("Play/Pause"), previewPanel);
  m_timeLabel = new QLabel(QStringLiteral("0:00 / 0:00"), previewPanel);
  transport->addWidget(playBtn);
  transport->addWidget(m_timeLabel);
  transport->addStretch();
  prevLay->addWidget(previewStack, 1);
  prevLay->addWidget(m_scrub);
  prevLay->addLayout(transport);
  split->addWidget(previewPanel);
  split->setStretchFactor(1, 1);

  m_rightStack = new QStackedWidget(split);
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
  split->addWidget(m_rightStack);

  mainLay->addWidget(split, 1);
  m_timeline = new TimelineWidget(mainCol);
  mainLay->addWidget(m_timeline);
  root->addWidget(mainCol, 1);
  setCentralWidget(central);

  buildMenus();
  setupHotkeys();

  connect(importBtn, &QPushButton::clicked, this, &MainWindow::onImport);
  connect(m_assets, &QListWidget::itemSelectionChanged, this,
          &MainWindow::onAssetActivated);
  connect(m_scrub, &QSlider::sliderPressed, this, [this] { m_scrubbing = true; });
  connect(m_scrub, &QSlider::sliderReleased, this, [this] {
    m_scrubbing = false;
    onScrub(m_scrub->value());
  });
  connect(m_scrub, &QSlider::valueChanged, this, &MainWindow::onScrub);
  connect(playBtn, &QPushButton::clicked, this, &MainWindow::onPlayPause);
  connect(m_preview, &MpvWidget::positionChanged, this, &MainWindow::onPosition);
  connect(m_preview, &MpvWidget::durationChanged, this, &MainWindow::onDuration);
  connect(m_timeline, &TimelineWidget::playheadChanged, this,
          &MainWindow::onTimelinePlayhead);
  connect(m_canvas, &CanvasOverlay::selectionChanged, this,
          [this](const QString &id) { m_inspector->setTarget(id, QStringLiteral("text")); });
  connect(m_side, &StudioSidePanels::elementAddRequested, this, [this](const QString &kind) {
    auto els = m_canvas->elements();
    CanvasElement el;
    el.id = QStringLiteral("el_%1").arg(els.size());
    el.kind = kind;
    el.text = kind;
    els.push_back(el);
    m_canvas->setElements(els);
    m_dirty = true;
  });
  connect(m_capture, &CapturePanel::recordingFinished, this, [this](const QString &path) {
    EngineBridge::importFile(path, false);
    refreshAssets();
    m_dirty = true;
  });

  m_proxyTimer = new QTimer(this);
  connect(m_proxyTimer, &QTimer::timeout, this, &MainWindow::pollProxies);
  m_proxyTimer->start(1500);

  // Keep overlay sized with preview
  connect(m_preview, &QWidget::destroyed, this, [] {});
  QTimer::singleShot(0, this, [this] {
    if (m_canvas && m_preview)
      m_canvas->setGeometry(m_preview->rect());
  });

  updateStatus();
}

void MainWindow::buildMenus() {
  auto *file = menuBar()->addMenu(QStringLiteral("Proyecto"));
  file->addAction(QStringLiteral("Nuevo / Plantillas…"), this, &MainWindow::onProjects);
  file->addAction(QStringLiteral("Importar…"), this, &MainWindow::onImport);
  file->addAction(QStringLiteral("Exportar…"), this, &MainWindow::onExport);
  file->addSeparator();
  file->addAction(QStringLiteral("Salir"), this, &QWidget::close);

  auto *edit = menuBar()->addMenu(QStringLiteral("Editar"));
  edit->addAction(QStringLiteral("Deshacer"), [] {});
  edit->addAction(QStringLiteral("Rehacer"), [] {});

  auto *view = menuBar()->addMenu(QStringLiteral("Ver"));
  view->addAction(QStringLiteral("Automate"), this, [this] { showModule(0); });
  view->addAction(QStringLiteral("Inspector"), this, [this] { showModule(1); });
  view->addAction(QStringLiteral("Paneles"), this, [this] { showModule(2); });

  auto *help = menuBar()->addMenu(QStringLiteral("Ayuda"));
  help->addAction(QStringLiteral("Atajos (?)"), this, [this] {
    QMessageBox::information(
        this, QStringLiteral("Atajos"),
        QStringLiteral("Space play/pause · J/K/L · S split · Del · M marker\n"
                       "Ctrl+S save · Ctrl+E export · Ctrl+/- zoom · V/B/A tools · Esc"));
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
  sc(QKeySequence::Save, [this] {
    m_dirty = false;
    statusBar()->showMessage(QStringLiteral("Guardado (autosave SQLite)"), 2000);
  });
  sc(QKeySequence(Qt::CTRL | Qt::Key_E), [this] { onExport(); });
  sc(Qt::Key_Question, [this] {
    QMessageBox::information(this, QStringLiteral("Atajos"),
                             QStringLiteral("Space · J/K/L · Ctrl+E export · Esc"));
  });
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
}

void MainWindow::onProjects() {
  ProjectsDialog dlg(this);
  dlg.exec();
  m_dirty = true;
}

void MainWindow::onExport() {
  const QString enc = EngineBridge::hwEncoder();
  statusBar()->showMessage(QStringLiteral("Export encoder: %1").arg(enc), 5000);
  QMessageBox::information(
      this, QStringLiteral("Exportar"),
      QStringLiteral("Export composición usa FFmpeg (%1). "
                     "Encola preset Automate o exporta desde job done.")
          .arg(enc));
}

void MainWindow::keyPressEvent(QKeyEvent *event) {
  if (event->key() == Qt::Key_Delete && m_timeline) {
    // delete selected clip — stub
    m_dirty = true;
  }
  QMainWindow::keyPressEvent(event);
}

void MainWindow::closeEvent(QCloseEvent *event) {
  if (m_dirty) {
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
      QStringLiteral("Video (*.mp4 *.mkv *.mov *.webm *.avi);;All (*)"));
  if (files.isEmpty())
    return;

  qint64 need = 0;
  for (const QString &f : files) {
    QFileInfo info(f);
    need += info.size() / 20;
  }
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
    const QString json = EngineBridge::importFile(f, false);
    if (json.isEmpty()) {
      QMessageBox::warning(this, QStringLiteral("Import"), EngineBridge::lastError());
      continue;
    }
  }
  refreshAssets();
  updateStatus();
  m_dirty = true;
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
}

void MainWindow::onAssetActivated() {
  auto *item = m_assets->currentItem();
  if (!item || !m_preview)
    return;
  const QString id = item->data(Qt::UserRole).toString();
  if (m_automate)
    m_automate->setSelectedAssetId(id);
  const QString path = EngineBridge::scrubPath(id);
  if (!path.isEmpty()) {
    m_preview->loadFile(path);
    if (m_canvas)
      m_canvas->setGeometry(m_preview->rect());
    QVector<TimelineClip> clips;
    TimelineClip c;
    c.id = id;
    c.label = item->text();
    c.track = 0;
    c.start = 0;
    c.duration = 10;
    clips.push_back(c);
    m_timeline->setClips(clips);
  }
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
    m_canvas->setGeometry(m_preview->rect());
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
}

void MainWindow::updateStatus() {
  const int pending = EngineBridge::proxyPendingCount();
  statusBar()->showMessage(
      QStringLiteral("engine %1 · encoder %2 · proxies %3 · %4")
          .arg(EngineBridge::version(), EngineBridge::hwEncoder())
          .arg(pending)
          .arg(EngineBridge::dataRoot()));
}
