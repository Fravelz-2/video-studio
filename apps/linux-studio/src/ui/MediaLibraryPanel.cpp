#include "ui/MediaLibraryPanel.h"
#include "ui/AssetListWidget.h"
#include "ui/DropZoneWidget.h"
#include "ui/LibraryScanner.h"
#include "ui/MediaAssetRowWidget.h"
#include "ui/PanelHeader.h"
#include "ui/ResourcesTab.h"
#include "ui/Theme.h"
#include "ui/UserMediaTab.h"
#include "engine/EngineBridge.h"

#include <QAbstractItemView>
#include <QAction>
#include <QDragEnterEvent>
#include <QDropEvent>
#include <QFileInfo>
#include <QItemSelectionModel>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QKeySequence>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QListWidgetItem>
#include <QListView>
#include <QMimeData>
#include <QMenu>
#include <QMessageBox>
#include <QSet>
#include <QSignalBlocker>
#include <QTabWidget>
#include <QVBoxLayout>

MediaLibraryPanel::MediaLibraryPanel(QWidget *parent) : QWidget(parent) {
  setAcceptDrops(true);

  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(4, 4, 4, 4);
  lay->setSpacing(8);

  m_header = new PanelHeader(QStringLiteral("Medios"),
                             QStringLiteral("0 medios"), this);
  lay->addWidget(m_header);

  m_search = new QLineEdit(this);
  m_search->setPlaceholderText(QStringLiteral("Buscar…"));
  m_search->setClearButtonEnabled(true);
  lay->addWidget(m_search);
  m_searchEmpty = new QLabel(this);
  m_searchEmpty->setObjectName(QStringLiteral("EmptyHint"));
  m_searchEmpty->setWordWrap(true);
  m_searchEmpty->hide();
  lay->addWidget(m_searchEmpty);

  m_tabs = new QTabWidget(this);
  vs::theme::polishTabWidget(m_tabs);
  lay->addWidget(m_tabs, 1);

  m_projectPage = new QWidget(this);
  auto *projectLay = new QVBoxLayout(m_projectPage);
  projectLay->setContentsMargins(0, 0, 0, 0);
  projectLay->setSpacing(8);

  m_assets = new AssetListWidget(m_projectPage);
  m_assets->setObjectName(QStringLiteral("AssetGrid"));
  m_assets->setViewMode(QListView::IconMode);
  m_assets->setResizeMode(QListView::Adjust);
  m_assets->setMovement(QListView::Static);
  m_assets->setFlow(QListView::LeftToRight);
  m_assets->setWrapping(true);
  m_assets->setUniformItemSizes(true);
  m_assets->setSpacing(8);
  m_assets->setGridSize(QSize(130, 118));
  m_assets->setHorizontalScrollBarPolicy(Qt::ScrollBarAlwaysOff);
  m_assets->setVerticalScrollMode(QAbstractItemView::ScrollPerPixel);
  m_assets->setDragEnabled(true);
  m_assets->setDragDropMode(QAbstractItemView::DragOnly);
  m_assets->setContextMenuPolicy(Qt::CustomContextMenu);
  projectLay->addWidget(m_assets, 1);

  m_dropZone = new DropZoneWidget(m_projectPage);
  connect(m_dropZone, &DropZoneWidget::importClicked, this, &MediaLibraryPanel::importRequested);
  connect(m_dropZone, &DropZoneWidget::filesDropped, this, &MediaLibraryPanel::importPaths);
  projectLay->addWidget(m_dropZone);

  m_tabs->addTab(m_projectPage, QStringLiteral("Proyecto"));

  m_resources = new ResourcesTab(this);
  m_tabs->addTab(m_resources, QStringLiteral("Recursos"));

  m_userMedia = new UserMediaTab(this);
  m_tabs->addTab(m_userMedia, QStringLiteral("Disco"));
  connect(m_userMedia, &UserMediaTab::importRequested, this, [this](const QString &path) {
    emit importPaths({path});
    switchToProjectTab();
  });

  connect(m_search, &QLineEdit::textChanged, this, &MediaLibraryPanel::onSearchChanged);
  connect(m_assets, &QListWidget::itemSelectionChanged, this,
          &MediaLibraryPanel::onAssetSelectionChanged);
  connect(m_assets, &QListWidget::itemDoubleClicked, this,
          &MediaLibraryPanel::onAssetDoubleClicked);
  connect(m_assets, &QWidget::customContextMenuRequested, this,
          &MediaLibraryPanel::onAssetContextMenuRequested);
  auto *deleteAction = new QAction(QStringLiteral("Borrar medio"), this);
  deleteAction->setShortcut(QKeySequence::Delete);
  deleteAction->setShortcutContext(Qt::WidgetWithChildrenShortcut);
  connect(deleteAction, &QAction::triggered, this, &MediaLibraryPanel::onDeleteCurrentAssetRequested);
  m_assets->addAction(deleteAction);
  connect(m_resources, &ResourcesTab::importRequested, this, [this](const QString &path) {
    emit importPaths({path});
    switchToProjectTab();
  });
  connect(m_tabs, &QTabWidget::currentChanged, this, [this](int idx) {
    const QWidget *page = m_tabs->widget(idx);
    m_search->setVisible(page == m_projectPage || page == m_resources);
    if (page == m_resources) {
      m_resources->setSearchQuery(m_filter);
      m_resources->reload();
    }
  });
  m_search->setVisible(true);

  updateDropZoneMode();
}

