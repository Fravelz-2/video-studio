#include "ui/StudioStatusBar.h"
#include "ui/Theme.h"

#include <QHBoxLayout>
#include <QLabel>
#include <QPushButton>

static QLabel *dot() {
  auto *l = new QLabel(QStringLiteral("·"));
  l->setObjectName(QStringLiteral("MutedLabel"));
  return l;
}

StudioStatusBar::StudioStatusBar(QWidget *parent) : QWidget(parent) {
  setFixedHeight(vs::theme::statusBarH);
  auto *lay = new QHBoxLayout(this);
  lay->setContentsMargins(10, 0, 10, 0);
  lay->setSpacing(6);
  auto *projBtn = new QPushButton(this);
  projBtn->setObjectName(QStringLiteral("LinkButton"));
  projBtn->setFlat(true);
  m_project = projBtn;
  lay->addWidget(projBtn);
  connect(projBtn, &QPushButton::clicked, this, &StudioStatusBar::projectClicked);
  lay->addWidget(dot());
  m_save = new QLabel(QStringLiteral("Guardado"), this);
  m_save->setObjectName(QStringLiteral("MutedLabel"));
  lay->addWidget(m_save);
  lay->addWidget(dot());
  m_job = new QLabel(QStringLiteral("Sin tareas"), this);
  m_job->setObjectName(QStringLiteral("MutedLabel"));
  lay->addWidget(m_job);
  lay->addWidget(dot());
  m_encoder = new QLabel(this);
  m_encoder->setObjectName(QStringLiteral("MonoLabel"));
  lay->addWidget(m_encoder);
  lay->addWidget(dot());
  m_proxies = new QLabel(this);
  m_proxies->setObjectName(QStringLiteral("MutedLabel"));
  lay->addWidget(m_proxies);
  lay->addWidget(dot());
  m_ttfps = new QLabel(this);
  m_ttfps->setObjectName(QStringLiteral("MonoLabel"));
  lay->addWidget(m_ttfps);
  lay->addStretch();
  m_notice = new QLabel(this);
  m_notice->setObjectName(QStringLiteral("MutedLabel"));
  lay->addWidget(m_notice);
}

void StudioStatusBar::setProjectName(const QString &name) {
  if (m_project)
    m_project->setText(name + QStringLiteral(" ▾"));
}

void StudioStatusBar::setSaveStatus(const QString &text, const QString &colorClass) {
  m_save->setText(text);
  if (colorClass == QLatin1String("danger"))
    m_save->setStyleSheet(QStringLiteral("color:%1;").arg(vs::theme::danger().name()));
  else if (colorClass == QLatin1String("accent"))
    m_save->setStyleSheet(QStringLiteral("color:%1;").arg(vs::theme::accent().name()));
  else
    m_save->setStyleSheet({});
}

void StudioStatusBar::setJobStatus(const QString &text) { m_job->setText(text); }

void StudioStatusBar::setEncoder(const QString &enc) { m_encoder->setText(enc); }

void StudioStatusBar::setProxyCount(int n, const QString &tooltip) {
  m_proxies->setText(n == 1 ? QStringLiteral("1 preview") : QStringLiteral("%1 previews").arg(n));
  if (tooltip.isEmpty())
    m_proxies->setToolTip(n > 0 ? QStringLiteral("Generando proxies…") : QString());
  else
    m_proxies->setToolTip(tooltip);
}

void StudioStatusBar::setTtfps(double sec) {
  if (sec <= 0.0) {
    m_ttfps->clear();
    return;
  }
  m_ttfps->setText(QStringLiteral("TTFPS %1s").arg(sec, 0, 'f', 1));
}

void StudioStatusBar::setNotice(const QString &text) { m_notice->setText(text); }
