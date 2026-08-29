#pragma once

#include <QEvent>
#include <QListWidget>
#include <QMimeData>
#include <QMouseEvent>

class AssetListWidget : public QListWidget {
  Q_OBJECT
public:
  explicit AssetListWidget(QWidget *parent = nullptr);

  void setBinId(const QString &id) { m_binId = id; }
  QString binId() const { return m_binId; }
  void fitHeightToContents();
  static void applyCatalogGrid(AssetListWidget *list);

signals:
  void studioAssetsDropped(const QString &binId, const QStringList &ids);
  void studioFolderDropped(const QString &binId, const QString &folderId);

protected:
  QMimeData *mimeData(const QList<QListWidgetItem *> &items) const override;
  void startDrag(Qt::DropActions supportedActions) override;
  void mouseMoveEvent(QMouseEvent *event) override;
  bool viewportEvent(QEvent *event) override;
  void dragEnterEvent(QDragEnterEvent *event) override;
  void dragLeaveEvent(QDragLeaveEvent *event) override;
  void dropEvent(QDropEvent *event) override;

private:
  void applyHover(QListWidgetItem *over);
  void setDropActive(bool on);
  bool acceptStudioMime(const QMimeData *mime) const;

  QString m_binId;
};
