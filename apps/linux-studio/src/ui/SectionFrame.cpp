#include "ui/SectionFrame.h"

#include <QLabel>
#include <QVBoxLayout>

SectionFrame::SectionFrame(const QString &title, QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(0, 12, 0, 0);
  lay->setSpacing(8);
  m_title = new QLabel(title.toUpper(), this);
  m_title->setObjectName(QStringLiteral("SectionTitle"));
  lay->addWidget(m_title);
  m_body = new QWidget(this);
  auto *bodyLay = new QVBoxLayout(m_body);
  bodyLay->setContentsMargins(0, 0, 0, 0);
  bodyLay->setSpacing(8);
  lay->addWidget(m_body);
}

void SectionFrame::setContentLayout(QLayout *layout) {
  if (auto *l = m_body->layout())
    delete l;
  m_body->setLayout(layout);
}
