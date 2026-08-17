#include "ui/AutomatePanel.h"
#include "engine/EngineBridge.h"

#include <QComboBox>
#include <QDesktopServices>
#include <QDoubleSpinBox>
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

  m_empty = new QLabel(
      QStringLiteral("Suelta un vídeo a la izquierda o pulsa Importar.\nLuego elige preset y Procesar."),
      this);
  m_empty->setObjectName(QStringLiteral("EmptyHint"));
  m_empty->setWordWrap(true);

  auto *importBtn = new QPushButton(QStringLiteral("Importar vídeo…"), this);
  importBtn->setObjectName(QStringLiteral("AccentButton"));
  m_assetLabel = new QLabel(QStringLiteral("Ningún asset seleccionado"), this);
  m_assetLabel->setObjectName(QStringLiteral("MutedLabel"));
  m_assetLabel->setWordWrap(true);
  lay->addWidget(importBtn);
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
  m_retryBtn = new QPushButton(QStringLiteral("Reintentar"), this);
  m_retryBtn->setEnabled(false);
  auto *exportsBtn = new QPushButton(QStringLiteral("Abrir carpeta exports"), this);
  lay->addWidget(m_processBtn);
  auto *row = new QHBoxLayout();
  row->addWidget(cancelBtn);
  row->addWidget(m_retryBtn);
  lay->addLayout(row);
  lay->addWidget(exportsBtn);

  m_activeLabel = new QLabel(QStringLiteral("Sin jobs activos"), this);
  m_activeLabel->setObjectName(QStringLiteral("MutedLabel"));
  m_stepLabel = new QLabel(QStringLiteral(""), this);
  m_stepLabel->setObjectName(QStringLiteral("MutedLabel"));
  m_stepLabel->setWordWrap(true);
  m_activeProgress = new QProgressBar(this);
  m_activeProgress->setRange(0, 100);
  m_activeProgress->setValue(0);
  lay->addWidget(m_activeLabel);
  lay->addWidget(m_stepLabel);
  lay->addWidget(m_activeProgress);

  lay->addWidget(new QLabel(QStringLiteral("Cola de jobs"), this));
  m_jobsEmpty = new QLabel(QStringLiteral("La cola está vacía.\nProcesa un preset para ver el progreso aquí."),
                           this);
  m_jobsEmpty->setObjectName(QStringLiteral("EmptyHint"));
  m_jobsEmpty->setWordWrap(true);
  m_jobs = new QListWidget(this);
  lay->addWidget(m_jobsEmpty);
  lay->addWidget(m_jobs, 1);

  lay->addWidget(new QLabel(QStringLiteral("Revisión de clips"), this));
  m_reviewEmpty = new QLabel(
      QStringLiteral("Cuando un job C (podcast / highlights) pida revisión, los clips aparecen aquí."),
      this);
  m_reviewEmpty->setObjectName(QStringLiteral("EmptyHint"));
  m_reviewEmpty->setWordWrap(true);
  m_reviewClips = new QListWidget(this);
  m_reviewClips->setMaximumHeight(140);
  auto *ioRow = new QHBoxLayout();
  m_inSpin = new QDoubleSpinBox(this);
  m_outSpin = new QDoubleSpinBox(this);
  m_inSpin->setDecimals(2);
  m_outSpin->setDecimals(2);
  m_inSpin->setRange(0, 36000);
  m_outSpin->setRange(0, 36000);
  m_inSpin->setPrefix(QStringLiteral("in "));
  m_outSpin->setPrefix(QStringLiteral("out "));
  ioRow->addWidget(m_inSpin);
  ioRow->addWidget(m_outSpin);
  auto *selRow = new QHBoxLayout();
  m_keepBtn = new QPushButton(QStringLiteral("Keep"), this);
  m_discardBtn = new QPushButton(QStringLiteral("Discard"), this);
  selRow->addWidget(m_keepBtn);
  selRow->addWidget(m_discardBtn);
  m_exportSelectedBtn = new QPushButton(QStringLiteral("Exportar seleccionados"), this);
  m_exportSelectedBtn->setObjectName(QStringLiteral("AccentButton"));
  m_exportSelectedBtn->setEnabled(false);
  lay->addWidget(m_reviewEmpty);
  lay->addWidget(m_reviewClips);
  lay->addLayout(ioRow);
  lay->addLayout(selRow);
  lay->addWidget(m_exportSelectedBtn);

  connect(importBtn, &QPushButton::clicked, this, &AutomatePanel::importRequested);
  connect(m_processBtn, &QPushButton::clicked, this, &AutomatePanel::onProcess);
  connect(cancelBtn, &QPushButton::clicked, this, &AutomatePanel::onCancel);
  connect(m_retryBtn, &QPushButton::clicked, this, &AutomatePanel::onRetry);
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
  connect(m_reviewClips, &QListWidget::itemSelectionChanged, this, [this] {
    auto *it = m_reviewClips->currentItem();
    if (!it)
      return;
    m_inSpin->setValue(it->data(Qt::UserRole + 1).toDouble());
    m_outSpin->setValue(it->data(Qt::UserRole + 2).toDouble());
  });
  connect(m_inSpin, &QDoubleSpinBox::editingFinished, this, &AutomatePanel::applySpinToCurrent);
  connect(m_outSpin, &QDoubleSpinBox::editingFinished, this, &AutomatePanel::applySpinToCurrent);
  connect(m_exportSelectedBtn, &QPushButton::clicked, this, &AutomatePanel::onExportSelected);
  connect(m_keepBtn, &QPushButton::clicked, this, &AutomatePanel::onKeepToggle);
  connect(m_discardBtn, &QPushButton::clicked, this, &AutomatePanel::onDiscard);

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
  m_jobsEmpty->setVisible(m_jobs->count() == 0);
  m_jobs->setVisible(m_jobs->count() > 0);
  const bool hasReview = m_reviewClips->count() > 0;
  m_reviewEmpty->setVisible(!hasReview);
  m_reviewClips->setVisible(hasReview);
  m_inSpin->setVisible(hasReview);
  m_outSpin->setVisible(hasReview);
  m_keepBtn->setVisible(hasReview);
  m_discardBtn->setVisible(hasReview);
}

