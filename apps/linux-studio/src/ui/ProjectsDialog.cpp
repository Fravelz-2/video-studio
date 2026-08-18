#include "ui/ProjectsDialog.h"
#include "engine/EngineBridge.h"

#include <QDialogButtonBox>
#include <QHBoxLayout>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QMessageBox>
#include <QPushButton>
#include <QTabWidget>
#include <QVBoxLayout>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>

ProjectsDialog::ProjectsDialog(QWidget *parent) : QDialog(parent) {
  setWindowTitle(QStringLiteral("Proyectos / Plantillas"));
  resize(480, 400);
  auto *lay = new QVBoxLayout(this);
  auto *tabs = new QTabWidget(this);

  auto *openTab = new QWidget;
  auto *openLay = new QVBoxLayout(openTab);
  m_existing = new QListWidget(openTab);
  const QJsonArray arr =
      QJsonDocument::fromJson(EngineBridge::listProjectsJson().toUtf8()).array();
  for (const QJsonValue &v : arr) {
    const QJsonObject o = v.toObject();
    const QString id = o.value(QStringLiteral("id")).toString();
    const QString name = o.value(QStringLiteral("name")).toString();
    auto *item = new QListWidgetItem(name.isEmpty() ? id : name, m_existing);
    item->setData(Qt::UserRole, id);
  }
  if (m_existing->count() == 0) {
    m_existing->addItem(QStringLiteral("(sin proyectos guardados)"));
    m_existing->item(0)->setFlags(Qt::NoItemFlags);
  }
  auto *openBtn = new QPushButton(QStringLiteral("Abrir seleccionado"), openTab);
  openBtn->setObjectName(QStringLiteral("AccentButton"));
  connect(openBtn, &QPushButton::clicked, this, [this] {
    auto *item = m_existing->currentItem();
    if (!item || !(item->flags() & Qt::ItemIsSelectable))
      return;
    const QString id = item->data(Qt::UserRole).toString();
    if (id.isEmpty())
      return;
    if (!EngineBridge::openProject(id)) {
      QMessageBox::warning(this, QStringLiteral("Proyectos"), EngineBridge::lastError());
      return;
    }
    m_openExistingId = id;
    m_openExistingName = item->text();
    accept();
  });
  openLay->addWidget(new QLabel(QStringLiteral("Proyectos en SQLite local"), openTab));
  openLay->addWidget(m_existing, 1);
  openLay->addWidget(openBtn);
  tabs->addTab(openTab, QStringLiteral("Abrir"));

  auto *newTab = new QWidget;
  auto *newLay = new QVBoxLayout(newTab);
  m_name = new QLineEdit(newTab);
  m_name->setPlaceholderText(QStringLiteral("Proyecto local"));
  m_name->setText(QStringLiteral("Proyecto local"));
  newLay->addWidget(new QLabel(QStringLiteral("Nombre"), newTab));
  newLay->addWidget(m_name);
  newLay->addWidget(new QLabel(
      QStringLiteral("El proyecto se crea en 1080p. El aspecto se elige al exportar."), newTab));
  tabs->addTab(newTab, QStringLiteral("Nuevo"));

  lay->addWidget(tabs, 1);
  auto *box = new QDialogButtonBox(QDialogButtonBox::Ok | QDialogButtonBox::Cancel, this);
  box->button(QDialogButtonBox::Ok)->setText(QStringLiteral("Crear"));
  lay->addWidget(box);
  connect(box, &QDialogButtonBox::accepted, this, [this, tabs] {
    if (tabs->currentIndex() == 0) {
      if (!m_openExistingId.isEmpty())
        accept();
      else
        QMessageBox::information(this, QStringLiteral("Proyectos"),
                                 QStringLiteral("Selecciona un proyecto existente o usa la pestaña Nuevo."));
      return;
    }
    emit newFromTemplate(selectedTemplate());
    accept();
  });
  connect(box, &QDialogButtonBox::rejected, this, &QDialog::reject);
}

QString ProjectsDialog::selectedTemplate() const {
  if (!m_openExistingId.isEmpty())
    return m_openExistingName;
  QString base = m_name->text().trimmed();
  if (base.isEmpty())
    base = QStringLiteral("Proyecto local");
  return base;
}

QString ProjectsDialog::openedProjectId() const { return m_openExistingId; }

bool ProjectsDialog::isOpenExisting() const { return !m_openExistingId.isEmpty(); }
