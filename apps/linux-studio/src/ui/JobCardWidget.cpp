#include "ui/JobCardWidget.h"
#include "ui/Theme.h"

#include <QLabel>
#include <QProgressBar>
#include <QVBoxLayout>

JobCardWidget::JobCardWidget(QWidget *parent) : QFrame(parent) {
  setObjectName(QStringLiteral("JobCard"));
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(10, 8, 10, 8);
  lay->setSpacing(4);
  m_title = new QLabel(this);
  m_title->setObjectName(QStringLiteral("EmptyTitle"));
  m_status = new QLabel(this);
  m_status->setObjectName(QStringLiteral("MutedLabel"));
  m_step = new QLabel(this);
  m_step->setObjectName(QStringLiteral("MonoLabel"));
  m_step->setWordWrap(true);
  m_error = new QLabel(this);
  m_error->setObjectName(QStringLiteral("MutedLabel"));
  m_error->setWordWrap(true);
  m_error->hide();
  m_progress = new QProgressBar(this);
  m_progress->setRange(0, 100);
  lay->addWidget(m_title);
  lay->addWidget(m_status);
  lay->addWidget(m_step);
  lay->addWidget(m_error);
  lay->addWidget(m_progress);
  setJob({}, QStringLiteral("Sin tarea activa"),
         QStringLiteral("Elige un preajuste y pulsa Procesar."), 0, {}, {});
}

void JobCardWidget::setJob(const QString &jobId, const QString &preset, const QString &status,
                           int progress, const QString &step, const QString &error) {
  m_jobId = jobId;
  m_title->setText(preset);
  m_status->setText(status);
  m_step->setText(step);
  m_step->setVisible(!step.isEmpty());
  m_progress->setValue(progress);
  m_progress->setVisible(!jobId.isEmpty());
  if (status.contains(QStringLiteral("falló")) || status.contains(QStringLiteral("failed"))) {
    vs::theme::setTone(m_status, "danger");
  } else if (status.contains(QStringLiteral("listo")) || status.contains(QStringLiteral("done"))) {
    vs::theme::setTone(m_status, "ok");
  } else {
    vs::theme::setTone(m_status, nullptr);
  }
  if (!error.isEmpty()) {
    m_error->setText(error);
    m_error->show();
    vs::theme::setTone(m_error, "danger");
  } else if (m_error) {
    m_error->hide();
  }
}