void AutomatePanel::onProcess() {
  if (m_assetId.isEmpty()) {
    QMessageBox::information(this, QStringLiteral("Automatizar"),
                             QStringLiteral("Importa y selecciona un vídeo primero."));
    emit importRequested();
    return;
  }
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

void AutomatePanel::onRetry() {
  auto *item = m_jobs->currentItem();
  if (!item)
    return;
  const QString id = item->data(Qt::UserRole).toString();
  if (!EngineBridge::retryJob(id)) {
    QMessageBox::warning(this, QStringLiteral("Automatizar"),
                         EngineBridge::lastError().isEmpty()
                             ? QStringLiteral("Solo se reintentan jobs fallidos o cancelados.")
                             : EngineBridge::lastError());
    return;
  }
  emit jobActivity(QStringLiteral("Reintento encolado"));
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
  m_retryBtn->setEnabled(status == QLatin1String("failed") ||
                         status == QLatin1String("cancelled"));
  m_reviewClips->clear();
  const QJsonObject o = QJsonDocument::fromJson(result.toUtf8()).object();
  const QJsonArray clips = o.value(QStringLiteral("clips")).toArray();
  if (status == QLatin1String("awaiting_review") || status == QLatin1String("done")) {
    for (const QJsonValue &v : clips) {
      QString p;
      double a = 0;
      double b = 0;
      bool keep = true;
      if (v.isString()) {
        p = v.toString();
      } else {
        const QJsonObject c = v.toObject();
        p = c.value(QStringLiteral("path")).toString();
        a = c.value(QStringLiteral("start")).toDouble();
        b = c.value(QStringLiteral("end")).toDouble();
        keep = c.value(QStringLiteral("keep")).toBool(true);
      }
      auto *it = new QListWidgetItem(QFileInfo(p).fileName(), m_reviewClips);
      it->setData(Qt::UserRole, p);
      it->setData(Qt::UserRole + 1, a);
      it->setData(Qt::UserRole + 2, b);
      it->setCheckState(keep ? Qt::Checked : Qt::Unchecked);
      it->setText(QStringLiteral("%1  %2–%3s")
                      .arg(QFileInfo(p).fileName())
                      .arg(a, 0, 'f', 1)
                      .arg(b, 0, 'f', 1));
    }
    const QString out = o.value(QStringLiteral("output")).toString();
    if (!out.isEmpty() && m_reviewClips->count() == 0) {
      auto *it = new QListWidgetItem(QFileInfo(out).fileName(), m_reviewClips);
      it->setData(Qt::UserRole, out);
      it->setCheckState(Qt::Checked);
    }
  }
  m_exportSelectedBtn->setEnabled(status == QLatin1String("awaiting_review") &&
                                  m_reviewClips->count() > 0);
  if (status == QLatin1String("done")) {
    const QString out = o.value(QStringLiteral("output")).toString();
    if (!out.isEmpty()) {
      emit packReady(out);
      emit hydrateCaptions();
    }
  }
  updateEmptyState();
}

void AutomatePanel::applySpinToCurrent() {
  auto *it = m_reviewClips->currentItem();
  if (!it)
    return;
  it->setData(Qt::UserRole + 1, m_inSpin->value());
  it->setData(Qt::UserRole + 2, m_outSpin->value());
  const QString p = it->data(Qt::UserRole).toString();
  it->setText(QStringLiteral("%1  %2–%3s")
                  .arg(QFileInfo(p).fileName())
                  .arg(m_inSpin->value(), 0, 'f', 1)
                  .arg(m_outSpin->value(), 0, 'f', 1));
}

void AutomatePanel::onKeepToggle() {
  auto *it = m_reviewClips->currentItem();
  if (!it)
    return;
  it->setCheckState(Qt::Checked);
}

void AutomatePanel::onDiscard() {
  auto *it = m_reviewClips->currentItem();
  if (!it)
    return;
  it->setCheckState(Qt::Unchecked);
}

QJsonArray AutomatePanel::selectedClipsJson() const {
  QJsonArray arr;
  for (int i = 0; i < m_reviewClips->count(); ++i) {
    auto *it = m_reviewClips->item(i);
    QJsonObject o;
    o.insert(QStringLiteral("path"), it->data(Qt::UserRole).toString());
    o.insert(QStringLiteral("start"), it->data(Qt::UserRole + 1).toDouble());
    o.insert(QStringLiteral("end"), it->data(Qt::UserRole + 2).toDouble());
    o.insert(QStringLiteral("keep"), it->checkState() == Qt::Checked);
    arr.append(o);
  }
  return arr;
}

void AutomatePanel::onExportSelected() {
  auto *item = m_jobs->currentItem();
  if (!item)
    return;
  const QString id = item->data(Qt::UserRole).toString();
  const QString json = QString::fromUtf8(QJsonDocument(selectedClipsJson()).toJson(QJsonDocument::Compact));
  const QString pack = EngineBridge::resumeJob(id, json);
  if (pack.isEmpty()) {
    QMessageBox::warning(this, QStringLiteral("Revisión"), EngineBridge::lastError());
    return;
  }
  const QJsonObject o = QJsonDocument::fromJson(pack.toUtf8()).object();
  const QString out = o.value(QStringLiteral("output")).toString();
  if (!out.isEmpty()) {
    emit addResultToTimeline(out);
    emit packReady(out);
  }
  emit jobActivity(QStringLiteral("Clips exportados"));
  emit hydrateCaptions();
  refreshJobs();
}

void AutomatePanel::refreshJobs() {
  const QString json = EngineBridge::listJobsJson();
  const QJsonArray arr = QJsonDocument::fromJson(json.toUtf8()).array();
  const QString cur =
      m_jobs->currentItem() ? m_jobs->currentItem()->data(Qt::UserRole).toString() : QString();
  m_jobs->clear();
  int activePct = 0;
  QString activeText = QStringLiteral("Sin jobs activos");
  QString stepText;
  for (const QJsonValue &v : arr) {
    const QJsonObject o = v.toObject();
    const QString id = o.value(QStringLiteral("id")).toString();
    const QString preset = o.value(QStringLiteral("preset")).toString();
    const QString status = o.value(QStringLiteral("status")).toString();
    const int pct = int(o.value(QStringLiteral("progress")).toDouble() * 100);
    const QString result = o.value(QStringLiteral("result_json")).toString();
    const QString step = o.value(QStringLiteral("step")).toString();
    const QString error = o.value(QStringLiteral("error")).toString();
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

    QString line = QStringLiteral("%1 · %2 · %3%").arg(preset, statusEs).arg(pct);
    if (!step.isEmpty() && (status == QLatin1String("running") || status == QLatin1String("failed")))
      line += QStringLiteral(" · %1").arg(step);
    auto *item = new QListWidgetItem(line, m_jobs);
    item->setData(Qt::UserRole, id);
    item->setData(Qt::UserRole + 1, result);
    item->setData(Qt::UserRole + 2, status);
    if (!error.isEmpty())
      item->setToolTip(error);
    if (id == cur)
      m_jobs->setCurrentItem(item);
    if (status == QLatin1String("running") || status == QLatin1String("queued") ||
        status == QLatin1String("awaiting_review")) {
      activePct = pct;
      activeText = line;
      if (!step.isEmpty())
        stepText = QStringLiteral("Paso: %1").arg(step);
    }
    if (status == QLatin1String("failed") && !error.isEmpty())
      stepText = QStringLiteral("Error en %1: %2").arg(step, error);
    if (status == QLatin1String("done") && !result.isEmpty()) {
      const QJsonObject ro = QJsonDocument::fromJson(result.toUtf8()).object();
      const QString out = ro.value(QStringLiteral("output")).toString();
      if (!out.isEmpty())
        item->setToolTip(out);
    }
  }
  m_activeProgress->setValue(activePct);
  m_activeLabel->setText(activeText);
  m_stepLabel->setText(stepText);
  emit jobActivity(activeText);
  if (m_jobs->currentItem())
    onJobActivated();
  updateEmptyState();
}