QString MediaLibraryPanel::currentAssetId() const {
  auto *item = m_assets->currentItem();
  return item ? item->data(Qt::UserRole).toString() : QString();
}

QString MediaLibraryPanel::assetName(const QString &id) const {
  return m_assetNames.value(id, id);
}

QString MediaLibraryPanel::assetMasterPath(const QString &id) const {
  return m_assetMasters.value(id);
}

void MediaLibraryPanel::switchToProjectTab() { m_tabs->setCurrentWidget(m_projectPage); }

void MediaLibraryPanel::selectAsset(const QString &id) {
  if (id.isEmpty())
    return;
  for (int i = 0; i < m_assets->count(); ++i) {
    if (m_assets->item(i)->data(Qt::UserRole).toString() == id) {
      m_assets->setCurrentItem(m_assets->item(i), QItemSelectionModel::ClearAndSelect);
      return;
    }
  }
}

void MediaLibraryPanel::setProxyPendingCount(int n) {
  if (m_proxyPending == n)
    return;
  m_proxyPending = n;
  refreshAssets();
}

QString MediaLibraryPanel::kindFromName(const QString &name) {
  const QString ext = QFileInfo(name).suffix().toLower();
  if (ext == QLatin1String("wav") || ext == QLatin1String("mp3") || ext == QLatin1String("m4a") ||
      ext == QLatin1String("aac"))
    return QStringLiteral("audio");
  if (ext == QLatin1String("png") || ext == QLatin1String("jpg") || ext == QLatin1String("jpeg") ||
      ext == QLatin1String("webp"))
    return QStringLiteral("imagen");
  return QStringLiteral("vídeo");
}

QString MediaLibraryPanel::formatBytes(qint64 bytes) {
  if (bytes < 1024)
    return QStringLiteral("%1 B").arg(bytes);
  if (bytes < 1024 * 1024)
    return QStringLiteral("%1 KB").arg(bytes / 1024);
  return QStringLiteral("%1 MB").arg(bytes / (1024.0 * 1024), 0, 'f', 1);
}

