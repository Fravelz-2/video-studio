#include "ui/AutomatePanel.h"
#include "engine/EngineBridge.h"
#include "ui/DropZoneWidget.h"
#include "ui/JobCardWidget.h"
#include "ui/PanelHeader.h"
#include "ui/SectionFrame.h"

#include <QComboBox>
#include <QDesktopServices>
#include <QDoubleSpinBox>
#include <QFile>
#include <QFileDialog>
#include <QFileInfo>
#include <QDir>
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
#include <QScrollArea>
#include <QUrl>
#include <QVBoxLayout>

AutomatePanel::AutomatePanel(QWidget *parent) : QWidget(parent) {
  auto *scroll = new QScrollArea(this);
  scroll->setWidgetResizable(true);
  scroll->setFrameShape(QFrame::NoFrame);
  auto *content = new QWidget(scroll);
  auto *lay = new QVBoxLayout(content);
  lay->setContentsMargins(8, 8, 8, 8);
  lay->setSpacing(4);

  lay->addWidget(new PanelHeader(
      QStringLiteral("Automatizar"),
      QStringLiteral("Importa un vídeo, elige preset y procesa. Los jobs corren en segundo plano.")));

  // Sección Asset
  auto *assetSec = new SectionFrame(QStringLiteral("Asset"), content);
  auto *assetLay = new QVBoxLayout;
  m_dropZone = new DropZoneWidget;
  m_dropZone->setHint(QStringLiteral("Suelta un vídeo aquí\nLuego elige preset y Procesar."));
  m_assetLabel = new QLabel(QStringLiteral("Ningún asset seleccionado"));
  m_assetLabel->setObjectName(QStringLiteral("MutedLabel"));
  m_assetLabel->setWordWrap(true);
  m_empty = new QLabel(
      QStringLiteral("Selecciona un vídeo importado en el catálogo\no importa uno nuevo."));
  m_empty->setObjectName(QStringLiteral("EmptyHint"));
  m_empty->setWordWrap(true);
  assetLay->addWidget(m_dropZone);
  assetLay->addWidget(m_assetLabel);
  assetLay->addWidget(m_empty);
  assetSec->setContentLayout(assetLay);
  lay->addWidget(assetSec);

  // Sección Preset
  auto *presetSec = new SectionFrame(QStringLiteral("Preset"), content);
  auto *presetLay = new QVBoxLayout;
  m_preset = new QComboBox;
  m_preset->addItem(QStringLiteral("Talking Head"), QStringLiteral("talking-head-short"));
  m_preset->addItem(QStringLiteral("Talking Head (rápido, sin música)"),
                    QStringLiteral("talking-head-short-mvp"));
  m_preset->addItem(QStringLiteral("Solo silencio"), QStringLiteral("silence-only"));
  m_preset->addItem(QStringLiteral("Solo subtítulos"), QStringLiteral("captions-only"));
  m_preset->addItem(QStringLiteral("Clips de podcast"), QStringLiteral("podcast-clips"));
  m_preset->addItem(QStringLiteral("Highlights largos"), QStringLiteral("long-highlights"));
  presetLay->addWidget(new QLabel(QStringLiteral("Preset")));
  presetLay->addWidget(m_preset);
  m_language = new QLineEdit(QStringLiteral("auto"));
  m_language->setPlaceholderText(QStringLiteral("Idioma ASR (auto / es / en)"));
  presetLay->addWidget(new QLabel(QStringLiteral("Idioma ASR")));
  presetLay->addWidget(m_language);
  auto *bedRow = new QHBoxLayout;
  m_bedMusic = new QLineEdit;
  m_bedMusic->setPlaceholderText(QStringLiteral("Música de fondo (opcional)"));
  auto *bedBtn = new QPushButton(QStringLiteral("…"));
  bedBtn->setFixedWidth(36);
  bedRow->addWidget(m_bedMusic, 1);
  bedRow->addWidget(bedBtn);
  presetLay->addWidget(new QLabel(QStringLiteral("Música de fondo")));
  presetLay->addLayout(bedRow);
  m_processBtn = new QPushButton(QStringLiteral("Procesar con preset"));
  m_processBtn->setObjectName(QStringLiteral("AccentButton"));
  presetLay->addWidget(m_processBtn);
  presetSec->setContentLayout(presetLay);
  lay->addWidget(presetSec);

  // Sección Job activo
  auto *jobSec = new SectionFrame(QStringLiteral("Job activo"), content);
  auto *jobLay = new QVBoxLayout;
  m_jobCard = new JobCardWidget;
  m_activeLabel = new QLabel(QStringLiteral("Sin jobs activos"));
  m_activeLabel->setObjectName(QStringLiteral("MutedLabel"));
  m_stepLabel = new QLabel;
  m_stepLabel->setObjectName(QStringLiteral("MonoLabel"));
  m_stepLabel->setWordWrap(true);
  m_activeProgress = new QProgressBar;
  m_activeProgress->setRange(0, 100);
  m_activeProgress->setValue(0);
  auto *cancelBtn = new QPushButton(QStringLiteral("Cancelar job"));
  m_retryBtn = new QPushButton(QStringLiteral("Reintentar"));
  m_retryBtn->setEnabled(false);
  m_openEditorBtn = new QPushButton(QStringLiteral("Abrir en editor"));
  m_openEditorBtn->setEnabled(false);
  auto *jobBtnRow = new QHBoxLayout;
  jobBtnRow->addWidget(cancelBtn);
  jobBtnRow->addWidget(m_retryBtn);
  jobBtnRow->addWidget(m_openEditorBtn);
  jobLay->addWidget(m_jobCard);
  jobLay->addWidget(m_activeLabel);
  jobLay->addWidget(m_stepLabel);
  jobLay->addWidget(m_activeProgress);
  jobLay->addLayout(jobBtnRow);
  jobSec->setContentLayout(jobLay);
  lay->addWidget(jobSec);

  // Cola
  auto *queueSec = new SectionFrame(QStringLiteral("Cola de jobs"), content);
  auto *queueLay = new QVBoxLayout;
  m_jobsEmpty = new QLabel(
      QStringLiteral("La cola está vacía.\nProcesa un preset para ver el progreso aquí."));
  m_jobsEmpty->setObjectName(QStringLiteral("EmptyHint"));
  m_jobsEmpty->setWordWrap(true);
  m_jobs = new QListWidget;
  m_jobs->setMinimumHeight(80);
  queueLay->addWidget(m_jobsEmpty);
  queueLay->addWidget(m_jobs, 1);
  queueSec->setContentLayout(queueLay);
  lay->addWidget(queueSec);

  // Revisión
  auto *reviewSec = new SectionFrame(QStringLiteral("Revisión de clips"), content);
  auto *reviewLay = new QVBoxLayout;
  m_reviewEmpty = new QLabel(
      QStringLiteral("Cuando un job C (podcast / highlights) pida revisión, los clips aparecen aquí."));
  m_reviewEmpty->setObjectName(QStringLiteral("EmptyHint"));
  m_reviewEmpty->setWordWrap(true);
  m_reviewClips = new QListWidget;
  m_reviewClips->setMaximumHeight(140);
  auto *ioRow = new QHBoxLayout;
  m_inSpin = new QDoubleSpinBox;
  m_outSpin = new QDoubleSpinBox;
  m_inSpin->setDecimals(2);
  m_outSpin->setDecimals(2);
  m_inSpin->setRange(0, 36000);
  m_outSpin->setRange(0, 36000);
  m_inSpin->setPrefix(QStringLiteral("in "));
  m_outSpin->setPrefix(QStringLiteral("out "));
  ioRow->addWidget(m_inSpin);
  ioRow->addWidget(m_outSpin);
  auto *selRow = new QHBoxLayout;
  m_keepBtn = new QPushButton(QStringLiteral("Conservar"));
  m_discardBtn = new QPushButton(QStringLiteral("Descartar"));
  selRow->addWidget(m_keepBtn);
  selRow->addWidget(m_discardBtn);
  m_exportSelectedBtn = new QPushButton(QStringLiteral("Exportar seleccionados"));
  m_exportSelectedBtn->setObjectName(QStringLiteral("AccentButton"));
  m_exportSelectedBtn->setEnabled(false);
  reviewLay->addWidget(m_reviewEmpty);
  reviewLay->addWidget(m_reviewClips);
  reviewLay->addLayout(ioRow);
  reviewLay->addLayout(selRow);
  reviewLay->addWidget(m_exportSelectedBtn);
  reviewSec->setContentLayout(reviewLay);
  lay->addWidget(reviewSec);

  auto *exportsBtn = new QPushButton(QStringLiteral("Abrir carpeta exports"));
  exportsBtn->setObjectName(QStringLiteral("LinkButton"));
  lay->addWidget(exportsBtn);
  lay->addStretch();

  scroll->setWidget(content);
  auto *root = new QVBoxLayout(this);
  root->setContentsMargins(0, 0, 0, 0);
  root->addWidget(scroll);

  connect(m_dropZone, &DropZoneWidget::importClicked, this, &AutomatePanel::importRequested);
  connect(m_dropZone, &DropZoneWidget::filesDropped, this,
          [this](const QStringList &) { emit importRequested(); });
  connect(m_processBtn, &QPushButton::clicked, this, &AutomatePanel::onProcess);
  connect(cancelBtn, &QPushButton::clicked, this, &AutomatePanel::onCancel);
  connect(m_retryBtn, &QPushButton::clicked, this, &AutomatePanel::onRetry);
  connect(m_openEditorBtn, &QPushButton::clicked, this, &AutomatePanel::onOpenInEditor);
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
  connect(m_inSpin, &QDoubleSpinBox::editingFinished, this, [this] {
    applySpinToCurrent();
    persistReview();
  });
  connect(m_outSpin, &QDoubleSpinBox::editingFinished, this, [this] {
    applySpinToCurrent();
    persistReview();
  });
  connect(m_keepBtn, &QPushButton::clicked, this, [this] {
    onKeepToggle();
    persistReview();
  });
  connect(m_discardBtn, &QPushButton::clicked, this, [this] {
    onDiscard();
    persistReview();
  });
  connect(m_exportSelectedBtn, &QPushButton::clicked, this, &AutomatePanel::onExportSelected);

  updateEmptyState();
}

