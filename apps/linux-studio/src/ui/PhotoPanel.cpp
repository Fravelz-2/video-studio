#include "ui/PhotoPanel.h"

#include <QLabel>
#include <QPixmap>
#include <QPushButton>
#include <QSlider>
#include <QVBoxLayout>

PhotoPanel::PhotoPanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  m_preview = new QLabel(
      QStringLiteral("Photo es satélite: no se expande en este ciclo.\nEl foco es Automate A/C."),
      this);
  m_preview->setAlignment(Qt::AlignCenter);
  m_preview->setWordWrap(true);
  m_preview->setMinimumHeight(180);
  m_preview->setStyleSheet(QStringLiteral("background:#111;"));
  m_grade = new QSlider(Qt::Horizontal, this);
  m_grade->setRange(-50, 50);
  m_grade->setValue(0);
  auto *exp = new QPushButton(QStringLiteral("Exportar foto"), this);
  lay->addWidget(m_preview, 1);
  lay->addWidget(new QLabel(QStringLiteral("Grade"), this));
  lay->addWidget(m_grade);
  lay->addWidget(exp);
  connect(exp, &QPushButton::clicked, this, [this] {
    emit exportRequested(m_path, m_grade->value());
  });
}

void PhotoPanel::setImagePath(const QString &path) {
  m_path = path;
  QPixmap px(path);
  if (!px.isNull())
    m_preview->setPixmap(px.scaled(m_preview->size(), Qt::KeepAspectRatio,
                                   Qt::SmoothTransformation));
}
