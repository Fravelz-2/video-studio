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
  setAccessibleName(QStringLiteral("Barra de estado"));
  auto *lay = new QHBoxLayout(this);
  lay->setContentsMargins(10, 0, 10, 0);
  lay->setSpacing(6);
  auto *projBtn = new QPushButton(this);
  projBtn->setObjectName(QStringLiteral("LinkButton"));
  projBtn->setFlat(true);
  projBtn->setAccessibleName(QStringLiteral("Proyecto"));
  m_project = projBtn;
  lay->addWidget(projBtn);
  connect(projBtn, &QPushButton::clicked, this, &StudioStatusBar::projectClicked);
  m_saveDot = dot();
  lay->addWidget(m_saveDot);
  m_save = new QLabel(QStringLiteral("Guardado"), this);
  m_save->setObjectName(QStringLiteral("MutedLabel"));
  lay->addWidget(m_save);
  m_jobDot = dot();
  lay->addWidget(m_jobDot);
  m_job = new QLabel(QStringLiteral("Sin tareas"), this);
  m_job->setObjectName(QStringLiteral("MutedLabel"));
  lay->addWidget(m_job);
  m_encDot = dot();
  lay->addWidget(m_encDot);
  m_encoder = new QLabel(this);
  m_encoder->setObjectName(QStringLiteral("MonoLabel"));
  lay->addWidget(m_encoder);
  m_proxyDot = dot();
  lay->addWidget(m_proxyDot);
  m_proxies = new QLabel(this);
  m_proxies->setObjectName(QStringLiteral("MutedLabel"));
  lay->addWidget(m_proxies);
  m_ttfpsDot = dot();
  lay->addWidget(m_ttfpsDot);
  m_ttfps = new QLabel(this);
  m_ttfps->setObjectName(QStringLiteral("MonoLabel"));
  lay->addWidget(m_ttfps);
  lay->addStretch();
  m_notice = new QLabel(this);
  m_notice->setObjectName(QStringLiteral("MutedLabel"));
  lay->addWidget(m_notice);
  setProxyCount(0, {});
  setTtfps(0);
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
  if (n <= 0) {
    m_proxies->clear();
    m_proxies->hide();
    if (m_proxyDot)
      m_proxyDot->hide();
    return;
  }
  m_proxies->show();
  if (m_proxyDot)
    m_proxyDot->show();
  m_proxies->setText(n == 1 ? QStringLiteral("1 vista previa")
                            : QStringLiteral("%1 vistas previas").arg(n));
  if (tooltip.isEmpty())
    m_proxies->setToolTip(QStringLiteral("Generando proxies…"));
  else
    m_proxies->setToolTip(tooltip);
}

void StudioStatusBar::setTtfps(double sec) {
  if (sec <= 0.0) {
    m_ttfps->clear();
    m_ttfps->hide();
    if (m_ttfpsDot)
      m_ttfpsDot->hide();
    return;
  }
  m_ttfps->show();
  if (m_ttfpsDot)
    m_ttfpsDot->show();
  m_ttfps->setText(QStringLiteral("Último Auto %1s").arg(sec, 0, 'f', 1));
}

void StudioStatusBar::setNotice(const QString &text) { m_notice->setText(text); }
