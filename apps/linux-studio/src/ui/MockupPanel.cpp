#include "ui/MockupPanel.h"

#include <QLabel>
#include <QListWidget>
#include <QListWidgetItem>
#include <QVBoxLayout>

MockupPanel::MockupPanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->addWidget(new QLabel(
      QStringLiteral("Mockups 2D (satélite, sin expansión).\n3D / OpenVid quedan fuera de este ciclo."),
      this));
  m_list = new QListWidget(this);
  m_list->addItems({QStringLiteral("phone-portrait"), QStringLiteral("phone-landscape"),
                    QStringLiteral("laptop"), QStringLiteral("browser-chrome"),
                    QStringLiteral("tablet")});
  lay->addWidget(m_list);
  connect(m_list, &QListWidget::itemClicked, this, [this](QListWidgetItem *it) {
    emit mockupSelected(it->text());
  });
}
