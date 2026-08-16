#include "ui/ProjectsDialog.h"

#include <QDialogButtonBox>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QPushButton>
#include <QVBoxLayout>

ProjectsDialog::ProjectsDialog(QWidget *parent) : QDialog(parent) {
  setWindowTitle(QStringLiteral("Proyectos / Plantillas"));
  resize(420, 360);
  auto *lay = new QVBoxLayout(this);
  lay->addWidget(new QLabel(QStringLiteral("Nombre"), this));
  m_name = new QLineEdit(this);
  m_name->setPlaceholderText(QStringLiteral("Proyecto local"));
  m_name->setText(QStringLiteral("Proyecto local"));
  m_templates = new QListWidget(this);
  m_templates->addItems({QStringLiteral("Vacío 1080p"), QStringLiteral("Vertical 9:16"),
                         QStringLiteral("Podcast"), QStringLiteral("Talking Head"),
                         QStringLiteral("Highlight reel")});
  m_templates->setCurrentRow(0);
  lay->addWidget(m_name);
  lay->addWidget(new QLabel(QStringLiteral("Plantilla"), this));
  lay->addWidget(m_templates, 1);
  auto *box = new QDialogButtonBox(QDialogButtonBox::Ok | QDialogButtonBox::Cancel, this);
  box->button(QDialogButtonBox::Ok)->setText(QStringLiteral("Crear"));
  lay->addWidget(box);
  connect(box, &QDialogButtonBox::accepted, this, [this] {
    emit newFromTemplate(selectedTemplate());
    accept();
  });
  connect(box, &QDialogButtonBox::rejected, this, &QDialog::reject);
}

QString ProjectsDialog::selectedTemplate() const {
  QString base = m_name->text().trimmed();
  if (base.isEmpty())
    base = QStringLiteral("Proyecto local");
  if (m_templates->currentItem())
    return base + QStringLiteral(" · ") + m_templates->currentItem()->text();
  return base;
}
