#include "ui/ExportDialog.h"

#include <QCheckBox>
#include <QCloseEvent>
#include <QComboBox>
#include <QFormLayout>
#include <QHBoxLayout>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QProgressBar>
#include <QPushButton>
#include <QVBoxLayout>

namespace {

QString kindLabel(vs::ExportKind k) {
  switch (k) {
  case vs::ExportKind::Sequence:
    return QStringLiteral("Secuencia");
  case vs::ExportKind::Clip:
    return QStringLiteral("Clip");
  case vs::ExportKind::AudioOnly:
    return QStringLiteral("Audio");
  case vs::ExportKind::Thumbnail:
    return QStringLiteral("Miniatura");
  }
  return {};
}

QString statusLabel(vs::ExportJobStatus s) {
  switch (s) {
  case vs::ExportJobStatus::Queued:
    return QStringLiteral("En cola");
  case vs::ExportJobStatus::Running:
    return QStringLiteral("Exportando");
  case vs::ExportJobStatus::Done:
    return QStringLiteral("Listo");
  case vs::ExportJobStatus::Failed:
    return QStringLiteral("Falló");
  case vs::ExportJobStatus::Cancelled:
    return QStringLiteral("Cancelado");
  }
  return {};
}

} // namespace

ExportDialog::ExportDialog(const QString &encoder, QWidget *parent) : QDialog(parent) {
  setWindowTitle(QStringLiteral("Exportar"));
  setWindowModality(Qt::NonModal);
  setMinimumWidth(460);
  resize(480, 640);
  auto *lay = new QVBoxLayout(this);

  auto *form = new QFormLayout();
  m_res = new QComboBox(this);
  m_res->addItem(QStringLiteral("1080p"), 1080);
  m_res->addItem(QStringLiteral("720p"), 720);
  m_res->addItem(QStringLiteral("480p"), 480);
  form->addRow(QStringLiteral("Resolución"), m_res);

  m_aspect = new QComboBox(this);
  m_aspect->addItem(QStringLiteral("16:9 horizontal"), QStringLiteral("16:9"));
  m_aspect->addItem(QStringLiteral("9:16 vertical"), QStringLiteral("9:16"));
  m_aspect->addItem(QStringLiteral("1:1 cuadrado"), QStringLiteral("1:1"));
  form->addRow(QStringLiteral("Aspecto"), m_aspect);

  m_quality = new QComboBox(this);
  m_quality->addItem(QStringLiteral("Rápido"), QStringLiteral("fast"));
  m_quality->addItem(QStringLiteral("Equilibrio"), QStringLiteral("balanced"));
  m_quality->addItem(QStringLiteral("Calidad"), QStringLiteral("quality"));
  form->addRow(QStringLiteral("Calidad"), m_quality);

  m_stem = new QLineEdit(this);
  m_stem->setPlaceholderText(QStringLiteral("nombre del archivo"));
  form->addRow(QStringLiteral("Nombre"), m_stem);

  m_burn = new QCheckBox(QStringLiteral("Quemar subtítulos del panel"), this);
  m_burn->setChecked(false);
  form->addRow(QStringLiteral("Subtítulos"), m_burn);

  m_sidecar = new QCheckBox(QStringLiteral("Guardar SRT al lado del MP4"), this);
  m_sidecar->setChecked(true);
  form->addRow(QString(), m_sidecar);

  form->addRow(QStringLiteral("Codificador"), new QLabel(encoder, this));
  lay->addLayout(form);

  auto *warn = new QLabel(
      QStringLiteral("La secuencia concatena la pista 0 (huecos = fondo). Exportar clips saca "
                     "cada clip a su archivo (el audio vinculado va en el mismo MP4). La "
                     "miniatura es el fotograma del clip bajo el cabezal, no el fotograma "
                     "compuesto. Un FFmpeg de export a la vez."),
      this);
  warn->setObjectName(QStringLiteral("MutedLabel"));
  warn->setWordWrap(true);
  lay->addWidget(warn);

  m_outHint = new QLabel(this);
  m_outHint->setObjectName(QStringLiteral("MutedLabel"));
  m_outHint->setWordWrap(true);
  lay->addWidget(m_outHint);

  m_clipHint = new QLabel(this);
  m_clipHint->setObjectName(QStringLiteral("MutedLabel"));
  lay->addWidget(m_clipHint);

  auto *actions = new QHBoxLayout();
  m_seqBtn = new QPushButton(QStringLiteral("Exportar secuencia"), this);
  m_seqBtn->setObjectName(QStringLiteral("AccentButton"));
  m_clipsBtn = new QPushButton(QStringLiteral("Exportar clips"), this);
  m_audioBtn = new QPushButton(QStringLiteral("Solo audio"), this);
  m_stillBtn = new QPushButton(QStringLiteral("Miniatura"), this);
  m_stillBtn->setToolTip(QStringLiteral("Fotograma del clip (no es el fotograma compuesto)"));
  actions->addWidget(m_seqBtn);
  actions->addWidget(m_clipsBtn);
  lay->addLayout(actions);
  auto *actions2 = new QHBoxLayout();
  actions2->addWidget(m_audioBtn);
  actions2->addWidget(m_stillBtn);
  lay->addLayout(actions2);

  m_progress = new QProgressBar(this);
  m_progress->setRange(0, 100);
  m_progress->setValue(0);
  m_progress->setTextVisible(true);
  m_progress->setVisible(false);
  lay->addWidget(m_progress);

  auto *queueTitle = new QLabel(QStringLiteral("Cola"), this);
  queueTitle->setObjectName(QStringLiteral("PanelTitle"));
  lay->addWidget(queueTitle);
  m_queueList = new QListWidget(this);
  m_queueList->setMinimumHeight(120);
  lay->addWidget(m_queueList);
  m_cancelQueuedBtn = new QPushButton(QStringLiteral("Cancelar cola"), this);
  m_cancelQueuedBtn->setEnabled(false);
  lay->addWidget(m_cancelQueuedBtn);

  auto *recentTitle = new QLabel(QStringLiteral("Recientes"), this);
  recentTitle->setObjectName(QStringLiteral("PanelTitle"));
  lay->addWidget(recentTitle);
  m_recentList = new QListWidget(this);
  m_recentList->setMinimumHeight(80);
  lay->addWidget(m_recentList);

  auto *bottom = new QHBoxLayout();
  auto *folderBtn = new QPushButton(QStringLiteral("Abrir carpeta"), this);
  folderBtn->setObjectName(QStringLiteral("LinkButton"));
  auto *closeBtn = new QPushButton(QStringLiteral("Cerrar"), this);
  bottom->addWidget(folderBtn);
  bottom->addStretch();
  bottom->addWidget(closeBtn);
  lay->addLayout(bottom);

  connect(m_seqBtn, &QPushButton::clicked, this, &ExportDialog::sequenceRequested);
  connect(m_clipsBtn, &QPushButton::clicked, this, &ExportDialog::clipsRequested);
  connect(m_audioBtn, &QPushButton::clicked, this, &ExportDialog::audioOnlyRequested);
  connect(m_stillBtn, &QPushButton::clicked, this, &ExportDialog::stillRequested);
  connect(m_cancelQueuedBtn, &QPushButton::clicked, this, &ExportDialog::cancelQueuedRequested);
  connect(folderBtn, &QPushButton::clicked, this, &ExportDialog::openFolderRequested);
  connect(closeBtn, &QPushButton::clicked, this, &QWidget::hide);
  connect(m_queueList, &QListWidget::itemActivated, this, [this](QListWidgetItem *item) {
    if (!item)
      return;
    const QString id = item->data(Qt::UserRole).toString();
    if (!id.isEmpty())
      emit cancelJobRequested(id);
  });
  connect(m_recentList, &QListWidget::itemActivated, this, [this](QListWidgetItem *item) {
    if (!item)
      return;
    const QString path = item->data(Qt::UserRole).toString();
    if (!path.isEmpty())
      emit playPathRequested(path);
  });
}

