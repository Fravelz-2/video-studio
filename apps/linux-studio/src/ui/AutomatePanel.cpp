#include "ui/AutomatePanel.h"
#include "engine/EngineBridge.h"

#include <QComboBox>
#include <QDesktopServices>
#include <QFile>
#include <QFileDialog>
#include <QFileInfo>
#include <QHBoxLayout>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QMessageBox>
#include <QProgressBar>
#include <QPushButton>
#include <QUrl>
#include <QVBoxLayout>

AutomatePanel::AutomatePanel(QWidget *parent) : QWidget(parent) {
  setObjectName(QStringLiteral("StudioPanel"));
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(14, 14, 14, 14);
  lay->setSpacing(10);

  auto *title = new QLabel(QStringLiteral("Automatizar"), this);
  title->setStyleSheet(QStringLiteral("font-size:18px;font-weight:700;"));
  auto *sub = new QLabel(
      QStringLiteral("Importa un vídeo, elige preset y procesa. Los jobs corren en segundo plano."),
      this);
  sub->setObjectName(QStringLiteral("MutedLabel"));
  sub->setWordWrap(true);
  lay->addWidget(title);
  lay->addWidget(sub);

  m_empty = new QLabel(QStringLiteral("Elige un medio a la izquierda o importa aquí."), this);
  m_empty->setObjectName(QStringLiteral("EmptyHint"));
  m_empty->setWordWrap(true);

  auto *dropRow = new QHBoxLayout();
  auto *importBtn = new QPushButton(QStringLiteral("Importar vídeo…"), this);
  importBtn->setObjectName(QStringLiteral("AccentButton"));
  m_assetLabel = new QLabel(QStringLiteral("Ningún asset seleccionado"), this);
  m_assetLabel->setObjectName(QStringLiteral("MutedLabel"));
  m_assetLabel->setWordWrap(true);
  dropRow->addWidget(importBtn);
  lay->addLayout(dropRow);
  lay->addWidget(m_assetLabel);
  lay->addWidget(m_empty);

  lay->addWidget(new QLabel(QStringLiteral("Preset"), this));
  m_preset = new QComboBox(this);
  m_preset->addItem(QStringLiteral("Talking Head (MVP)"), QStringLiteral("talking-head-short-mvp"));
  m_preset->addItem(QStringLiteral("Talking Head"), QStringLiteral("talking-head-short"));
  m_preset->addItem(QStringLiteral("Solo silencio"), QStringLiteral("silence-only"));
  m_preset->addItem(QStringLiteral("Solo subtítulos"), QStringLiteral("captions-only"));
  m_preset->addItem(QStringLiteral("Clips de podcast"), QStringLiteral("podcast-clips"));
  m_preset->addItem(QStringLiteral("Highlights largos"), QStringLiteral("long-highlights"));
  lay->addWidget(m_preset);

  m_language = new QLineEdit(QStringLiteral("auto"), this);
  m_language->setPlaceholderText(QStringLiteral("Idioma ASR (auto / es / en)"));
  lay->addWidget(m_language);

  auto *bedRow = new QHBoxLayout();
  m_bedMusic = new QLineEdit(this);
  m_bedMusic->setPlaceholderText(QStringLiteral("Música de fondo (opcional)"));
  auto *bedBtn = new QPushButton(QStringLiteral("…"), this);
  bedBtn->setFixedWidth(36);
  bedRow->addWidget(m_bedMusic, 1);
  bedRow->addWidget(bedBtn);
  lay->addLayout(bedRow);

  m_processBtn = new QPushButton(QStringLiteral("Procesar con preset"), this);
  m_processBtn->setObjectName(QStringLiteral("AccentButton"));
  auto *cancelBtn = new QPushButton(QStringLiteral("Cancelar job"), this);
  auto *exportsBtn = new QPushButton(QStringLiteral("Abrir carpeta exports"), this);
  lay->addWidget(m_processBtn);
  auto *row = new QHBoxLayout();
  row->addWidget(cancelBtn);
  row->addWidget(exportsBtn);
  lay->addLayout(row);

  m_activeLabel = new QLabel(QStringLiteral("Sin jobs activos"), this);
  m_activeLabel->setObjectName(QStringLiteral("MutedLabel"));
  m_activeProgress = new QProgressBar(this);
  m_activeProgress->setRange(0, 100);
  m_activeProgress->setValue(0);
  lay->addWidget(m_activeLabel);
  lay->addWidget(m_activeProgress);

  lay->addWidget(new QLabel(QStringLiteral("Cola de jobs"), this));
  m_jobs = new QListWidget(this);
  lay->addWidget(m_jobs, 1);

  lay->addWidget(new QLabel(QStringLiteral("Revisión de clips"), this));
  m_reviewClips = new QListWidget(this);
  m_reviewClips->setMaximumHeight(120);
  auto *approveBtn = new QPushButton(QStringLiteral("Aprobar revisión"), this);
  lay->addWidget(m_reviewClips);
  lay->addWidget(approveBtn);

  connect(importBtn, &QPushButton::clicked, this, &AutomatePanel::importRequested);
  connect(m_processBtn, &QPushButton::clicked, this, &AutomatePanel::onProcess);
  connect(cancelBtn, &QPushButton::clicked, this, &AutomatePanel::onCancel);
  connect(exportsBtn, &QPushButton::clicked, this, &AutomatePanel::onOpenExports);
  connect(bedBtn, &QPushButton::clicked, this, [this] {
    const QString f = QFileDialog::getOpenFileName(
        this, QStringLiteral("Música de fondo"), QString(),
        QStringLiteral("Audio (*.mp3 *.wav *.m4a);;All (*)"));
    if (!f.isEmpty())
      m_bedMusic->setText(f);
  });
  connect(m_jobs, &QListWidget::itemSelectionChanged, this, &AutomatePanel::onJobActivated);
  connect(m_reviewClips, &QListWidget::itemDoubleClicked, this, [this](QListWidgetItem *it) {
    if (it)
      emit previewResult(it->data(Qt::UserRole).toString());
  });
  connect(approveBtn, &QPushButton::clicked, this, &AutomatePanel::onApproveReview);

  updateEmptyState();
}

