#include "ui/MediaLibraryPanel.h"
#include "ui/AssetListWidget.h"
#include "ui/DropZoneWidget.h"
#include "ui/EngineJson.h"
#include "ui/FormatBytes.h"
#include "ui/IconButton.h"
#include "ui/LibraryScanner.h"
#include "ui/MediaAssetRowWidget.h"
#include "ui/MediaFolderBin.h"
#include "ui/ResourcesTab.h"
#include "ui/Theme.h"
#include "ui/UserMediaTab.h"
#include "engine/EngineBridge.h"

#include <QAbstractButton>
#include <QAbstractItemView>
#include <QAction>
#include <QApplication>
#include <QDirIterator>
#include <QDragEnterEvent>
#include <QDropEvent>
#include <QFile>
#include <QFileDialog>
#include <QFileInfo>
#include <QFrame>
#include <QInputDialog>
#include <QHBoxLayout>
#include <QItemSelectionModel>
#include <QKeySequence>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QListWidgetItem>
#include <QMenu>
#include <QMessageBox>
#include <QMimeData>
#include <QResizeEvent>
#include <QScrollArea>
#include <QSet>
#include <QSignalBlocker>
#include <QTabWidget>
#include <QTimer>
#include <QUuid>
#include <QVBoxLayout>

#include <functional>

#ifdef Q_OS_UNIX
#include <sys/stat.h>
#endif

namespace {
#ifdef Q_OS_UNIX
bool sameInode(const QString &a, const QString &b) {
  struct stat sa{};
  struct stat sb{};
  if (::stat(QFile::encodeName(a).constData(), &sa) != 0)
    return false;
  if (::stat(QFile::encodeName(b).constData(), &sb) != 0)
    return false;
  return sa.st_dev == sb.st_dev && sa.st_ino == sb.st_ino;
}
#endif
} // namespace

MediaLibraryPanel::MediaLibraryPanel(QWidget *parent) : QWidget(parent) {
  setAcceptDrops(true);

  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(4, 4, 4, 4);
  lay->setSpacing(6);

  auto makeChromeBtn = [this](const QString &icon, const QString &tip) {
    auto *b = new IconButton(icon, this);
    b->setFixedSize(32, 32);
    b->setToolTip(tip);
    b->setAccessibleName(tip);
    return b;
  };

  auto *tools = new QHBoxLayout;
  tools->setContentsMargins(0, 0, 0, 0);
  tools->setSpacing(4);

  m_search = new QLineEdit(this);
  m_search->setPlaceholderText(QStringLiteral("Buscar…"));
  m_search->setClearButtonEnabled(true);
  tools->addWidget(m_search, 1);

  m_count = new QLabel(this);
  m_count->setObjectName(QStringLiteral("MutedLabel"));
  m_count->setAlignment(Qt::AlignRight | Qt::AlignVCenter);
  tools->addWidget(m_count);

  m_newFolderBtn =
      makeChromeBtn(QStringLiteral(":/icons/folder.svg"), QStringLiteral("Nueva carpeta"));
  connect(m_newFolderBtn, &IconButton::clicked, this, [this] { createFolderAt(QString()); });
  tools->addWidget(m_newFolderBtn);

  m_importBtn = makeChromeBtn(QStringLiteral(":/icons/upload.svg"), QStringLiteral("Importar"));
  connect(m_importBtn, &IconButton::clicked, this, &MediaLibraryPanel::importRequested);
  tools->addWidget(m_importBtn);

  lay->addLayout(tools);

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
  projectLay->setContentsMargins(0, vs::theme::regionGap, 0, 0);
  projectLay->setSpacing(8);

  m_missingBanner = new QLabel(m_projectPage);
  m_missingBanner->setObjectName(QStringLiteral("MediaMissingBanner"));
  m_missingBanner->setWordWrap(true);
  vs::theme::setTone(m_missingBanner, "danger");
  m_missingBanner->hide();
  projectLay->addWidget(m_missingBanner);

  m_catalogScroll = new QScrollArea(m_projectPage);
  m_catalogScroll->setWidgetResizable(true);
  m_catalogScroll->setFrameShape(QFrame::NoFrame);
  m_catalogScroll->setHorizontalScrollBarPolicy(Qt::ScrollBarAlwaysOff);
  m_catalogHost = new QWidget(m_catalogScroll);
  m_catalogLay = new QVBoxLayout(m_catalogHost);
  m_catalogLay->setContentsMargins(0, 0, 0, 0);
  m_catalogLay->setSpacing(8);
  m_catalogScroll->setWidget(m_catalogHost);
  projectLay->addWidget(m_catalogScroll, 1);

  m_dropZone = new DropZoneWidget(m_projectPage);
  connect(m_dropZone, &DropZoneWidget::importClicked, this, &MediaLibraryPanel::importRequested);
  connect(m_dropZone, &DropZoneWidget::filesDropped, this, &MediaLibraryPanel::importPaths);
  projectLay->addWidget(m_dropZone, 1);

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
  auto *deleteAction = new QAction(QStringLiteral("Borrar medio"), this);
  deleteAction->setShortcut(QKeySequence::Delete);
  deleteAction->setShortcutContext(Qt::WidgetWithChildrenShortcut);
  connect(deleteAction, &QAction::triggered, this,
          &MediaLibraryPanel::onDeleteCurrentAssetRequested);
  addAction(deleteAction);
  connect(m_resources, &ResourcesTab::importRequested, this, [this](const QString &path) {
    emit importPaths({path});
    switchToProjectTab();
  });
  connect(m_tabs, &QTabWidget::currentChanged, this, [this](int idx) {
    updateChrome();
    if (m_tabs->widget(idx) == m_resources) {
      m_resources->setSearchQuery(m_filter);
      m_resources->reload();
    }
  });

  rebuildCatalog();
  updateChrome();
  updateDropZoneMode();
}