void AutomatePanel::setSelectedAssetId(const QString &assetId) {
  m_assetId = assetId;
  if (assetId.isEmpty()) {
    m_assetLabel->setText(QStringLiteral("Ningún asset seleccionado"));
    if (m_dropZone)
      m_dropZone->clearAsset();
  } else {
    m_assetLabel->setText(QStringLiteral("Asset: %1").arg(assetId.left(12) + QStringLiteral("…")));
    if (m_dropZone)
      m_dropZone->setAssetName(m_assetLabel->text());
  }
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
  const QString preset = m_preset->currentData().toString();
  const QJsonObject doc =
      QJsonDocument::fromJson(EngineBridge::doctorJson().toUtf8()).object();
  const bool needsAsr = preset == QLatin1String("captions-only") ||
                        preset == QLatin1String("talking-head-short") ||
                        preset == QLatin1String("talking-head-short-mvp") ||
                        preset == QLatin1String("podcast-clips") ||
                        preset == QLatin1String("long-highlights");
  if (needsAsr && !doc.value(QStringLiteral("whisper")).toBool()) {
    QMessageBox::warning(
        this, QStringLiteral("Whisper no instalado"),
        QStringLiteral("Este preset requiere faster-whisper.\n\n"
                       "pip install -r apps/linux-studio/python/requirements.txt\n"
                       "o ejecuta: ./scripts/setup-sidecars.sh"));
    return;
  }
  if (!m_bedMusic->text().trimmed().isEmpty()) {
    const QString dest = EngineBridge::dataRoot() + QStringLiteral("/music/bed.mp3");
    QDir().mkpath(QFileInfo(dest).absolutePath());
    QFile::remove(dest);
    if (!QFile::copy(m_bedMusic->text().trimmed(), dest)) {
      QMessageBox::warning(this, QStringLiteral("Automatizar"),
                           QStringLiteral("No se pudo copiar la música de fondo a %1").arg(dest));
      return;
    }
  }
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

void AutomatePanel::persistReview() {
  auto *item = m_jobs->currentItem();
  if (!item)
    return;
  if (item->data(Qt::UserRole + 2).toString() != QLatin1String("awaiting_review"))
    return;
  applySpinToCurrent();
  const QString id = item->data(Qt::UserRole).toString();
  const QString json =
      QString::fromUtf8(QJsonDocument(selectedClipsJson()).toJson(QJsonDocument::Compact));
  EngineBridge::updateJobReview(id, json);
}

void AutomatePanel::onOpenInEditor() {
  auto *item = m_jobs->currentItem();
  if (!item)
    return;
  const QJsonObject o =
      QJsonDocument::fromJson(item->data(Qt::UserRole + 1).toString().toUtf8()).object();
  const QString out = o.value(QStringLiteral("output")).toString();
  const QString zip = o.value(QStringLiteral("zip")).toString();
  const QString srt = o.value(QStringLiteral("srt")).toString();
  const QString jobId = item->data(Qt::UserRole).toString();
  const QString preset = item->data(Qt::UserRole + 3).toString();
  if (out.isEmpty()) {
    QMessageBox::information(this, QStringLiteral("Editor"),
                             QStringLiteral("Este job no tiene export listo."));
    return;
  }
  emit openInEditor(out, srt, jobId, preset);
  if (!zip.isEmpty())
    QDesktopServices::openUrl(QUrl::fromLocalFile(QFileInfo(zip).absolutePath()));
  emit jobActivity(QStringLiteral("Resultado en timeline"));
}

void AutomatePanel::onJobActivated() {
  auto *item = m_jobs->currentItem();
  if (!item)
    return;
  const QString result = item->data(Qt::UserRole + 1).toString();
  const QString status = item->data(Qt::UserRole + 2).toString();
  const QJsonObject o = QJsonDocument::fromJson(result.toUtf8()).object();
  m_retryBtn->setEnabled(status == QLatin1String("failed") ||
                         status == QLatin1String("cancelled"));
  m_openEditorBtn->setEnabled(status == QLatin1String("done") &&
                              !o.value(QStringLiteral("output")).toString().isEmpty());
  m_reviewClips->clear();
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
  applySpinToCurrent();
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
    const QString srt = o.value(QStringLiteral("srt")).toString();
    const QString preset = item->data(Qt::UserRole + 3).toString();
    emit openInEditor(out, srt, id, preset);
  }
  emit jobActivity(QStringLiteral("Clips exportados"));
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
  QString activePreset;
  QString activeStatusEs;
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
    item->setData(Qt::UserRole + 3, preset);
    if (!error.isEmpty())
      item->setToolTip(error);
    if (id == cur)
      m_jobs->setCurrentItem(item);
    if (status == QLatin1String("running") || status == QLatin1String("queued") ||
        status == QLatin1String("awaiting_review")) {
      activePct = pct;
      activeText = line;
      activePreset = preset;
      activeStatusEs = statusEs;
      if (!step.isEmpty())
        stepText = QStringLiteral("Paso: %1").arg(step);
    }
    if (status == QLatin1String("failed") && !error.isEmpty())
      stepText = QStringLiteral("Error en %1: %2").arg(step, error);
    if (status == QLatin1String("done") && !result.isEmpty()) {
      const QJsonObject ro = QJsonDocument::fromJson(result.toUtf8()).object();
      const QString out = ro.value(QStringLiteral("output")).toString();
      const QJsonObject stats = ro.value(QStringLiteral("stats")).toObject();
      const double ttfps = stats.value(QStringLiteral("ttfpsSec")).toDouble();
      QString tip = out;
      if (ttfps > 0.0) {
        tip += QStringLiteral("\nTTFPS: %1 s").arg(ttfps, 0, 'f', 1);
        emit ttfpsUpdated(ttfps);
      }
      if (!tip.isEmpty())
        item->setToolTip(tip);
    }
  }
  m_activeProgress->setValue(activePct);
  m_activeLabel->setText(activeText);
  m_stepLabel->setText(stepText);
  if (m_jobCard) {
    if (activePreset.isEmpty())
      m_jobCard->setJob(QStringLiteral("—"), activeText, activePct, stepText);
    else
      m_jobCard->setJob(activePreset, activeStatusEs, activePct, stepText);
  }
  emit jobActivity(activeText);
  if (m_jobs->currentItem())
    onJobActivated();
  updateEmptyState();
}
