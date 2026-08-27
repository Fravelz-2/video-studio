#pragma once

#include <QHash>
#include <QPoint>
#include <QStringList>
#include <QWidget>

class DropZoneWidget;
class PanelHeader;
class QLabel;
class QLineEdit;
class QListWidget;
class QListWidgetItem;
class QTabWidget;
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
  bool assetsHaveFocus() const;

signals:
  void importRequested();
  void importPaths(const QStringList &paths);
  void assetSelected(const QString &id);
  void assetDoubleClicked(const QString &id);

protected:
  void dragEnterEvent(QDragEnterEvent *event) override;
  void dragLeaveEvent(QDragLeaveEvent *event) override;
  void dropEvent(QDropEvent *event) override;

private slots:
  void onSearchChanged(const QString &text);
  void onAssetSelectionChanged();
  void onAssetDoubleClicked(QListWidgetItem *item);
  void onAssetContextMenuRequested(const QPoint &pos);
  void onDeleteCurrentAssetRequested();
  void onDeleteLocalAssetRequested();

private:
  void updateDropZoneMode();
  void updateRowSelection();
  QStringList selectedAssetIds() const;
  void deleteSelected(bool purgeLocal);
  QString guessLocalSource(const QString &id) const;
  static bool sourceIsAppResource(const QString &path);
  static QString kindFromName(const QString &name);
  static QString formatBytes(qint64 bytes);

  PanelHeader *m_header = nullptr;
  QTabWidget *m_tabs = nullptr;
  QWidget *m_projectPage = nullptr;
  QLineEdit *m_search = nullptr;
  QLabel *m_searchEmpty = nullptr;
  QListWidget *m_assets = nullptr;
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
};