void MediaLibraryPanel::refreshAssets() {
  const QString json = EngineBridge::listAssetsJson();
  if (json == m_lastAssetsJson && m_filter == m_lastFilter && m_proxyPending == m_lastProxyPending)
    return;
  m_lastAssetsJson = json;
  m_lastFilter = m_filter;
  m_lastProxyPending = m_proxyPending;

  const QJsonArray arr = QJsonDocument::fromJson(json.toUtf8()).array();
  const QString cur = currentAssetId();
  const QStringList selected = selectedAssetIds();
  const QSet<QString> keptSelected(selected.begin(), selected.end());
  const QString q = m_filter.trimmed().toLower();

  m_assetNames.clear();
  m_assetMasters.clear();
  for (const QJsonValue &v : arr) {
    const QJsonObject o = v.toObject();
    const QString id = o.value(QStringLiteral("id")).toString();
    m_assetNames.insert(id, o.value(QStringLiteral("original_name")).toString());
    m_assetMasters.insert(id, o.value(QStringLiteral("master_path")).toString());
  }

  QSignalBlocker blocker(m_assets);
  m_assets->clear();

  QListWidgetItem *currentRestored = nullptr;
  QListWidgetItem *firstSelected = nullptr;
  int visibleCount = 0;
  for (const QJsonValue &v : arr) {
    const QJsonObject o = v.toObject();
    const QString id = o.value(QStringLiteral("id")).toString();
    const QString name = o.value(QStringLiteral("original_name")).toString();
    if (!q.isEmpty() && !name.toLower().contains(q))
      continue;

    ++visibleCount;
    const bool hasProxy = !o.value(QStringLiteral("proxy_path")).toString().isEmpty();
    const qint64 bytes = static_cast<qint64>(o.value(QStringLiteral("bytes")).toDouble());
    const QString rawKind = kindFromName(name);
    QString kindKey = rawKind;
    if (rawKind == QLatin1String("vídeo"))
      kindKey = QStringLiteral("video");
    else if (rawKind == QLatin1String("imagen"))
      kindKey = QStringLiteral("image");
    const QString kind = LibraryScanner::kindLabel(kindKey);

    QString meta = formatBytes(bytes);
    if (!hasProxy && m_proxyPending > 0)
      meta = QStringLiteral("Preparando preview…");

    auto *item = new QListWidgetItem(m_assets);
    item->setData(Qt::UserRole, id);
    item->setToolTip(name);
    item->setFlags(Qt::ItemIsEnabled | Qt::ItemIsSelectable | Qt::ItemIsDragEnabled);
    item->setSizeHint(QSize(122, 110));

    auto *row = new MediaAssetRowWidget(m_assets);
    row->setAsset(name, kind, meta);
    const QString thumb = o.value(QStringLiteral("thumb_path")).toString();
    if (!thumb.isEmpty())
      row->setThumbPath(thumb);
    m_assets->setItemWidget(item, row);

    if (keptSelected.contains(id)) {
      item->setSelected(true);
      if (!firstSelected)
        firstSelected = item;
    }
    if (id == cur)
      currentRestored = item;
  }

  if (currentRestored)
    m_assets->setCurrentItem(currentRestored, QItemSelectionModel::NoUpdate);
  else if (firstSelected)
    m_assets->setCurrentItem(firstSelected, QItemSelectionModel::NoUpdate);
  else if (m_assets->count() > 0 && keptSelected.isEmpty())
    m_assets->setCurrentRow(0);

  const int total = arr.size();
  if (m_filter.trimmed().isEmpty())
    m_header->setSubtitle(QStringLiteral("%1 %2").arg(total).arg(total == 1 ? QStringLiteral("medio")
                                                                             : QStringLiteral("medios")));
  else
    m_header->setSubtitle(QStringLiteral("%1 de %2 medios").arg(visibleCount).arg(total));

  if (m_searchEmpty) {
    const bool noHits = !q.isEmpty() && visibleCount == 0;
    m_searchEmpty->setVisible(noHits);
    m_searchEmpty->setText(
        noHits ? QStringLiteral("Ningún medio coincide con «%1».").arg(m_filter.trimmed())
               : QString());
  }

  updateDropZoneMode();
  updateRowSelection();
}

void MediaLibraryPanel::updateDropZoneMode() {
  const bool empty = m_assets->count() == 0 && m_filter.trimmed().isEmpty();
  m_dropZone->setMode(empty ? DropZoneWidget::Mode::EmptyProminent
                            : DropZoneWidget::Mode::CompactFooter);
}

