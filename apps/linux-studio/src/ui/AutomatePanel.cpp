#include "ui/AutomatePanel.h"
#include "engine/EngineBridge.h"
#include "ui/DoctorCache.h"
#include "ui/DropZoneWidget.h"
#include "ui/JobCardWidget.h"
#include "ui/PanelHeader.h"
#include "ui/SectionFrame.h"
#include "ui/Theme.h"

#include <QCheckBox>
#include <QComboBox>
#include <QDesktopServices>
#include <QDoubleSpinBox>
#include <QFile>
#include <QFileDialog>
#include <QFileInfo>
#include <QDir>
#include <QFrame>
#include <QHBoxLayout>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QListWidgetItem>
#include <QMessageBox>
#include <QPushButton>
#include <QScrollArea>
#include <QSignalBlocker>
#include <QUrl>
#include <QVBoxLayout>
#include <QWidget>

namespace {
QString stepLabelEs(const QString &step) {
  if (step == QLatin1String("probe"))
    return QStringLiteral("Analizar");
  if (step == QLatin1String("silence-cut"))
    return QStringLiteral("Cortar silencios");
  if (step == QLatin1String("transcribe"))
    return QStringLiteral("Transcribir");
  if (step == QLatin1String("fit-vertical"))
    return QStringLiteral("Ajustar vertical");
  if (step == QLatin1String("burn-captions"))
    return QStringLiteral("Quemar subtítulos");
  if (step == QLatin1String("thumbnail"))
    return QStringLiteral("Miniatura");
  if (step == QLatin1String("export"))
    return QStringLiteral("Exportar");
  if (step == QLatin1String("noise-reduce"))
    return QStringLiteral("Reducir ruido");
  if (step == QLatin1String("auto-zoom"))
    return QStringLiteral("Zoom fijo 1.06×");
  if (step == QLatin1String("bed-music"))
    return QStringLiteral("Cama de música");
  if (step == QLatin1String("copywriting"))
    return QStringLiteral("Copy heurístico");
  if (step == QLatin1String("highlight-detect"))
    return QStringLiteral("Tramos con voz");
  if (step == QLatin1String("clip-batch"))
    return QStringLiteral("Recortar clips");
  return step;
}
} // namespace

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
      QStringLiteral("Copy y highlights son heurísticos (no LLM). Las tareas corren en segundo plano.")));

  // Sección Asset
  auto *assetSec = new SectionFrame(QStringLiteral("Recurso"), content);
  auto *assetLay = new QVBoxLayout;
  m_dropZone = new DropZoneWidget;
  m_dropZone->setHint(QStringLiteral("Suelta un vídeo aquí\nLuego elige preset y Procesar."));
  m_asrBanner = new QLabel;
  m_asrBanner->setWordWrap(true);
  // Es un requisito que falta, no una nota al pie: debe verse.
  vs::theme::setTone(m_asrBanner, "danger");
  m_asrBanner->setVisible(false);
  m_assetLabel = new QLabel(
      QStringLiteral("Suelta un vídeo arriba o selecciónalo en Medios."));
  m_assetLabel->setObjectName(QStringLiteral("MutedLabel"));
  m_assetLabel->setWordWrap(true);
  assetLay->addWidget(m_dropZone);
  assetLay->addWidget(m_asrBanner);
  assetLay->addWidget(m_assetLabel);
  assetSec->setContentLayout(assetLay);
  lay->addWidget(assetSec);

  // Sección Preajuste
  auto *presetSec = new SectionFrame(QStringLiteral("Preajuste"), content);
  auto *presetLay = new QVBoxLayout;
  m_preset = new QComboBox;
  m_preset->addItem(QStringLiteral("Vídeo hablado (heurística, sin LLM)"),
                    QStringLiteral("talking-head-short"));
  m_preset->addItem(QStringLiteral("Vídeo hablado (rápido, sin música)"),
                    QStringLiteral("talking-head-short-mvp"));
  m_preset->addItem(QStringLiteral("Solo silencio"), QStringLiteral("silence-only"));
  m_preset->addItem(QStringLiteral("Solo subtítulos"), QStringLiteral("captions-only"));
  m_preset->addItem(QStringLiteral("Clips de podcast (tramos con voz)"),
                    QStringLiteral("podcast-clips"));
  m_preset->addItem(QStringLiteral("Momentos destacados (tramos con voz)"),
                    QStringLiteral("long-highlights"));
  presetLay->addWidget(new QLabel(QStringLiteral("Preajuste")));
  presetLay->addWidget(m_preset);
  m_language = new QComboBox;
  m_language->addItem(QStringLiteral("Detectar automáticamente"), QStringLiteral("auto"));
  m_language->addItem(QStringLiteral("Español"), QStringLiteral("es"));
  m_language->addItem(QStringLiteral("Inglés"), QStringLiteral("en"));
  presetLay->addWidget(new QLabel(QStringLiteral("Idioma")));
  presetLay->addWidget(m_language);
  m_useBed = new QCheckBox(QStringLiteral("Usar cama de música (bed.mp3)"));
  m_useBed->setChecked(true);
  auto *bedRow = new QHBoxLayout;
  m_bedMusic = new QLineEdit;
  m_bedMusic->setPlaceholderText(QStringLiteral("Opcional: archivo que reemplaza bed.mp3"));
  auto *bedBtn = new QPushButton(QStringLiteral("…"));
  bedBtn->setFixedWidth(36);
  bedRow->addWidget(m_bedMusic, 1);
  bedRow->addWidget(bedBtn);
  m_bedBox = new QWidget;
  auto *bedBoxLay = new QVBoxLayout(m_bedBox);
  bedBoxLay->setContentsMargins(0, 0, 0, 0);
  bedBoxLay->addWidget(m_useBed);
  bedBoxLay->addLayout(bedRow);
  presetLay->addWidget(m_bedBox);
  m_processBtn = new QPushButton(QStringLiteral("Procesar con preajuste"));
  m_processBtn->setObjectName(QStringLiteral("AccentButton"));
  presetLay->addWidget(m_processBtn);
  presetSec->setContentLayout(presetLay);
  lay->addWidget(presetSec);

  // Sección Job activo
  auto *jobSec = new SectionFrame(QStringLiteral("Tarea activa"), content);
  auto *jobLay = new QVBoxLayout;
  m_jobCard = new JobCardWidget;
  auto *cancelBtn = new QPushButton(QStringLiteral("Cancelar tarea"));
  m_cancelBtn = cancelBtn;
  m_cancelBtn->setEnabled(false);
  m_retryBtn = new QPushButton(QStringLiteral("Reintentar"));
  m_retryBtn->setEnabled(false);
  m_openEditorBtn = new QPushButton(QStringLiteral("Abrir en editor"));
  m_openEditorBtn->setEnabled(false);
  auto *jobBtnRow = new QHBoxLayout;
  jobBtnRow->addWidget(cancelBtn);
  jobBtnRow->addWidget(m_retryBtn);
  jobBtnRow->addWidget(m_openEditorBtn);
  jobLay->addWidget(m_jobCard);
  jobLay->addLayout(jobBtnRow);
  jobSec->setContentLayout(jobLay);
  lay->addWidget(jobSec);

  // Historial
  auto *queueSec = new SectionFrame(QStringLiteral("Historial"), content);
  auto *queueLay = new QVBoxLayout;
  m_jobsEmpty = new QLabel(
      QStringLiteral("No hay tareas todavía.\nEl progreso de la tarea activa está arriba."));
  m_jobsEmpty->setObjectName(QStringLiteral("EmptyHint"));
  m_jobsEmpty->setWordWrap(true);
  m_jobs = new QListWidget;
  m_jobs->setMinimumHeight(80);
  queueLay->addWidget(m_jobsEmpty);
  queueLay->addWidget(m_jobs, 1);
  queueSec->setContentLayout(queueLay);
  lay->addWidget(queueSec);

  // Revisión
  m_reviewSection = new SectionFrame(QStringLiteral("Revisión de clips"), content);
  auto *reviewLay = new QVBoxLayout;
  m_reviewEmpty = new QLabel(
      QStringLiteral("Cuando un preset de clips (podcast / highlights) pida revisión, aparecen aquí."));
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
  m_inSpin->setPrefix(QStringLiteral("Entrada "));
  m_outSpin->setPrefix(QStringLiteral("Salida "));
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
  m_reviewSection->setContentLayout(reviewLay);
  m_reviewSection->setVisible(false);
  lay->addWidget(m_reviewSection);

  auto *exportsBtn = new QPushButton(QStringLiteral("Abrir carpeta exports"));
  exportsBtn->setObjectName(QStringLiteral("LinkButton"));
  lay->addWidget(exportsBtn);
  lay->addStretch();

  scroll->setWidget(content);
  auto *root = new QVBoxLayout(this);
  root->setContentsMargins(0, 0, 0, 0);
  root->addWidget(scroll);

  connect(m_preset, &QComboBox::currentIndexChanged, this, &AutomatePanel::updateBedVisibility);
  connect(m_dropZone, &DropZoneWidget::importClicked, this, &AutomatePanel::importRequested);
  connect(m_dropZone, &DropZoneWidget::filesDropped, this,
          [this](const QStringList &paths) { emit importPathsRequested(paths); });
  connect(m_processBtn, &QPushButton::clicked, this, &AutomatePanel::onProcess);
  connect(cancelBtn, &QPushButton::clicked, this, &AutomatePanel::onCancel);
  connect(m_retryBtn, &QPushButton::clicked, this, &AutomatePanel::onRetry);
  connect(m_openEditorBtn, &QPushButton::clicked, this, &AutomatePanel::onOpenInEditor);
  connect(exportsBtn, &QPushButton::clicked, this, &AutomatePanel::onOpenExports);
  connect(bedBtn, &QPushButton::clicked, this, [this] {
    const QString f = QFileDialog::getOpenFileName(
        this, QStringLiteral("Música de fondo"), QString(),
        QStringLiteral("Audio (*.mp3 *.wav *.m4a);;Todos (*)"));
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
  connect(m_reviewClips, &QListWidget::itemChanged, this, [this](QListWidgetItem *) {
    persistReview();
  });
  connect(m_exportSelectedBtn, &QPushButton::clicked, this, &AutomatePanel::onExportSelected);

  updateBedVisibility();
  updateEmptyState();
}

void AutomatePanel::setSelectedAssetId(const QString &assetId, const QString &displayName) {
  m_assetId = assetId;
  if (assetId.isEmpty()) {
    m_assetLabel->setText(QStringLiteral("Suelta un vídeo arriba o selecciónalo en Medios."));
    if (m_dropZone)
      m_dropZone->clearAsset();
  } else {
    const QString name = displayName.isEmpty() ? assetId : displayName;
    m_assetLabel->setText(QStringLiteral("Recurso: %1").arg(name));
    if (m_dropZone)
      m_dropZone->setAssetName(name);
  }
  updateEmptyState();
}

void AutomatePanel::updateEmptyState() {
  m_jobsEmpty->setVisible(m_jobs->count() == 0);
  m_jobs->setVisible(m_jobs->count() > 0);
  const bool hasReview = hasAwaitingReview();
  if (m_reviewSection)
    m_reviewSection->setVisible(hasReview);
  m_reviewEmpty->setVisible(hasReview && m_reviewClips->count() == 0);
  m_reviewClips->setVisible(hasReview && m_reviewClips->count() > 0);
  m_inSpin->setVisible(hasReview && m_reviewClips->count() > 0);
  m_outSpin->setVisible(hasReview && m_reviewClips->count() > 0);
  m_keepBtn->setVisible(hasReview && m_reviewClips->count() > 0);
  m_discardBtn->setVisible(hasReview && m_reviewClips->count() > 0);
  // Este refresco es periódico: el sondeo va al pool y el banner se actualiza
  // cuando llegue, nunca bloqueando el tick.
  vs::doctor::refresh(this, [this](const QJsonObject &doc) {
    if (!m_asrBanner)
      return;
    m_asrBanner->setVisible(!doc.value(QStringLiteral("whisper")).toBool());
    m_asrBanner->setText(
        QStringLiteral("Falta Whisper. Instálalo con Ayuda → Doctor antes de presets con "
                       "transcripción."));
  });
}

void AutomatePanel::updateBedVisibility() {
  const bool show =
      m_preset && m_preset->currentData().toString() == QLatin1String("talking-head-short");
  if (m_bedBox)
    m_bedBox->setVisible(show);
}

bool AutomatePanel::hasAwaitingReview() const {
  const QString id = activeJobId();
  if (id.isEmpty() || !m_jobs)
    return false;
  for (int i = 0; i < m_jobs->count(); ++i) {
    auto *it = m_jobs->item(i);
    if (it->data(Qt::UserRole).toString() == id)
      return it->data(Qt::UserRole + 2).toString() == QLatin1String("awaiting_review");
  }
  return false;
}

bool AutomatePanel::needsJobPolling() const {
  if (!m_jobs)
    return false;
  for (int i = 0; i < m_jobs->count(); ++i) {
    const QString s = m_jobs->item(i)->data(Qt::UserRole + 2).toString();
    if (s == QLatin1String("running") || s == QLatin1String("queued") ||
        s == QLatin1String("awaiting_review"))
      return true;
  }
  return false;
}

void AutomatePanel::onProcess() {
  if (m_assetId.isEmpty()) {
    QMessageBox::information(this, QStringLiteral("Automatizar"),
                             QStringLiteral("Importa y selecciona un vídeo primero."));
    emit importRequested();
    return;
  }
  const QString preset = m_preset->currentData().toString();
  const bool needsAsr = preset == QLatin1String("captions-only") ||
                        preset == QLatin1String("talking-head-short") ||
                        preset == QLatin1String("talking-head-short-mvp") ||
                        preset == QLatin1String("podcast-clips") ||
                        preset == QLatin1String("long-highlights");
  if (!needsAsr) {
    enqueueSelectedPreset(preset);
    return;
  }
  setProcessPending(true);
  vs::doctor::refresh(this, [this, preset](const QJsonObject &doc) {
    setProcessPending(false);
    if (!doc.value(QStringLiteral("whisper")).toBool()) {
      QMessageBox::warning(
          this, QStringLiteral("Whisper no instalado"),
          QStringLiteral("Este preset requiere transcripción (faster-whisper).\n"
                         "Usa Ayuda → Doctor e Instalar sidecars."));
      return;
    }
    enqueueSelectedPreset(preset);
  });
}

void AutomatePanel::setProcessPending(bool pending) {
  m_processPending = pending;
  if (m_processBtn) {
    m_processBtn->setEnabled(!pending);
    m_processBtn->setText(pending ? QStringLiteral("Comprobando…")
                                  : QStringLiteral("Procesar con preajuste"));
  }
}

void AutomatePanel::enqueueSelectedPreset(const QString &preset) {
  if (m_useBed && m_useBed->isChecked() && m_bedBox && m_bedBox->isVisible() &&
      !m_bedMusic->text().trimmed().isEmpty()) {
    const QString dest = EngineBridge::dataRoot() + QStringLiteral("/music/bed.mp3");
    QDir().mkpath(QFileInfo(dest).absolutePath());
    if (QFile::exists(dest)) {
      QMessageBox box(this);
      box.setWindowTitle(QStringLiteral("Música de fondo"));
      box.setText(QStringLiteral("¿Reemplazar bed.mp3 por este archivo?"));
      auto *yes = box.addButton(QStringLiteral("Reemplazar"), QMessageBox::YesRole);
      box.addButton(QStringLiteral("Cancelar"), QMessageBox::RejectRole);
      box.exec();
      if (box.clickedButton() != yes)
        return;
    }
    QFile::remove(dest);
    if (!QFile::copy(m_bedMusic->text().trimmed(), dest)) {
      QMessageBox::warning(this, QStringLiteral("Automatizar"),
                           QStringLiteral("No se pudo copiar la música de fondo a %1").arg(dest));
      return;
    }
  }
  const QString lang = m_language->currentData().toString();
  const bool skipBed =
      !m_bedBox || !m_bedBox->isVisible() || !m_useBed || !m_useBed->isChecked();
  const QString job = EngineBridge::enqueueJob(m_assetId, preset, lang, skipBed);
  if (job.isEmpty()) {
    QMessageBox::warning(this, QStringLiteral("Automatizar"), EngineBridge::lastError());
    return;
  }
  emit jobActivity(QStringLiteral("Tarea encolada %1").arg(job.left(8)));
  m_activeJobId = job;
  refreshJobs();
}

QString AutomatePanel::activeJobId() const {
  if (m_jobCard && !m_jobCard->jobId().isEmpty())
    return m_jobCard->jobId();
  if (m_jobs->currentItem())
    return m_jobs->currentItem()->data(Qt::UserRole).toString();
  return m_activeJobId;
}

void AutomatePanel::onCancel() {
  const QString id = activeJobId();
  if (id.isEmpty())
    return;
  if (!EngineBridge::cancelJob(id))
    QMessageBox::warning(this, QStringLiteral("Automatizar"), EngineBridge::lastError());
  refreshJobs();
}

void AutomatePanel::onRetry() {
  const QString id = activeJobId();
  if (id.isEmpty())
    return;
  if (!EngineBridge::retryJob(id)) {
    QMessageBox::warning(this, QStringLiteral("Automatizar"),
                         EngineBridge::lastError().isEmpty()
                             ? QStringLiteral("Solo se reintentan tareas fallidas o canceladas.")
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
  if (!EngineBridge::updateJobReview(id, json)) {
    // Sin esto la selección de clips se perdía en silencio al cambiar de job.
    emit jobActivity(QStringLiteral("No se pudo guardar la revisión: %1")
                         .arg(EngineBridge::lastError()));
  }
}

void AutomatePanel::onOpenInEditor() {
  QString jobId = m_jobCard ? m_jobCard->jobId() : QString();
  QListWidgetItem *item = nullptr;
  if (!jobId.isEmpty() && m_jobs) {
    for (int i = 0; i < m_jobs->count(); ++i) {
      if (m_jobs->item(i)->data(Qt::UserRole).toString() == jobId) {
        item = m_jobs->item(i);
        break;
      }
    }
  }
  if (!item)
    item = m_jobs->currentItem();
  if (!item && !m_activeJobId.isEmpty()) {
    for (int i = 0; i < m_jobs->count(); ++i) {
      if (m_jobs->item(i)->data(Qt::UserRole).toString() == m_activeJobId) {
        item = m_jobs->item(i);
        break;
      }
    }
  }
  if (!item)
    return;
  const QJsonObject o =
      QJsonDocument::fromJson(item->data(Qt::UserRole + 1).toString().toUtf8()).object();
  const QString out = o.value(QStringLiteral("output")).toString();
  const QString srt = o.value(QStringLiteral("srt")).toString();
  jobId = item->data(Qt::UserRole).toString();
  const QString preset = item->data(Qt::UserRole + 3).toString();
  if (out.isEmpty()) {
    QMessageBox::information(this, QStringLiteral("Editor"),
                             QStringLiteral("Esta tarea no tiene export listo."));
    return;
  }
  emit openInEditor(out, srt, jobId, preset);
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
  if (m_cancelBtn)
    m_cancelBtn->setEnabled(status == QLatin1String("running") ||
                            status == QLatin1String("queued"));
  m_openEditorBtn->setEnabled(status == QLatin1String("done") &&
                              !o.value(QStringLiteral("output")).toString().isEmpty());
  m_reviewClips->clear();
  QSignalBlocker blocker(m_reviewClips);
  const QJsonArray clips = o.value(QStringLiteral("clips")).toArray();
  if (status == QLatin1String("awaiting_review")) {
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
  if (json == m_lastJobsJson)
    return;
  m_lastJobsJson = json;
  const QJsonArray arr = QJsonDocument::fromJson(json.toUtf8()).array();
  QString cur =
      m_jobs->currentItem() ? m_jobs->currentItem()->data(Qt::UserRole).toString() : QString();
  if (cur.isEmpty())
    cur = m_activeJobId;
  m_jobs->clear();
  int activePct = 0;
  QString activeText = QStringLiteral("Sin tareas activas");
  QString stepText;
  QString activePreset;
  QString activeStatusEs;
  QString activeError;
  QString cardJobId;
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

    const QString stepEs = stepLabelEs(step);
    QString line = QStringLiteral("%1 · %2").arg(preset, statusEs);
    if (!stepEs.isEmpty() && (status == QLatin1String("running") || status == QLatin1String("failed")))
      line += QStringLiteral(" · %1").arg(stepEs);
    auto *item = new QListWidgetItem(line, m_jobs);
    item->setData(Qt::UserRole, id);
    item->setData(Qt::UserRole + 1, result);
    item->setData(Qt::UserRole + 2, status);
    item->setData(Qt::UserRole + 3, preset);
    if (!error.isEmpty())
      item->setToolTip(error);
    if (id == cur)
      m_jobs->setCurrentItem(item);
    const bool cardWorthy = status == QLatin1String("running") ||
                            status == QLatin1String("queued") ||
                            status == QLatin1String("awaiting_review") ||
                            status == QLatin1String("failed") || status == QLatin1String("done") ||
                            status == QLatin1String("cancelled");
    // Card follows selection (cur) or active job — never an arbitrary later row.
    const bool isPreferred = !cur.isEmpty() ? id == cur : id == m_activeJobId;
    if (cardWorthy && isPreferred) {
      activePct = pct;
      activeText = line;
      activePreset = preset;
      activeStatusEs = statusEs;
      cardJobId = id;
      stepText.clear();
      activeError.clear();
      if (!stepEs.isEmpty())
        stepText = QStringLiteral("Paso: %1").arg(stepEs);
      if (status == QLatin1String("failed") && !error.isEmpty()) {
        stepText = QStringLiteral("Error en %1: %2").arg(stepEs.isEmpty() ? step : stepEs, error);
        activeError = error;
      }
      if (status == QLatin1String("done") && !result.isEmpty()) {
        const QJsonObject ro = QJsonDocument::fromJson(result.toUtf8()).object();
        const QJsonArray warns = ro.value(QStringLiteral("warnings")).toArray();
        QStringList wlines;
        for (const QJsonValue &w : warns)
          wlines.append(w.toString());
        if (!wlines.isEmpty())
          activeError = QStringLiteral("Aviso: %1").arg(wlines.join(QStringLiteral(" · ")));
      }
    }
    if (status == QLatin1String("done") && !result.isEmpty()) {
      const QJsonObject ro = QJsonDocument::fromJson(result.toUtf8()).object();
      const QString out = ro.value(QStringLiteral("output")).toString();
      const QJsonObject stats = ro.value(QStringLiteral("stats")).toObject();
      const double ttfps = stats.value(QStringLiteral("ttfpsSec")).toDouble();
      QString tip = out;
      if (ttfps > 0.0) {
        tip += QStringLiteral("\nÚltimo Auto: %1 s").arg(ttfps, 0, 'f', 1);
        emit ttfpsUpdated(ttfps);
      }
      if (!tip.isEmpty())
        item->setToolTip(tip);
    }
  }
  if (!cur.isEmpty() && !m_jobs->currentItem()) {
    for (int i = 0; i < m_jobs->count(); ++i) {
      if (m_jobs->item(i)->data(Qt::UserRole).toString() == cur) {
        m_jobs->setCurrentItem(m_jobs->item(i));
        break;
      }
    }
  }
  if (m_jobCard) {
    if (activePreset.isEmpty())
      m_jobCard->setJob({}, QStringLiteral("—"), activeText, activePct, stepText, activeError);
    else
      m_jobCard->setJob(cardJobId, activePreset, activeStatusEs, activePct, stepText, activeError);
  }
  const QString activeStatus =
      m_jobs->currentItem() ? m_jobs->currentItem()->data(Qt::UserRole + 2).toString() : QString();
  if (m_cancelBtn)
    m_cancelBtn->setEnabled(activeStatus == QLatin1String("running") ||
                            activeStatus == QLatin1String("queued"));
  if (m_retryBtn && !m_jobs->currentItem())
    m_retryBtn->setEnabled(false);
  if (m_openEditorBtn && !m_jobs->currentItem())
    m_openEditorBtn->setEnabled(false);
  const QString fp =
      m_jobs->currentItem()
          ? m_jobs->currentItem()->data(Qt::UserRole).toString() +
                m_jobs->currentItem()->data(Qt::UserRole + 2).toString()
          : QString();
  if (fp != m_reviewFingerprint) {
    m_reviewFingerprint = fp;
    if (m_jobs->currentItem())
      onJobActivated();
  }
  updateEmptyState();
}
