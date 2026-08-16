#include "ui/AutomatePanel.h"
#include "engine/EngineBridge.h"

#include <QComboBox>
#include <QHBoxLayout>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QMessageBox>
#include <QPushButton>
#include <QVBoxLayout>

AutomatePanel::AutomatePanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->addWidget(new QLabel(QStringLiteral("Automate"), this));
  lay->addWidget(new QLabel(
      QStringLiteral("Presets · review clips cuando status=awaiting_review"), this));

  m_preset = new QComboBox(this);
  m_preset->addItem(QStringLiteral("Silence only"), QStringLiteral("silence-only"));
  m_preset->addItem(QStringLiteral("Captions only"), QStringLiteral("captions-only"));
  m_preset->addItem(QStringLiteral("Talking Head MVP"), QStringLiteral("talking-head-short-mvp"));
  m_preset->addItem(QStringLiteral("Talking Head"), QStringLiteral("talking-head-short"));
  m_preset->addItem(QStringLiteral("Podcast Clips"), QStringLiteral("podcast-clips"));
  m_preset->addItem(QStringLiteral("Long Highlights"), QStringLiteral("long-highlights"));

  m_language = new QLineEdit(QStringLiteral("auto"), this);
  m_language->setPlaceholderText(QStringLiteral("idioma ASR (auto/es/en)"));

  auto *row = new QHBoxLayout();
  auto *runBtn = new QPushButton(QStringLiteral("Encolar"), this);
  auto *cancelBtn = new QPushButton(QStringLiteral("Cancelar"), this);
  row->addWidget(runBtn);
  row->addWidget(cancelBtn);

  m_jobs = new QListWidget(this);

  lay->addWidget(m_preset);
  lay->addWidget(m_language);
  lay->addLayout(row);
  lay->addWidget(m_jobs, 1);

  connect(runBtn, &QPushButton::clicked, this, &AutomatePanel::onEnqueue);
  connect(cancelBtn, &QPushButton::clicked, this, &AutomatePanel::onCancel);
}

void AutomatePanel::setSelectedAssetId(const QString &assetId) { m_assetId = assetId; }

void AutomatePanel::onEnqueue() {
  if (m_assetId.isEmpty()) {
    QMessageBox::information(this, QStringLiteral("Automate"),
                             QStringLiteral("Selecciona un asset importado."));
    return;
  }
  const QString preset = m_preset->currentData().toString();
  const QString job = EngineBridge::enqueueJob(m_assetId, preset, m_language->text());
  if (job.isEmpty()) {
    QMessageBox::warning(this, QStringLiteral("Automate"), EngineBridge::lastError());
    return;
  }
  refreshJobs();
}

void AutomatePanel::onCancel() {
  auto *item = m_jobs->currentItem();
  if (!item)
    return;
  const QString id = item->data(Qt::UserRole).toString();
  if (!EngineBridge::cancelJob(id))
    QMessageBox::warning(this, QStringLiteral("Automate"), EngineBridge::lastError());
  refreshJobs();
}

void AutomatePanel::refreshJobs() {
  const QString json = EngineBridge::listJobsJson();
  const QJsonArray arr = QJsonDocument::fromJson(json.toUtf8()).array();
  m_jobs->clear();
  for (const QJsonValue &v : arr) {
    const QJsonObject o = v.toObject();
    const QString id = o.value(QStringLiteral("id")).toString();
    const QString line = QStringLiteral("%1 · %2 · %3%")
                             .arg(o.value(QStringLiteral("preset")).toString(),
                                  o.value(QStringLiteral("status")).toString())
                             .arg(int(o.value(QStringLiteral("progress")).toDouble() * 100));
    auto *item = new QListWidgetItem(line, m_jobs);
    item->setData(Qt::UserRole, id);
  }
}