void AutomatePanel::setSelectedAssetId(const QString &assetId) {
  m_assetId = assetId;
  if (assetId.isEmpty())
    m_assetLabel->setText(QStringLiteral("Ningún asset seleccionado"));
  else
    m_assetLabel->setText(QStringLiteral("Asset: %1").arg(assetId.left(8) + QStringLiteral("…")));
  updateEmptyState();
}

void AutomatePanel::updateEmptyState() {
  m_empty->setVisible(m_assetId.isEmpty());
}

void AutomatePanel::onProcess() {
  if (m_assetId.isEmpty()) {
    QMessageBox::information(this, QStringLiteral("Automatizar"),
                             QStringLiteral("Importa y selecciona un vídeo primero."));
    emit importRequested();
    return;
  }
  // Optional bed music copy into studio music dir
  if (!m_bedMusic->text().trimmed().isEmpty()) {
    const QString dest = EngineBridge::dataRoot() + QStringLiteral("/music/bed.mp3");
    QFile::remove(dest);
    QFile::copy(m_bedMusic->text().trimmed(), dest);
  }
  const QString preset = m_preset->currentData().toString();
  const QString job =
      EngineBridge::enqueueJob(m_assetId, preset, m_language->text().trimmed());
  if (job.isEmpty()) {
    QMessageBox::warning(this, QStringLiteral("Automatizar"), EngineBridge::lastError());
    return;
  }
  emit jobActivity(QStringLiteral("Job encolado %1").arg(job.left(8)));
  refreshJobs();
}

void AutomatePanel::onCancel() {
  auto *item = m_jobs->currentItem();
  if (!item)
    return;
  const QString id = item->data(Qt::UserRole).toString();
  if (!EngineBridge::cancelJob(id))
    QMessageBox::warning(this, QStringLiteral("Automatizar"), EngineBridge::lastError());
  refreshJobs();
}