QStringList MediaLibraryPanel::selectedAssetIds() const {
  QStringList ids;
  ids.reserve(m_assets->count());
  for (int i = 0; i < m_assets->count(); ++i) {
    if (m_assets->item(i)->isSelected())
      ids << m_assets->item(i)->data(Qt::UserRole).toString();
  }
  return ids;
}

void MediaLibraryPanel::updateRowSelection() {
  for (int i = 0; i < m_assets->count(); ++i) {
    auto *item = m_assets->item(i);
    auto *row = qobject_cast<MediaAssetRowWidget *>(m_assets->itemWidget(item));
    if (row)
      row->setSelected(item->isSelected());
  }
}

void MediaLibraryPanel::onSearchChanged(const QString &text) {
  m_filter = text;
  refreshAssets();
  if (m_tabs->currentWidget() == m_resources)
    m_resources->setSearchQuery(text);
}

void MediaLibraryPanel::onAssetSelectionChanged() {
  updateRowSelection();
  const QString id = currentAssetId();
  if (!id.isEmpty())
    emit assetSelected(id);
}

void MediaLibraryPanel::onAssetDoubleClicked(QListWidgetItem *item) {
  if (!item)
    return;
  emit assetDoubleClicked(item->data(Qt::UserRole).toString());
}

void MediaLibraryPanel::onAssetContextMenuRequested(const QPoint &pos) {
  QListWidgetItem *item = m_assets->itemAt(pos);
  if (!item)
    return;
  if (!item->isSelected())
    m_assets->setCurrentItem(item, QItemSelectionModel::ClearAndSelect);
  else
    m_assets->setCurrentItem(item, QItemSelectionModel::NoUpdate);
  const int n = selectedAssetIds().size();
  QMenu menu(this);
  QAction *del = menu.addAction(n > 1 ? QStringLiteral("Borrar %1 medios").arg(n)
                                      : QStringLiteral("Borrar medio"));
  del->setShortcut(QKeySequence::Delete);
  del->setToolTip(QStringLiteral("Eliminar del proyecto"));
  const QAction *picked = menu.exec(m_assets->viewport()->mapToGlobal(pos));
  if (picked == del)
    onDeleteCurrentAssetRequested();
}

void MediaLibraryPanel::onDeleteCurrentAssetRequested() {
  const QStringList ids = selectedAssetIds();
  if (ids.isEmpty())
    return;
  const QString title = ids.size() == 1 ? QStringLiteral("Borrar medio")
                                        : QStringLiteral("Borrar medios");
  const QString body =
      ids.size() == 1
          ? QStringLiteral("¿Eliminar \"%1\" del proyecto?").arg(assetName(ids.first()))
          : QStringLiteral("¿Eliminar %1 medios del proyecto?").arg(ids.size());
  const int answer = QMessageBox::question(this, title, body, QMessageBox::Yes | QMessageBox::No,
                                           QMessageBox::No);
  if (answer != QMessageBox::Yes)
    return;
  for (const QString &id : ids) {
    if (!EngineBridge::deleteAsset(id)) {
      QMessageBox::warning(this, title,
                           QStringLiteral("No se pudo borrar:\n%1").arg(EngineBridge::lastError()));
      refreshAssets();
      return;
    }
  }
  refreshAssets();
  const QString next = currentAssetId();
  if (!next.isEmpty())
    emit assetSelected(next);
}

void MediaLibraryPanel::dragEnterEvent(QDragEnterEvent *event) {
  if (event->mimeData()->hasUrls())
    event->acceptProposedAction();
}

void MediaLibraryPanel::dragLeaveEvent(QDragLeaveEvent *event) {
  QWidget::dragLeaveEvent(event);
}

void MediaLibraryPanel::dropEvent(QDropEvent *event) {
  QStringList paths;
  for (const QUrl &u : event->mimeData()->urls()) {
    if (u.isLocalFile())
      paths << u.toLocalFile();
  }
  if (!paths.isEmpty()) {
    emit importPaths(paths);
    event->acceptProposedAction();
  }
}
