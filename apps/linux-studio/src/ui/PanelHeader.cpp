#include "ui/PanelHeader.h"

#include <QFrame>
#include <QLabel>
#include <QVBoxLayout>

PanelHeader::PanelHeader(const QString &title, const QString &subtitle, QWidget *parent)
    : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(0, 0, 0, 8);
  lay->setSpacing(4);
  m_title = new QLabel(title, this);
  m_title->setObjectName(QStringLiteral("PanelTitle"));
  m_title->setAlignment(Qt::AlignLeft | Qt::AlignVCenter);
  lay->addWidget(m_title);
  m_subtitle = new QLabel(subtitle, this);
  m_subtitle->setObjectName(QStringLiteral("MutedLabel"));
  m_subtitle->setWordWrap(true);
  m_subtitle->setVisible(!subtitle.isEmpty());
  lay->addWidget(m_subtitle);
  auto *line = new QFrame(this);
  line->setFrameShape(QFrame::HLine);
  line->setFixedHeight(1);
  line->setStyleSheet(QString());
  line->setObjectName(QStringLiteral("PanelHairline"));
  lay->addWidget(line);
}

void PanelHeader::setTitle(const QString &title) { m_title->setText(title); }

void PanelHeader::setSubtitle(const QString &subtitle) {
  m_subtitle->setText(subtitle);
  m_subtitle->setVisible(!subtitle.isEmpty());
}