void AutomatePanel::onOpenExports() {
  emit openExportFolder();
  const QString path = EngineBridge::dataRoot() + QStringLiteral("/exports");
  QDesktopServices::openUrl(QUrl::fromLocalFile(path));
}

void AutomatePanel::onJobActivated() {
  auto *item = m_jobs->currentItem();
  if (!item)
    return;
  const QString result = item->data(Qt::UserRole + 1).toString();
  const QString status = item->data(Qt::UserRole + 2).toString();
  m_reviewClips->clear();
  if (status == QLatin1String("awaiting_review") || status == QLatin1String("done")) {
    const QJsonObject o = QJsonDocument::fromJson(result.toUtf8()).object();
    const QJsonArray clips = o.value(QStringLiteral("clips")).toArray();
    for (const QJsonValue &v : clips) {
      const QString p = v.toString();
      auto *it = new QListWidgetItem(QFileInfo(p).fileName(), m_reviewClips);
      it->setData(Qt::UserRole, p);
    }
    const QString out = o.value(QStringLiteral("output")).toString();
    if (!out.isEmpty() && m_reviewClips->count() == 0) {
      auto *it = new QListWidgetItem(QFileInfo(out).fileName(), m_reviewClips);
      it->setData(Qt::UserRole, out);
    }
  }
}

void AutomatePanel::onApproveReview() {
  auto *item = m_jobs->currentItem();
  if (!item)
    return;
  // Mark as consumed: add first clip to timeline via signal
  if (m_reviewClips->count() > 0) {
    const QString path = m_reviewClips->item(0)->data(Qt::UserRole).toString();
    emit addResultToTimeline(path);
    emit jobActivity(QStringLiteral("Revisión aprobada → timeline"));
  }
}

void AutomatePanel::refreshJobs() {
  const QString json = EngineBridge::listJobsJson();
  const QJsonArray arr = QJsonDocument::fromJson(json.toUtf8()).array();
  m_jobs->clear();
  int activePct = 0;
  QString activeText = QStringLiteral("Sin jobs activos");
  for (const QJsonValue &v : arr) {
    const QJsonObject o = v.toObject();
    const QString id = o.value(QStringLiteral("id")).toString();
    const QString preset = o.value(QStringLiteral("preset")).toString();
    const QString status = o.value(QStringLiteral("status")).toString();
    const int pct = int(o.value(QStringLiteral("progress")).toDouble() * 100);
    const QString result = o.value(QStringLiteral("result_json")).toString();
    QString statusEs = status;
    if (status == QLatin1String("queued"))
      statusEs = QStringLiteral("en cola");
    else if (status == QLatin1String("running"))
      statusEs = QStringLiteral("ejecutando");
    else if (status == QLatin1String("done"))
      statusEs = QStringLiteral("listo");
    else if (status == QLatin1String("failed"))
      statusEs = QStringLiteral("falló");
    else if (status == QLatin1String("awaiting_review"))
      statusEs = QStringLiteral("revisar clips");
    else if (status == QLatin1String("cancelled"))
      statusEs = QStringLiteral("cancelado");

    const QString line =
        QStringLiteral("%1 · %2 · %3%").arg(preset, statusEs).arg(pct);
    auto *item = new QListWidgetItem(line, m_jobs);
    item->setData(Qt::UserRole, id);
    item->setData(Qt::UserRole + 1, result);
    item->setData(Qt::UserRole + 2, status);
    if (status == QLatin1String("running") || status == QLatin1String("queued") ||
        status == QLatin1String("awaiting_review")) {
      activePct = pct;
      activeText = line;
    }
    if (status == QLatin1String("done") && !result.isEmpty()) {
      const QJsonObject ro = QJsonDocument::fromJson(result.toUtf8()).object();
      const QString out = ro.value(QStringLiteral("output")).toString();
      if (!out.isEmpty())
        item->setToolTip(out);
    }
  }
  m_activeProgress->setValue(activePct);
  m_activeLabel->setText(activeText);
  emit jobActivity(activeText);
  updateEmptyState();
}
