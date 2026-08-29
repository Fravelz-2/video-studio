#pragma once

#include <QFrame>
#include <QString>

class AssetListWidget;
class QLabel;
class QMimeData;
class QVBoxLayout;

class MediaFolderBin : public QFrame {
  Q_OBJECT
public:
  explicit MediaFolderBin(const QString &folderId, QWidget *parent = nullptr);

  QString folderId() const { return m_id; }
  AssetListWidget *assetList() const { return m_assets; }
  QVBoxLayout *childrenLayout() const { return m_childrenLay; }
  void setHeader(const QString &name, int assetCount, bool expanded, int depth);
  void setBodyVisible(bool on);

signals:
  void toggleRequested(const QString &id);
  void newSubfolderRequested(const QString &parentId);
  void renameRequested(const QString &id);
  void deleteRequested(const QString &id);
  void studioAssetsDropped(const QString &folderId, const QStringList &ids);
  void studioFolderDropped(const QString &targetId, const QString &sourceId);

protected:
  void dragEnterEvent(QDragEnterEvent *event) override;
  void dragLeaveEvent(QDragLeaveEvent *event) override;
  void dropEvent(QDropEvent *event) override;

private:
  void setDropActive(bool on);
  bool acceptStudioMime(const QMimeData *mime) const;

  QString m_id;
  QFrame *m_header = nullptr;
  QLabel *m_chevron = nullptr;
  QLabel *m_icon = nullptr;
  QLabel *m_name = nullptr;
  QLabel *m_count = nullptr;
  QWidget *m_body = nullptr;
  AssetListWidget *m_assets = nullptr;
  QVBoxLayout *m_childrenLay = nullptr;
  bool m_expanded = true;
};
