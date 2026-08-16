#include "ui/MainWindow.h"
#include "ui/AutomatePanel.h"
#include "ui/TimelineWidget.h"
#include "engine/EngineBridge.h"
#include "preview/MpvWidget.h"

#include <QFileDialog>
#include <QFileInfo>
#include <QHBoxLayout>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QLabel>
#include <QListWidget>
#include <QMessageBox>
#include <QPushButton>
#include <QSlider>
#include <QSplitter>
#include <QStatusBar>
#include <QTimer>
#include <QVBoxLayout>
#include <QWidget>

MainWindow::MainWindow(QWidget *parent) : QMainWindow(parent) {
  setWindowTitle(QStringLiteral("Video Studio — Linux"));
  resize(1440, 860);

  m_projectId = EngineBridge::createProject(QStringLiteral("Proyecto local"));
  if (m_projectId.isEmpty()) {
    QMessageBox::critical(this, QStringLiteral("Video Studio"),
                          QStringLiteral("No se pudo crear proyecto:\n%1")
                              .arg(EngineBridge::lastError()));
  }

  auto *central = new QWidget(this);
  auto *root = new QHBoxLayout(central);

  // Left rail
  auto *rail = new QWidget(central);
  rail->setFixedWidth(72);
  rail->setStyleSheet(QStringLiteral("background:#1a1a1a;"));
  auto *railLay = new QVBoxLayout(rail);
  auto *logo = new QLabel(QStringLiteral("VS"), rail);
  logo->setAlignment(Qt::AlignCenter);
  logo->setStyleSheet(QStringLiteral("color:#e8e8e8;font-weight:700;font-size:18px;"));
  railLay->addWidget(logo);
  railLay->addStretch();
  root->addWidget(rail);

  auto *mainCol = new QWidget(central);
  auto *mainLay = new QVBoxLayout(mainCol);
  auto *split = new QSplitter(Qt::Horizontal, mainCol);

  // Media panel
  auto *mediaPanel = new QWidget(split);
  auto *mediaLay = new QVBoxLayout(mediaPanel);
  auto *importBtn = new QPushButton(QStringLiteral("Importar…"), mediaPanel);
  m_assets = new QListWidget(mediaPanel);
  mediaLay->addWidget(importBtn);
  mediaLay->addWidget(m_assets);
  split->addWidget(mediaPanel);

  // Preview + scrub
  auto *previewPanel = new QWidget(split);
  auto *prevLay = new QVBoxLayout(previewPanel);
  m_preview = new MpvWidget(previewPanel);
  m_scrub = new QSlider(Qt::Horizontal, previewPanel);
  m_scrub->setRange(0, 1000);
  auto *transport = new QHBoxLayout();
  auto *playBtn = new QPushButton(QStringLiteral("Play/Pause"), previewPanel);
  m_timeLabel = new QLabel(QStringLiteral("0:00 / 0:00"), previewPanel);
  transport->addWidget(playBtn);
  transport->addWidget(m_timeLabel);
  transport->addStretch();
  prevLay->addWidget(m_preview, 1);
  prevLay->addWidget(m_scrub);
  prevLay->addLayout(transport);
  split->addWidget(previewPanel);
  split->setStretchFactor(1, 1);

  m_automate = new AutomatePanel(split);
  split->addWidget(m_automate);

  mainLay->addWidget(split, 1);
  m_timeline = new TimelineWidget(mainCol);
  mainLay->addWidget(m_timeline);
  root->addWidget(mainCol, 1);
  setCentralWidget(central);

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

  m_proxyTimer = new QTimer(this);
  connect(m_proxyTimer, &QTimer::timeout, this, &MainWindow::pollProxies);
  m_proxyTimer->start(1500);

  updateStatus();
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
    need += info.size() / 20; // rough proxy estimate ~5%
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
      QMessageBox::warning(this, QStringLiteral("Import"),
                           EngineBridge::lastError());
      continue;
    }
  }
  refreshAssets();
  updateStatus();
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
  // If selection still on master and proxy ready, reload scrub path.
  auto *item = m_assets->currentItem();
  if (item && m_preview) {
    const QString id = item->data(Qt::UserRole).toString();
    const QString path = EngineBridge::scrubPath(id);
    if (path.contains(QStringLiteral("/proxies/"))) {
      // Soft reload only when text shows proxy now — avoid thrashing.
      static QString last;
      if (path != last) {
        last = path;
        m_preview->loadFile(path);
      }
    }
  }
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
      QStringLiteral("engine %1 · encoder %2 · proxies pendientes %3 · %4")
          .arg(EngineBridge::version(), EngineBridge::hwEncoder())
          .arg(pending)
          .arg(EngineBridge::dataRoot()));
}