QString MediaLibraryPanel::currentAssetId() const {
  for (AssetListWidget *list : m_assetLists) {
    if (!list)
      continue;
    QListWidgetItem *item = list->currentItem();
    if (item && item->isSelected())
      return item->data(Qt::UserRole).toString();
  }
  for (AssetListWidget *list : m_assetLists) {
    if (!list)
      continue;
    const QList<QListWidgetItem *> sel = list->selectedItems();
    if (!sel.isEmpty())
      return sel.first()->data(Qt::UserRole).toString();
  }
  return {};
}

QString MediaLibraryPanel::assetName(const QString &id) const { return m_assetNames.value(id, id); }

QString MediaLibraryPanel::assetMasterPath(const QString &id) const {
  return m_assetMasters.value(id);
}

MediaStreams MediaLibraryPanel::assetStreams(const QString &id) const {
  MediaStreams s;
  if (!m_streamsKnown.value(id, false))
    return s;
  s.known = true;
  s.hasVideo = m_hasVideo.value(id, true);
  s.hasAudio = m_hasAudio.value(id, true);
  return s;
}

void MediaLibraryPanel::switchToProjectTab() { m_tabs->setCurrentWidget(m_projectPage); }

void MediaLibraryPanel::selectAsset(const QString &id) {
  if (id.isEmpty())
    return;
  for (AssetListWidget *list : m_assetLists) {
    if (!list)
      continue;
    for (int i = 0; i < list->count(); ++i) {
      if (list->item(i)->data(Qt::UserRole).toString() == id) {
        list->setCurrentItem(list->item(i), QItemSelectionModel::ClearAndSelect);
        return;
      }
    }
  }
}

void MediaLibraryPanel::setProxyPendingCount(int n) {
  if (m_proxyPending == n)
    return;
  m_proxyPending = n;
  refreshAssets();
}

