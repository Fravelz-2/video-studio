#include "ui/ProjectsDialog.h"
#include "engine/EngineBridge.h"
#include "ui/Theme.h"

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
  setWindowTitle(QStringLiteral("Proyectos"));
  resize(480, 400);
  auto *lay = new QVBoxLayout(this);
  m_tabs = new QTabWidget(this);
  vs::theme::polishTabWidget(m_tabs);

  auto *openTab = new QWidget;
  auto *openLay = new QVBoxLayout(openTab);
  m_existing = new QListWidget(openTab);
  const QJsonArray arr = QJsonDocument::fromJson(EngineBridge::listProjectsJson().toUtf8()).array();
  for (const QJsonValue &v : arr) {
    const QJsonObject o = v.toObject();
    const QString id = o.value(QStringLiteral("id")).toString();
    const QString name = o.value(QStringLiteral("name")).toString();
    auto *item = new QListWidgetItem(name.isEmpty() ? id : name, m_existing);
    item->setData(Qt::UserRole, id);
  }
  if (m_existing->count() == 0) {
    auto *empty = new QListWidgetItem(QStringLiteral("No hay proyectos guardados."), m_existing);
    empty->setFlags(Qt::NoItemFlags);
  }
  openLay->addWidget(new QLabel(QStringLiteral("Proyectos en SQLite local"), openTab));
  openLay->addWidget(m_existing, 1);
  m_tabs->addTab(openTab, QStringLiteral("Abrir"));
  connect(m_existing, &QListWidget::itemDoubleClicked, this, [this](QListWidgetItem *item) {
    if (item && (item->flags() & Qt::ItemIsSelectable))
      acceptOpen();
  });

  auto *newTab = new QWidget;
  auto *newLay = new QVBoxLayout(newTab);
  m_name = new QLineEdit(newTab);
  m_name->setPlaceholderText(QStringLiteral("Proyecto local"));
  m_name->setText(QStringLiteral("Proyecto local"));
  newLay->addWidget(new QLabel(QStringLiteral("Nombre"), newTab));
  newLay->addWidget(m_name);
  newLay->addWidget(
      new QLabel(QStringLiteral("El proyecto se crea en 1080p. La proporción se configura en Ver → "
                                "Proporción o en la barra de reproducción."),
                 newTab));
  m_tabs->addTab(newTab, QStringLiteral("Nuevo"));

  lay->addWidget(m_tabs, 1);
  m_box = new QDialogButtonBox(QDialogButtonBox::Ok | QDialogButtonBox::Cancel, this);
  m_box->button(QDialogButtonBox::Cancel)->setText(QStringLiteral("Cancelar"));
  lay->addWidget(m_box);
  connect(m_tabs, &QTabWidget::currentChanged, this, [this](int) { syncOkLabel(); });
  connect(m_box, &QDialogButtonBox::accepted, this, [this] {
    if (m_tabs->currentIndex() == 0)
      acceptOpen();
    else
      accept();
  });
  connect(m_box, &QDialogButtonBox::rejected, this, &QDialog::reject);
  syncOkLabel();
}

void ProjectsDialog::syncOkLabel() {
  if (!m_box)
    return;
  auto *ok = m_box->button(QDialogButtonBox::Ok);
  if (!ok)
    return;
  ok->setText(m_tabs && m_tabs->currentIndex() == 0 ? QStringLiteral("Abrir")
                                                    : QStringLiteral("Crear"));
}

void ProjectsDialog::acceptOpen() {
  auto *item = m_existing->currentItem();
  if (!item || !(item->flags() & Qt::ItemIsSelectable)) {
    QMessageBox::information(
        this, QStringLiteral("Proyectos"),
        QStringLiteral("Selecciona un proyecto existente o usa la pestaña Nuevo."));
    return;
  }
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

void ProjectsDialog::setInitialTab(int index) {
  if (m_tabs && index >= 0 && index < m_tabs->count()) {
    m_tabs->setCurrentIndex(index);
    syncOkLabel();
  }
}