void ExportDialog::closeEvent(QCloseEvent *event) {
  event->ignore();
  hide();
}

int ExportDialog::heightPx() const { return m_res->currentData().toInt(); }

QString ExportDialog::aspect() const { return m_aspect->currentData().toString(); }

QString ExportDialog::quality() const { return m_quality->currentData().toString(); }

QString ExportDialog::fileStem() const {
  const QString t = m_stem ? m_stem->text().trimmed() : QString();
  return t.isEmpty() ? QStringLiteral("studio") : t;
}

bool ExportDialog::burnCaptions() const { return m_burn && m_burn->isChecked(); }

bool ExportDialog::writeSidecarSrt() const { return m_sidecar && m_sidecar->isChecked(); }

void ExportDialog::setCaptionsAvailable(bool on) {
  if (m_burn)
    m_burn->setEnabled(on);
  if (!on && m_burn)
    m_burn->setChecked(false);
  if (m_sidecar)
    m_sidecar->setEnabled(on);
  if (!on && m_sidecar)
    m_sidecar->setChecked(false);
}

void ExportDialog::setOutputHint(const QString &path) {
  if (m_outHint)
    m_outHint->setText(path.isEmpty() ? QString() : QStringLiteral("Salida: %1").arg(path));
}

void ExportDialog::setDefaultAspect(const QString &aspect) {
  if (!m_aspect)
    return;
  const int idx = m_aspect->findData(aspect);
  if (idx >= 0)
    m_aspect->setCurrentIndex(idx);
}