void MediaLibraryPanel::setLibrary(const vs::media::LibraryOrg &org) {
  m_library = org;
  m_assetsListed = false;
  m_lastAssetsJson.clear();
  if (m_catalogLay)
    rebuildCatalog();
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

QString MediaLibraryPanel::formatBytes(qint64 bytes) { return vs::formatBytes(bytes); }

void MediaLibraryPanel::refreshAssets() {
  const QString json = EngineBridge::listAssetsJson();
  if (m_assetsListed && json == m_lastAssetsJson && m_filter == m_lastFilter &&
      m_proxyPending == m_lastProxyPending)
    return;
  m_lastAssetsJson = json;
  m_lastFilter = m_filter;
  m_lastProxyPending = m_proxyPending;
  m_assetsListed = true;

  m_cachedAssets = vs::engine::parseAssets(json);
  m_assetNames.clear();
  m_assetMasters.clear();
  m_assetSources.clear();
  m_streamsKnown.clear();
  m_hasVideo.clear();
  m_hasAudio.clear();
  for (const vs::engine::Asset &a : m_cachedAssets) {
    m_assetNames.insert(a.id, a.originalName);
    m_assetMasters.insert(a.id, a.masterPath);
    m_assetSources.insert(a.id, a.sourcePath);
    if (a.streamsKnown) {
      m_streamsKnown.insert(a.id, true);
      m_hasVideo.insert(a.id, a.hasVideo);
      m_hasAudio.insert(a.id, a.hasAudio);
    }
  }

  rebuildCatalog();
  updateMissingBanner();
}

QVector<vs::engine::Asset> MediaLibraryPanel::cachedAssetsByIds(const QStringList &ids) const {
  QVector<vs::engine::Asset> out;
  out.reserve(ids.size());
  for (const QString &id : ids) {
    if (const vs::engine::Asset *a = vs::engine::findById(m_cachedAssets, id))
      out.push_back(*a);
  }
  return out;
}

QStringList MediaLibraryPanel::visibleAssetIdsInFolder(const QString &folderId) const {
  const QString q = m_filter.trimmed().toLower();
  QStringList all;
  all.reserve(m_cachedAssets.size());
  for (const vs::engine::Asset &a : m_cachedAssets)
    all << a.id;
  QStringList ids;
  for (const QString &id : vs::media::assetIdsInFolder(m_library, folderId, all)) {
    if (!q.isEmpty() && !m_assetNames.value(id).toLower().contains(q))
      continue;
    ids << id;
  }
  return ids;
}

bool MediaLibraryPanel::anyFolderVisible() const {
  for (const vs::media::Folder &f : vs::media::childFolders(m_library, QString())) {
    if (vs::media::folderVisible(m_library, f.id, m_filter, m_assetNames))
      return true;
  }
  return false;
}

void MediaLibraryPanel::populateAssetList(AssetListWidget *list, const QStringList &ids) {
  if (!list)
    return;
  QSignalBlocker blocker(list);
  list->clear();
  for (const QString &id : ids) {
    const vs::engine::Asset *a = vs::engine::findById(m_cachedAssets, id);
    if (!a)
      continue;
    const QString name = a->originalName;
    const QString rawKind = kindFromName(name);
    QString kindKey = rawKind;
    if (rawKind == QLatin1String("vídeo"))
      kindKey = QStringLiteral("video");
    else if (rawKind == QLatin1String("imagen"))
      kindKey = QStringLiteral("image");
    const QString kind = LibraryScanner::kindLabel(kindKey);
    QString meta = formatBytes(a->bytes);
    if (a->missing)
      meta = QStringLiteral("No encontrado");
    else if (!a->hasProxy() && m_proxyPending > 0)
      meta = QStringLiteral("Preparando preview…");

    auto *item = new QListWidgetItem(list);
    item->setData(Qt::UserRole, id);
    item->setToolTip(
        a->missing ? QStringLiteral("%1\nNo se encuentra:\n%2\nClic derecho → Actualizar ruta…")
                         .arg(name, a->masterPath)
                   : name);
    item->setFlags(Qt::ItemIsEnabled | Qt::ItemIsSelectable | Qt::ItemIsDragEnabled);
    item->setSizeHint(QSize(122, 110));
    auto *row = new MediaAssetRowWidget(list);
    row->setAsset(name, kind, meta);
    row->setMissing(a->missing);
    if (!a->thumbPath.isEmpty())
      row->setThumbPath(a->thumbPath);
    list->setItemWidget(item, row);
  }
}

void MediaLibraryPanel::connectAssetList(AssetListWidget *list) {
  if (!list)
    return;
  m_assetLists.push_back(list);
  connect(list, &QListWidget::itemSelectionChanged, this,
          &MediaLibraryPanel::onAssetSelectionChanged);
  connect(list, &QListWidget::itemDoubleClicked, this, &MediaLibraryPanel::onAssetDoubleClicked);
  connect(list, &QWidget::customContextMenuRequested, this,
          &MediaLibraryPanel::onAssetContextMenuRequested);
  connect(list, &AssetListWidget::studioAssetsDropped, this, &MediaLibraryPanel::onPlaceAssets);
  connect(list, &AssetListWidget::studioFolderDropped, this, &MediaLibraryPanel::onMoveBin);
}

void MediaLibraryPanel::addFolderBin(QVBoxLayout *lay, const QString &folderId, int depth) {
  if (!lay || !vs::media::folderVisible(m_library, folderId, m_filter, m_assetNames))
    return;
  const vs::media::Folder *folder = vs::media::folderById(m_library, folderId);
  if (!folder)
    return;
  auto *bin = new MediaFolderBin(folderId, m_catalogHost);
  connect(bin, &MediaFolderBin::toggleRequested, this, &MediaLibraryPanel::onToggleFolder);
  connect(bin, &MediaFolderBin::newSubfolderRequested, this, &MediaLibraryPanel::createFolderAt);
  connect(bin, &MediaFolderBin::renameRequested, this, &MediaLibraryPanel::onRenameFolder);
  connect(bin, &MediaFolderBin::deleteRequested, this, &MediaLibraryPanel::onDeleteFolder);
  connect(bin, &MediaFolderBin::studioAssetsDropped, this, &MediaLibraryPanel::onPlaceAssets);
  connect(bin, &MediaFolderBin::studioFolderDropped, this, &MediaLibraryPanel::onMoveBin);

  const QStringList ids = visibleAssetIdsInFolder(folderId);
  const bool searching = !m_filter.trimmed().isEmpty();
  const bool expanded = searching || !m_library.collapsed.contains(folderId);
  bin->setHeader(folder->name, ids.size(), expanded, depth);
  populateAssetList(bin->assetList(), ids);
  connectAssetList(bin->assetList());
  if (expanded) {
    for (const vs::media::Folder &child : vs::media::childFolders(m_library, folderId))
      addFolderBin(bin->childrenLayout(), child.id, depth + 1);
  }
  lay->addWidget(bin);
}

void MediaLibraryPanel::rebuildCatalog() {
  if (!m_catalogLay)
    return;
  const QString cur = currentAssetId();
  const QStringList selected = selectedAssetIds();
  const QSet<QString> keptSelected(selected.begin(), selected.end());

  QStringList allIds;
  allIds.reserve(m_cachedAssets.size());
  for (const vs::engine::Asset &a : m_cachedAssets)
    allIds << a.id;
  vs::media::sanitize(m_library, allIds, m_assetsListed);

  LibraryScanner::clearLayout(m_catalogLay);
  m_assetLists.clear();
  m_assets = nullptr;

  const QStringList ungrouped = visibleAssetIdsInFolder(QString());
  m_assets = new AssetListWidget(m_catalogHost);
  AssetListWidget::applyCatalogGrid(m_assets);
  m_assets->setBinId(QString());
  populateAssetList(m_assets, ungrouped);
  connectAssetList(m_assets);
  m_catalogLay->addWidget(m_assets);

  for (const vs::media::Folder &folder : vs::media::childFolders(m_library, QString()))
    addFolderBin(m_catalogLay, folder.id, 0);
  m_catalogLay->addStretch();

  QListWidgetItem *currentRestored = nullptr;
  QListWidgetItem *firstSelected = nullptr;
  for (AssetListWidget *list : m_assetLists) {
    QSignalBlocker blocker(list);
    for (int i = 0; i < list->count(); ++i) {
      QListWidgetItem *item = list->item(i);
      const QString id = item->data(Qt::UserRole).toString();
      if (keptSelected.contains(id)) {
        item->setSelected(true);
        if (!firstSelected)
          firstSelected = item;
      }
      if (id == cur)
        currentRestored = item;
    }
  }
  if (currentRestored)
    currentRestored->listWidget()->setCurrentItem(currentRestored, QItemSelectionModel::NoUpdate);
  else if (firstSelected)
    firstSelected->listWidget()->setCurrentItem(firstSelected, QItemSelectionModel::NoUpdate);
  else if (!m_assetLists.isEmpty() && m_assets && m_assets->count() > 0 && keptSelected.isEmpty())
    m_assets->setCurrentRow(0);

  const int total = m_cachedAssets.size();
  int visibleCount = 0;
  const QString q = m_filter.trimmed().toLower();
  for (const vs::engine::Asset &a : m_cachedAssets) {
    if (q.isEmpty() || a.originalName.toLower().contains(q))
      ++visibleCount;
  }
  updateCountLabel(visibleCount, total);

  if (m_searchEmpty) {
    const bool noHits = !q.isEmpty() && visibleCount == 0 && !anyFolderVisible();
    m_searchEmpty->setVisible(noHits);
    m_searchEmpty->setText(
        noHits ? QStringLiteral("Ningún medio coincide con «%1».").arg(m_filter.trimmed())
               : QString());
  }

  updateDropZoneMode();
  updateRowSelection();
  QTimer::singleShot(0, this, &MediaLibraryPanel::fitCatalogGrids);
}

void MediaLibraryPanel::fitCatalogGrids() {
  for (AssetListWidget *list : m_assetLists) {
    if (list)
      list->fitHeightToContents();
  }
}

void MediaLibraryPanel::resizeEvent(QResizeEvent *event) {
  QWidget::resizeEvent(event);
  fitCatalogGrids();
}

void MediaLibraryPanel::noteLibraryChanged() { emit libraryChanged(); }

void MediaLibraryPanel::createFolderAt(const QString &parentId) {
  const QString suggested = vs::media::suggestedFolderName(m_library, parentId);
  bool ok = false;
  const QString name =
      QInputDialog::getText(this, QStringLiteral("Nueva carpeta"), QStringLiteral("Nombre"),
                            QLineEdit::Normal, suggested, &ok)
          .trimmed();
  if (!ok || name.isEmpty())
    return;
  const auto created = vs::media::createFolder(m_library, name, parentId,
                                               QUuid::createUuid().toString(QUuid::WithoutBraces));
  if (!created.ok) {
    QMessageBox::warning(this, QStringLiteral("Nueva carpeta"),
                         QStringLiteral("No se pudo crear la carpeta."));
    return;
  }
  noteLibraryChanged();
  rebuildCatalog();
}

void MediaLibraryPanel::onToggleFolder(const QString &id) {
  const bool expanded = !m_library.collapsed.contains(id);
  vs::media::setCollapsed(m_library, id, expanded);
  noteLibraryChanged();
  rebuildCatalog();
}

void MediaLibraryPanel::onRenameFolder(const QString &id) {
  const vs::media::Folder *folder = vs::media::folderById(m_library, id);
  if (!folder)
    return;
  bool ok = false;
  const QString name =
      QInputDialog::getText(this, QStringLiteral("Renombrar carpeta"), QStringLiteral("Nombre"),
                            QLineEdit::Normal, folder->name, &ok)
          .trimmed();
  if (!ok || name.isEmpty())
    return;
  if (!vs::media::renameFolder(m_library, id, name))
    return;
  noteLibraryChanged();
  rebuildCatalog();
}

void MediaLibraryPanel::onDeleteFolder(const QString &id) {
  const vs::media::Folder *folder = vs::media::folderById(m_library, id);
  if (!folder)
    return;
  QMessageBox box(this);
  box.setWindowTitle(QStringLiteral("Borrar carpeta"));
  box.setText(QStringLiteral("¿Borrar la carpeta «%1»?\n"
                             "Puedes dejar los medios en el proyecto o eliminarlos "
                             "junto con las subcarpetas.\n"
                             "Si los eliminas, sus clips del timeline también se quitarán.")
                  .arg(folder->name));
  auto *keepBtn = box.addButton(QStringLiteral("Soltar medios"), QMessageBox::AcceptRole);
  auto *purgeBtn =
      box.addButton(QStringLiteral("Borrar carpeta y medios"), QMessageBox::DestructiveRole);
  auto *cancelBtn = box.addButton(QStringLiteral("Cancelar"), QMessageBox::RejectRole);
  for (QAbstractButton *btn : {keepBtn, purgeBtn, cancelBtn})
    btn->setCursor(Qt::PointingHandCursor);
  box.exec();
  if (box.clickedButton() == cancelBtn || box.clickedButton() == nullptr)
    return;
  const bool purge = box.clickedButton() == purgeBtn;
  QVector<vs::engine::Asset> purged;
  if (purge) {
    vs::media::LibraryOrg preview = m_library;
    const vs::media::DeleteFolderResult plan =
        vs::media::deleteFolder(preview, id, vs::media::DeleteFolderMode::PurgeMedia);
    for (const QString &assetId : plan.purgedAssetIds) {
      vs::engine::Asset snapshot;
      if (const vs::engine::Asset *a = vs::engine::findById(m_cachedAssets, assetId))
        snapshot = *a;
      if (!EngineBridge::deleteAsset(assetId)) {
        QMessageBox::warning(
            this, QStringLiteral("Borrar carpeta"),
            QStringLiteral("No se pudo borrar:\n%1").arg(EngineBridge::lastError()));
        if (!purged.isEmpty())
          emit assetsDeleted(purged);
        refreshAssets();
        return;
      }
      if (!snapshot.id.isEmpty())
        purged.push_back(snapshot);
    }
  }
  vs::media::deleteFolder(m_library, id,
                          purge ? vs::media::DeleteFolderMode::PurgeMedia
                                : vs::media::DeleteFolderMode::KeepMedia);
  noteLibraryChanged();
  if (purge)
    refreshAssets();
  else
    rebuildCatalog();
  if (!purged.isEmpty())
    emit assetsDeleted(purged);
}

void MediaLibraryPanel::onPlaceAssets(const QString &folderId, const QStringList &ids) {
  bool any = false;
  for (const QString &id : ids) {
    if (vs::media::folderOf(m_library, id) == folderId)
      continue;
    if (vs::media::placeAsset(m_library, id, folderId))
      any = true;
  }
  if (!any)
    return;
  noteLibraryChanged();
  rebuildCatalog();
}

void MediaLibraryPanel::onMoveBin(const QString &targetId, const QString &sourceId) {
  if (sourceId.isEmpty() || sourceId == targetId)
    return;
  if (!vs::media::moveFolder(m_library, sourceId, targetId))
    return;
  noteLibraryChanged();
  rebuildCatalog();
}

void MediaLibraryPanel::addMoveToMenu(QMenu *menu, const QStringList &assetIds) {
  if (!menu || assetIds.isEmpty() || m_library.folders.isEmpty())
    return;
  QMenu *move = menu->addMenu(QStringLiteral("Mover a…"));
  QAction *ungroup = move->addAction(QStringLiteral("Sin carpeta"));
  connect(ungroup, &QAction::triggered, this,
          [this, assetIds] { onPlaceAssets(QString(), assetIds); });
  std::function<void(QMenu *, const QString &, int)> addChildren;
  addChildren = [this, assetIds, &addChildren](QMenu *parent, const QString &parentId, int depth) {
    for (const vs::media::Folder &f : vs::media::childFolders(m_library, parentId)) {
      const QString label = QString(depth * 2, QLatin1Char(' ')) + f.name;
      QAction *act = parent->addAction(label);
      const QString fid = f.id;
      connect(act, &QAction::triggered, this,
              [this, fid, assetIds] { onPlaceAssets(fid, assetIds); });
      addChildren(parent, f.id, depth + 1);
    }
  };
  addChildren(move, QString(), 0);
}

void MediaLibraryPanel::updateChrome() {
  const QWidget *page = m_tabs ? m_tabs->currentWidget() : nullptr;
  const bool project = page == m_projectPage;
  const bool searchable = project || page == m_resources;
  if (m_search)
    m_search->setVisible(searchable);
  if (m_count)
    m_count->setVisible(searchable);
  if (m_newFolderBtn)
    m_newFolderBtn->setVisible(project);
}

void MediaLibraryPanel::updateCountLabel(int visible, int total) {
  if (!m_count)
    return;
  const bool filtering = !m_filter.trimmed().isEmpty();
  m_count->setText(filtering ? QStringLiteral("%1/%2").arg(visible).arg(total)
                             : QString::number(total));
  const QString tip =
      filtering ? QStringLiteral("%1 de %2 medios").arg(visible).arg(total)
                : (total == 1 ? QStringLiteral("1 medio") : QStringLiteral("%1 medios").arg(total));
  m_count->setToolTip(tip);
  m_count->setAccessibleName(tip);
}

void MediaLibraryPanel::updateDropZoneMode() {
  const bool empty =
      m_cachedAssets.isEmpty() && m_library.folders.isEmpty() && m_filter.trimmed().isEmpty();
  if (m_dropZone) {
    m_dropZone->setMode(DropZoneWidget::Mode::EmptyProminent);
    m_dropZone->setVisible(empty);
  }
  if (m_catalogScroll)
    m_catalogScroll->setVisible(!empty);
}

QStringList MediaLibraryPanel::selectedAssetIds() const {
  QStringList ids;
  for (AssetListWidget *list : m_assetLists) {
    if (!list)
      continue;
    for (int i = 0; i < list->count(); ++i) {
      if (list->item(i)->isSelected())
        ids << list->item(i)->data(Qt::UserRole).toString();
    }
  }
  return ids;
}

void MediaLibraryPanel::updateRowSelection() {
  for (AssetListWidget *list : m_assetLists) {
    if (!list)
      continue;
    for (int i = 0; i < list->count(); ++i) {
      auto *item = list->item(i);
      auto *row = qobject_cast<MediaAssetRowWidget *>(list->itemWidget(item));
      if (row)
        row->setSelected(item->isSelected());
    }
  }
}

void MediaLibraryPanel::onSearchChanged(const QString &text) {
  m_filter = text;
  m_lastFilter.clear();
  refreshAssets();
  if (m_tabs->currentWidget() == m_resources)
    m_resources->setSearchQuery(text);
}

void MediaLibraryPanel::onAssetSelectionChanged() {
  auto *src = qobject_cast<AssetListWidget *>(sender());
  if (src) {
    for (AssetListWidget *list : m_assetLists) {
      if (list == src)
        continue;
      QSignalBlocker blocker(list);
      list->clearSelection();
    }
  }
  updateRowSelection();
  const QString id = currentAssetId();
  if (!id.isEmpty())
    emit assetSelected(id);
}

void MediaLibraryPanel::onAssetDoubleClicked(QListWidgetItem *item) {
  if (!item)
    return;
  const QString id = item->data(Qt::UserRole).toString();
  if (const vs::engine::Asset *a = vs::engine::findById(m_cachedAssets, id)) {
    if (a->missing) {
      relinkAsset(id);
      return;
    }
  }
  emit assetDoubleClicked(id);
}

void MediaLibraryPanel::onAssetContextMenuRequested(const QPoint &pos) {
  auto *list = qobject_cast<AssetListWidget *>(sender());
  if (!list)
    list = m_assets;
  if (!list)
    return;
  QListWidgetItem *item = list->itemAt(pos);
  if (!item)
    return;
  if (!item->isSelected())
    list->setCurrentItem(item, QItemSelectionModel::ClearAndSelect);
  else
    list->setCurrentItem(item, QItemSelectionModel::NoUpdate);
  const QStringList ids = selectedAssetIds();
  const int n = ids.size();
  QMenu menu(this);
  QAction *relink = nullptr;
  if (n == 1) {
    const vs::engine::Asset *a = vs::engine::findById(m_cachedAssets, ids.first());
    const bool missing = a && a->missing;
    relink = menu.addAction(QStringLiteral("Actualizar ruta…"));
    if (missing)
      relink->setToolTip(QStringLiteral("El archivo no está donde lo recuerda el proyecto"));
    menu.addSeparator();
  }
  addMoveToMenu(&menu, ids);
  if (!m_library.folders.isEmpty())
    menu.addSeparator();
  QAction *del = menu.addAction(n > 1 ? QStringLiteral("Borrar %1 medios").arg(n)
                                      : QStringLiteral("Borrar medio"));
  del->setShortcut(QKeySequence::Delete);
  del->setToolTip(QStringLiteral("Eliminar del proyecto"));
  QAction *purge = menu.addAction(n > 1 ? QStringLiteral("Eliminar %1 de disco").arg(n)
                                        : QStringLiteral("Eliminar de disco"));
  purge->setToolTip(QStringLiteral("Eliminar del proyecto y del archivo en disco"));
  const QAction *picked = menu.exec(list->viewport()->mapToGlobal(pos));
  if (picked && picked == relink)
    relinkAsset(ids.first());
  else if (picked == del)
    onDeleteCurrentAssetRequested();
  else if (picked == purge)
    onDeleteLocalAssetRequested();
}

void MediaLibraryPanel::onDeleteCurrentAssetRequested() { deleteSelected(false); }

void MediaLibraryPanel::onDeleteLocalAssetRequested() { deleteSelected(true); }

void MediaLibraryPanel::onRelinkCurrentAssetRequested() {
  const QStringList ids = selectedAssetIds();
  if (ids.size() != 1)
    return;
  relinkAsset(ids.first());
}

void MediaLibraryPanel::updateMissingBanner() {
  if (!m_missingBanner)
    return;
  int n = 0;
  for (const vs::engine::Asset &a : m_cachedAssets) {
    if (a.missing)
      ++n;
  }
  if (n <= 0) {
    m_missingBanner->hide();
    m_missingBanner->clear();
    return;
  }
  m_missingBanner->setText(
      n == 1 ? QStringLiteral("1 medio no se encuentra. Clic derecho → Actualizar ruta…")
             : QStringLiteral("%1 medios no se encuentran. Clic derecho en cada uno → Actualizar "
                              "ruta…")
                   .arg(n));
  m_missingBanner->show();
}

void MediaLibraryPanel::relinkAsset(const QString &id) {
  const vs::engine::Asset *a = vs::engine::findById(m_cachedAssets, id);
  if (!a)
    return;
  const QString oldPath = a->masterPath;
  QString startDir;
  if (!oldPath.isEmpty()) {
    const QFileInfo fi(oldPath);
    startDir = fi.absolutePath();
    if (!QFileInfo::exists(startDir))
      startDir = QFileInfo(a->sourcePath).absolutePath();
    if (!QFileInfo::exists(startDir))
      startDir.clear();
  }
  const QString picked = QFileDialog::getOpenFileName(
      this, QStringLiteral("Actualizar ruta de «%1»").arg(a->displayName()), startDir,
      QStringLiteral("Vídeo o audio (*.mp4 *.mkv *.mov *.webm *.mp3 *.wav *.m4a);;"
                     "Imagen (*.png *.jpg *.jpeg *.webp);;Todos (*)"));
  if (picked.isEmpty())
    return;
  if (!EngineBridge::relinkAsset(id, picked)) {
    QMessageBox::warning(
        this, QStringLiteral("Actualizar ruta"),
        QStringLiteral("No se pudo actualizar la ruta:\n%1").arg(EngineBridge::lastError()));
    return;
  }
  refreshAssets();
  emit assetRelinked(id, oldPath, picked);
}

bool MediaLibraryPanel::assetsHaveFocus() const {
  QWidget *w = QApplication::focusWidget();
  if (!w)
    return false;
  for (AssetListWidget *list : m_assetLists) {
    if (!list)
      continue;
    if (w == list || w == list->viewport() || list->isAncestorOf(w))
      return true;
  }
  return m_catalogHost && m_catalogHost->isAncestorOf(w);
}

bool MediaLibraryPanel::sourceIsAppResource(const QString &path) {
  if (path.isEmpty())
    return false;
  const QString root = QFileInfo(LibraryScanner::resourcesRoot()).canonicalFilePath();
  if (root.isEmpty())
    return false;
  const QString canon = QFileInfo(path).canonicalFilePath();
  return !canon.isEmpty() && (canon == root || canon.startsWith(root + QLatin1Char('/')));
}

QString MediaLibraryPanel::guessLocalSource(const QString &id) const {
  const QString stored = m_assetSources.value(id);
  if (!stored.isEmpty())
    return stored;
#ifdef Q_OS_UNIX
  const QString master = m_assetMasters.value(id);
  const QString name = assetName(id);
  if (master.isEmpty() || name.isEmpty())
    return {};
  const QString root = LibraryScanner::userMediaRoot();
  if (root.isEmpty() || !QFileInfo::exists(root))
    return {};
  QDirIterator it(root, QDir::Files, QDirIterator::Subdirectories);
  int n = 0;
  while (it.hasNext() && n < 200) {
    const QString p = it.next();
    ++n;
    if (QFileInfo(p).fileName() != name)
      continue;
    if (p == master)
      continue;
    if (sameInode(p, master))
      return p;
  }
#endif
  return {};
}

void MediaLibraryPanel::deleteSelected(bool purgeLocal) {
  const QStringList ids = selectedAssetIds();
  if (ids.isEmpty())
    return;
  const QString title = purgeLocal ? QStringLiteral("Eliminar de disco")
                                   : (ids.size() == 1 ? QStringLiteral("Borrar medio")
                                                      : QStringLiteral("Borrar medios"));
  QString body;
  const QString timelineHint =
      QStringLiteral("Si hay clips de este medio en el timeline, también se quitarán.");
  if (purgeLocal) {
    if (ids.size() == 1) {
      body = QStringLiteral("¿Eliminar \"%1\" del proyecto y borrar el archivo en disco?\n"
                            "Esta acción no se puede deshacer.\n%2")
                 .arg(assetName(ids.first()), timelineHint);
      const QString src = guessLocalSource(ids.first());
      if (!src.isEmpty() && !sourceIsAppResource(src))
        body += QStringLiteral("\n\nSe borrará:\n%1").arg(src);
    } else {
      body = QStringLiteral("¿Eliminar %1 medios del proyecto y borrar sus archivos en disco?\n"
                            "Esta acción no se puede deshacer.\n"
                            "Si hay clips de estos medios en el timeline, también se quitarán.")
                 .arg(ids.size());
    }
  } else {
    body = ids.size() == 1
               ? QStringLiteral("¿Eliminar \"%1\" del proyecto?\n"
                                "El archivo original se queda en disco.\n%2")
                     .arg(assetName(ids.first()), timelineHint)
               : QStringLiteral("¿Eliminar %1 medios del proyecto?\n"
                                "Los archivos originales se quedan en disco.\n"
                                "Si hay clips de estos medios en el timeline, también se quitarán.")
                     .arg(ids.size());
  }
  const int answer =
      QMessageBox::question(this, title, body, QMessageBox::Yes | QMessageBox::No, QMessageBox::No);
  if (answer != QMessageBox::Yes)
    return;
  const QVector<vs::engine::Asset> doomed = cachedAssetsByIds(ids);
  QVector<vs::engine::Asset> removed;
  removed.reserve(doomed.size());
  for (const QString &id : ids) {
    const QString src = guessLocalSource(id);
    const bool local = purgeLocal && !sourceIsAppResource(src);
    const bool ok = local ? EngineBridge::deleteAssetLocal(id, src) : EngineBridge::deleteAsset(id);
    if (!ok) {
      QMessageBox::warning(this, title,
                           QStringLiteral("No se pudo borrar:\n%1").arg(EngineBridge::lastError()));
      if (!removed.isEmpty())
        emit assetsDeleted(removed);
      refreshAssets();
      return;
    }
    if (const vs::engine::Asset *a = vs::engine::findById(doomed, id))
      removed.push_back(*a);
  }
  refreshAssets();
  if (purgeLocal && m_userMedia)
    m_userMedia->reload();
  if (!removed.isEmpty())
    emit assetsDeleted(removed);
  const QString next = currentAssetId();
  if (!next.isEmpty())
    emit assetSelected(next);
}

void MediaLibraryPanel::dragEnterEvent(QDragEnterEvent *event) {
  if (event->mimeData()->hasUrls())
    event->acceptProposedAction();
}

void MediaLibraryPanel::dragLeaveEvent(QDragLeaveEvent *event) { QWidget::dragLeaveEvent(event); }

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
