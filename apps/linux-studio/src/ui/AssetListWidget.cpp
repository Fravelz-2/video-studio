#include "ui/AssetListWidget.h"
#include "ui/MediaAssetRowWidget.h"

#include <QAbstractItemView>
#include <QCursor>
#include <QDrag>
#include <QEvent>
#include <QMimeData>
#include <QMouseEvent>
#include <QPainter>
#include <QPixmap>

AssetListWidget::AssetListWidget(QWidget *parent) : QListWidget(parent) {
  viewport()->setMouseTracking(true);
  setSelectionMode(QAbstractItemView::ExtendedSelection);
}

QMimeData *AssetListWidget::mimeData(const QList<QListWidgetItem *> &items) const {
  QMimeData *m = QListWidget::mimeData(items);
  if (!items.isEmpty())
    m->setData(QStringLiteral("application/x-studio-asset"),
               items.first()->data(Qt::UserRole).toString().toUtf8());
  return m;
}

void AssetListWidget::startDrag(Qt::DropActions supportedActions) {
  QListWidgetItem *item = currentItem();
  if (!item)
    return;
  auto *drag = new QDrag(this);
  drag->setMimeData(mimeData({item}));

  QPixmap src;
  if (auto *row = qobject_cast<MediaAssetRowWidget *>(itemWidget(item)))
    src = row->grab();
  if (src.isNull()) {
    src = QPixmap(visualItemRect(item).size());
    src.fill(Qt::transparent);
  }
  QPixmap ghost(src.size());
  ghost.fill(Qt::transparent);
  {
    QPainter p(&ghost);
    p.setRenderHint(QPainter::Antialiasing, true);
    p.setOpacity(0.88);
    p.drawPixmap(0, 0, src);
  }
  drag->setPixmap(ghost);
  const QPoint hot = viewport()->mapFromGlobal(QCursor::pos()) - visualItemRect(item).topLeft();
  drag->setHotSpot(QPoint(qBound(0, hot.x(), ghost.width()), qBound(0, hot.y(), ghost.height())));
  drag->exec(supportedActions, Qt::CopyAction);
}

void AssetListWidget::mouseMoveEvent(QMouseEvent *event) {
  applyHover(itemAt(event->pos()));
  QListWidget::mouseMoveEvent(event);
}

bool AssetListWidget::viewportEvent(QEvent *event) {
  if (event->type() == QEvent::Leave)
    applyHover(nullptr);
  return QListWidget::viewportEvent(event);
}

void AssetListWidget::applyHover(QListWidgetItem *over) {
  viewport()->setCursor(over ? Qt::OpenHandCursor : Qt::ArrowCursor);
  for (int i = 0; i < count(); ++i) {
    auto *row = qobject_cast<MediaAssetRowWidget *>(itemWidget(item(i)));
    if (row)
      row->setHovered(item(i) == over);
  }
}
