#include "ui/ProjectsDialog.h"
#include "engine/EngineBridge.h"
#include "ui/Theme.h"

#include <QDialogButtonBox>
#include <QDir>
#include <QFileDialog>
#include <QFileInfo>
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

namespace {
QString defaultProjectsDir() {
  const QString home = QDir::homePath();
  const QString es = QDir(home).filePath(QStringLiteral("Documentos"));
  const QString en = QDir(home).filePath(QStringLiteral("Documents"));
  const QString root = QDir(es).exists() || !QDir(en).exists() ? es : en;
  const QString dest = QDir(root).filePath(QStringLiteral("Video Studio"));
  QDir().mkpath(dest);
  return dest;
}

QString vstudioFilter() { return QStringLiteral("Proyecto Video Studio (*.vstudio);;Todos (*)"); }
} // namespace

ProjectsDialog::ProjectsDialog(QWidget *parent) : QDialog(parent) {
  setWindowTitle(QStringLiteral("Proyectos"));
  resize(520, 420);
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
    const QString path = o.value(QStringLiteral("path")).toString();
    const QString label =
        name.isEmpty() ? (path.isEmpty() ? id : QFileInfo(path).fileName()) : name;
    auto *item = new QListWidgetItem(label, m_existing);
    item->setData(Qt::UserRole, path.isEmpty() ? id : path);
    item->setToolTip(path.isEmpty() ? id : path);
  }
  if (m_existing->count() == 0) {
    auto *empty = new QListWidgetItem(QStringLiteral("No hay proyectos recientes."), m_existing);
    empty->setFlags(Qt::NoItemFlags);
  }
  openLay->addWidget(new QLabel(QStringLiteral("Recientes (.vstudio)"), openTab));
  openLay->addWidget(m_existing, 1);
  auto *browseBtn = new QPushButton(QStringLiteral("Examinar…"), openTab);
  openLay->addWidget(browseBtn, 0, Qt::AlignLeft);
  connect(browseBtn, &QPushButton::clicked, this, [this] {
    const QString path = QFileDialog::getOpenFileName(this, QStringLiteral("Abrir proyecto"),
                                                      defaultProjectsDir(), vstudioFilter());
    if (path.isEmpty())
      return;
    if (!EngineBridge::openProjectPath(path)) {
      QMessageBox::warning(this, QStringLiteral("Proyectos"), EngineBridge::lastError());
      return;
    }
    m_openExistingId = EngineBridge::currentProject();
    m_openExistingName = EngineBridge::currentProjectName();
    if (m_openExistingName.isEmpty())
      m_openExistingName = QFileInfo(path).completeBaseName();
    accept();
  });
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
  newLay->addWidget(new QLabel(
      QStringLiteral("Se te pedirá dónde guardar el archivo .vstudio. Los vídeos se quedan "
                     "donde están; si los mueves, actualiza la ruta desde Medios."),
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
      acceptNew();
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
    QMessageBox::information(this, QStringLiteral("Proyectos"),
                             QStringLiteral("Selecciona un proyecto reciente o pulsa Examinar…"));
    return;
  }
  const QString key = item->data(Qt::UserRole).toString();
  if (key.isEmpty())
    return;
  const bool ok = key.endsWith(QLatin1String(".vstudio"), Qt::CaseInsensitive)
                      ? EngineBridge::openProjectPath(key)
                      : EngineBridge::openProject(key);
  if (!ok) {
    QMessageBox::warning(this, QStringLiteral("Proyectos"), EngineBridge::lastError());
    return;
  }
  m_openExistingId = EngineBridge::currentProject();
  if (m_openExistingId.isEmpty())
    m_openExistingId = key;
  m_openExistingName = item->text();
  accept();
}

void ProjectsDialog::acceptNew() {
  QString base = m_name->text().trimmed();
  if (base.isEmpty())
    base = QStringLiteral("Proyecto local");
  QString path = QFileDialog::getSaveFileName(
      this, QStringLiteral("Guardar proyecto"),
      QDir(defaultProjectsDir()).filePath(base + QStringLiteral(".vstudio")), vstudioFilter());
  if (path.isEmpty())
    return;
  if (!path.endsWith(QLatin1String(".vstudio"), Qt::CaseInsensitive))
    path += QStringLiteral(".vstudio");
  const QString id = EngineBridge::createProjectAt(path, base);
  if (id.isEmpty()) {
    QMessageBox::warning(this, QStringLiteral("Nuevo proyecto"), EngineBridge::lastError());
    return;
  }
  m_openExistingId = id;
  m_openExistingName = base;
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