void ExportDialog::setDefaultStem(const QString &stem) {
  if (m_stem && m_stem->text().trimmed().isEmpty())
    m_stem->setText(stem);
}

void ExportDialog::setClipCounts(int video, int looseAudio) {
  const int n = video + looseAudio;
  if (m_clipsBtn) {
    m_clipsBtn->setEnabled(n > 0);
    m_clipsBtn->setToolTip(
        n == 0 ? QStringLiteral("No hay clips con archivo en la línea de tiempo")
               : QStringLiteral("%1 vídeos, %2 audio suelto").arg(video).arg(looseAudio));
  }
  if (m_clipHint) {
    if (n == 0)
      m_clipHint->setText(QStringLiteral("No hay clips exportables."));
    else
      m_clipHint->setText(
          QStringLiteral("Clips sueltos: %1 vídeos, %2 audio suelto.").arg(video).arg(looseAudio));
  }
}

void ExportDialog::setQueue(const vs::ExportQueueModel &model, const QStringList &recent) {
  rebuildQueueList(model);
  rebuildRecent(recent);
  const vs::ExportJob *running = model.runningJob();
  if (m_progress) {
    m_progress->setVisible(running != nullptr || model.queuedCount() > 0);
    if (running) {
      m_progress->setRange(0, 100);
      m_progress->setValue(running->progress);
      if (running->progress <= 0)
        m_progress->setFormat(QStringLiteral("%p%"));
      else
        m_progress->setFormat(QStringLiteral("%p%"));
    } else {
      m_progress->setValue(0);
    }
  }
  if (m_cancelQueuedBtn)
    m_cancelQueuedBtn->setEnabled(model.queuedCount() > 0);
}

void ExportDialog::rebuildQueueList(const vs::ExportQueueModel &model) {
  if (!m_queueList)
    return;
  m_queueList->clear();
  for (const vs::ExportJob &j : model.jobs) {
    QString line =
        QStringLiteral("%1 · %2 · %3").arg(kindLabel(j.kind), j.title, statusLabel(j.status));
    if (j.status == vs::ExportJobStatus::Running)
      line += QStringLiteral(" · %1%").arg(j.progress);
    if (j.status == vs::ExportJobStatus::Failed && !j.error.isEmpty())
      line += QStringLiteral(" — %1").arg(j.error);
    auto *item = new QListWidgetItem(line, m_queueList);
    if (j.status == vs::ExportJobStatus::Queued || j.status == vs::ExportJobStatus::Running)
      item->setData(Qt::UserRole, j.id);
    item->setToolTip(j.status == vs::ExportJobStatus::Queued
                         ? QStringLiteral("Activar para cancelar este trabajo")
                         : (j.status == vs::ExportJobStatus::Running
                                ? QStringLiteral("Activar para cancelar el export en curso")
                                : j.outputPath));
  }
}

void ExportDialog::rebuildRecent(const QStringList &recent) {
  if (!m_recentList)
    return;
  m_recentList->clear();
  for (const QString &path : recent) {
    auto *item = new QListWidgetItem(path, m_recentList);
    item->setData(Qt::UserRole, path);
    item->setToolTip(QStringLiteral("Activar para reproducir"));
  }
}
