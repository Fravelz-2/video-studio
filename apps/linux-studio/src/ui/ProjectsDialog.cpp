#include "ui/ProjectsDialog.h"

#include <QDialogButtonBox>
#include <QFormLayout>
#include <QLineEdit>
#include <QListWidget>
#include <QVBoxLayout>

ProjectsDialog::ProjectsDialog(QWidget *parent) : QDialog(parent) {
  setWindowTitle(QStringLiteral("Proyectos / Plantillas"));
  resize(420, 360);
  auto *lay = new QVBoxLayout(this);
  m_name = new QLineEdit(this);
  m_name->setPlaceholderText(QStringLiteral("Nombre del proyecto"));
  m_templates = new QListWidget(this);
  m_templates->addItems({QStringLiteral("Blank 1080p"), QStringLiteral("Vertical 9:16"),
                         QStringLiteral("Podcast"), QStringLiteral("Talking Head"),
                         QStringLiteral("Highlight reel")});
  lay->addWidget(m_name);
  lay->addWidget(m_templates, 1);
  auto *box = new QDialogButtonBox(QDialogButtonBox::Ok | QDialogButtonBox::Cancel, this);
  lay->addWidget(box);
  connect(box, &QDialogButtonBox::accepted, this, [this] {
    emit newFromTemplate(selectedTemplate());
    accept();
  });
  connect(box, &QDialogButtonBox::rejected, this, &QDialog::reject);
}

QString ProjectsDialog::selectedTemplate() const {
  if (m_templates->currentItem())
    return m_templates->currentItem()->text();
  return QStringLiteral("Blank 1080p");
}
