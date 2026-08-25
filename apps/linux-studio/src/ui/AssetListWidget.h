#pragma once

#include <QEvent>
#include <QListWidget>
#include <QMimeData>
#include <QMouseEvent>

class AssetListWidget : public QListWidget {
public:
  explicit AssetListWidget(QWidget *parent = nullptr);

protected:
  QMimeData *mimeData(const QList<QListWidgetItem *> &items) const override;
  void startDrag(Qt::DropActions supportedActions) override;
  void mouseMoveEvent(QMouseEvent *event) override;
  bool viewportEvent(QEvent *event) override;

private:
  void applyHover(QListWidgetItem *over);
};
