#pragma once

#include "ui/MediaBins.h"
#include "ui/TimelineLane.h"

#include <QHash>
#include <QPoint>
#include <QStringList>
#include <QVector>
#include <QWidget>

#include "ui/EngineJson.h"

class AssetListWidget;
class DropZoneWidget;
class IconButton;
class QLabel;
class QLineEdit;
class QListWidget;
class QListWidgetItem;
class QMenu;
class QResizeEvent;
class QScrollArea;
class QTabWidget;
class QVBoxLayout;
class ResourcesTab;
class UserMediaTab;

class MediaLibraryPanel : public QWidget {
  Q_OBJECT
public:
  explicit MediaLibraryPanel(QWidget *parent = nullptr);

  void refreshAssets();
  void setProxyPendingCount(int n);
  void switchToProjectTab();
  void selectAsset(const QString &id);
  QString currentAssetId() const;
  QString assetName(const QString &id) const;
  QString assetMasterPath(const QString &id) const;
  MediaStreams assetStreams(const QString &id) const;
  bool assetsHaveFocus() const;

  void setLibrary(const vs::media::LibraryOrg &org);
  vs::media::LibraryOrg library() const { return m_library; }

signals:
  void importRequested();
  void importPaths(const QStringList &paths);
  void assetSelected(const QString &id);
  void assetDoubleClicked(const QString &id);
  void libraryChanged();
  /// Assets already removed from the catalog (and, if asked, from disk).
  void assetsDeleted(const QVector<vs::engine::Asset> &assets);
  /// Medio cuya ruta se acaba de actualizar (timeline debe remapear clips).
  void assetRelinked(const QString &assetId, const QString &oldPath, const QString &newPath);

protected:
  void dragEnterEvent(QDragEnterEvent *event) override;
  void dragLeaveEvent(QDragLeaveEvent *event) override;
  void dropEvent(QDropEvent *event) override;
  void resizeEvent(QResizeEvent *event) override;

private slots:
  void onSearchChanged(const QString &text);
  void onAssetSelectionChanged();
  void onAssetDoubleClicked(QListWidgetItem *item);
  void onAssetContextMenuRequested(const QPoint &pos);
  void onDeleteCurrentAssetRequested();
  void onDeleteLocalAssetRequested();
  void onRelinkCurrentAssetRequested();

private:
  void updateDropZoneMode();
  void updateChrome();
  void updateCountLabel(int visible, int total);
  void updateRowSelection();
  QStringList selectedAssetIds() const;
  void deleteSelected(bool purgeLocal);
  void relinkAsset(const QString &id);
  void updateMissingBanner();
  QVector<vs::engine::Asset> cachedAssetsByIds(const QStringList &ids) const;
  QString guessLocalSource(const QString &id) const;
  static bool sourceIsAppResource(const QString &path);
  static QString kindFromName(const QString &name);
  static QString formatBytes(qint64 bytes);

  void rebuildCatalog();
  void addFolderBin(QVBoxLayout *lay, const QString &folderId, int depth);
  void populateAssetList(AssetListWidget *list, const QStringList &ids);
  void connectAssetList(AssetListWidget *list);
  void fitCatalogGrids();
  void noteLibraryChanged();
  void createFolderAt(const QString &parentId);
  void onToggleFolder(const QString &id);
  void onRenameFolder(const QString &id);
  void onDeleteFolder(const QString &id);
  void onPlaceAssets(const QString &folderId, const QStringList &ids);
  void onMoveBin(const QString &targetId, const QString &sourceId);
  void addMoveToMenu(QMenu *menu, const QStringList &assetIds);
  QStringList visibleAssetIdsInFolder(const QString &folderId) const;
  bool anyFolderVisible() const;

  QTabWidget *m_tabs = nullptr;
  QWidget *m_projectPage = nullptr;
  QLabel *m_missingBanner = nullptr;
  QLineEdit *m_search = nullptr;
  QLabel *m_count = nullptr;
  QLabel *m_searchEmpty = nullptr;
  IconButton *m_newFolderBtn = nullptr;
  IconButton *m_importBtn = nullptr;
  QScrollArea *m_catalogScroll = nullptr;
  QWidget *m_catalogHost = nullptr;
  QVBoxLayout *m_catalogLay = nullptr;
  AssetListWidget *m_assets = nullptr;
  QVector<AssetListWidget *> m_assetLists;
  DropZoneWidget *m_dropZone = nullptr;
  ResourcesTab *m_resources = nullptr;
  UserMediaTab *m_userMedia = nullptr;
  QString m_filter;
  int m_proxyPending = 0;
  QString m_lastAssetsJson;
  QString m_lastFilter;
  int m_lastProxyPending = -1;
  QHash<QString, QString> m_assetNames;
  QHash<QString, QString> m_assetMasters;
  QHash<QString, QString> m_assetSources;
  QHash<QString, bool> m_streamsKnown;
  QHash<QString, bool> m_hasVideo;
  QHash<QString, bool> m_hasAudio;
  QVector<vs::engine::Asset> m_cachedAssets;
  vs::media::LibraryOrg m_library;
  bool m_assetsListed = false;
};
