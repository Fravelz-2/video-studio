#include "ui/AssetListWidget.h"
#include "ui/MediaAssetRowWidget.h"

#include <QAbstractItemView>
#include <QCursor>
#include <QDrag>
#include <QDragEnterEvent>
#include <QDropEvent>
#include <QEvent>
#include <QListView>
#include <QMimeData>
#include <QMouseEvent>
#include <QPainter>
#include <QPixmap>
#include <QStyle>

namespace {
constexpr const char *kFolderMime = "application/x-studio-folder";
constexpr const char *kAssetMime = "application/x-studio-asset";
constexpr const char *kAssetIdsMime = "application/x-studio-asset-ids";

QStringList idsFromMime(const QMimeData *mime) {
  if (!mime)
    return {};
  if (mime->hasFormat(QString::fromUtf8(kAssetIdsMime))) {
    return QString::fromUtf8(mime->data(QString::fromUtf8(kAssetIdsMime)))
        .split(QLatin1Char('\n'), Qt::SkipEmptyParts);
  }
  if (mime->hasFormat(QString::fromUtf8(kAssetMime)))
    return {QString::fromUtf8(mime->data(QString::fromUtf8(kAssetMime)))};
  return {};
}
} // namespace

AssetListWidget::AssetListWidget(QWidget *parent) : QListWidget(parent) {
  viewport()->setMouseTracking(true);
  setSelectionMode(QAbstractItemView::ExtendedSelection);
  setAcceptDrops(true);
  setDropIndicatorShown(false);
}

void AssetListWidget::applyCatalogGrid(AssetListWidget *list) {
  list->setObjectName(QStringLiteral("AssetGrid"));
  list->setViewMode(QListView::IconMode);
  list->setResizeMode(QListView::Adjust);
  list->setMovement(QListView::Static);
  list->setFlow(QListView::LeftToRight);
  list->setWrapping(true);
  list->setUniformItemSizes(true);
  list->setSpacing(8);
  list->setGridSize(QSize(130, 118));
  list->setHorizontalScrollBarPolicy(Qt::ScrollBarAlwaysOff);
  list->setVerticalScrollBarPolicy(Qt::ScrollBarAlwaysOff);
  list->setVerticalScrollMode(QAbstractItemView::ScrollPerPixel);
  list->setDragEnabled(true);
  list->setDragDropMode(QAbstractItemView::DragDrop);
  list->setDefaultDropAction(Qt::MoveAction);
  list->setContextMenuPolicy(Qt::CustomContextMenu);
}

void AssetListWidget::fitHeightToContents() {
  if (count() == 0) {
    setFixedHeight(0);
    hide();
    return;
  }
  show();
  const int cellW = qMax(1, gridSize().width() + spacing());
  const int avail = qMax(cellW, width());
  const int cols = qMax(1, avail / cellW);
  const int rows = (count() + cols - 1) / cols;
  const int cellH = qMax(1, gridSize().height() + spacing());
  setFixedHeight(rows * cellH + spacing());
}

QMimeData *AssetListWidget::mimeData(const QList<QListWidgetItem *> &items) const {
  QMimeData *m = QListWidget::mimeData(items);
  QStringList ids;
  ids.reserve(items.size());
  for (QListWidgetItem *item : items) {
    const QString id = item->data(Qt::UserRole).toString();
    if (!id.isEmpty())
      ids << id;
  }
  if (!ids.isEmpty()) {
    m->setData(QString::fromUtf8(kAssetMime), ids.first().toUtf8());
    m->setData(QString::fromUtf8(kAssetIdsMime), ids.join(QLatin1Char('\n')).toUtf8());
  }
  return m;
}

void AssetListWidget::startDrag(Qt::DropActions supportedActions) {
  const QList<QListWidgetItem *> items = selectedItems();
  QListWidgetItem *item = currentItem();
  if (!item && !items.isEmpty())
    item = items.first();
  if (!item)
    return;
  auto *drag = new QDrag(this);
  drag->setMimeData(mimeData(items.isEmpty() ? QList<QListWidgetItem *>{item} : items));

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

bool AssetListWidget::acceptStudioMime(const QMimeData *mime) const {
  if (!mime)
    return false;
  return mime->hasFormat(QString::fromUtf8(kAssetMime)) ||
         mime->hasFormat(QString::fromUtf8(kAssetIdsMime)) ||
         mime->hasFormat(QString::fromUtf8(kFolderMime));
}

void AssetListWidget::setDropActive(bool on) {
  if (property("dropActive").toBool() == on)
    return;
  setProperty("dropActive", on);
  style()->unpolish(this);
  style()->polish(this);
}

void AssetListWidget::dragEnterEvent(QDragEnterEvent *event) {
  if (!acceptStudioMime(event->mimeData())) {
    event->ignore();
    return;
  }
  setDropActive(true);
  event->acceptProposedAction();
}

void AssetListWidget::dragLeaveEvent(QDragLeaveEvent *event) {
  setDropActive(false);
  QListWidget::dragLeaveEvent(event);
}

void AssetListWidget::dropEvent(QDropEvent *event) {
  setDropActive(false);
  const QMimeData *mime = event->mimeData();
  if (mime->hasFormat(QString::fromUtf8(kFolderMime))) {
    const QString src = QString::fromUtf8(mime->data(QString::fromUtf8(kFolderMime)));
    if (!src.isEmpty()) {
      emit studioFolderDropped(m_binId, src);
      event->acceptProposedAction();
    }
    return;
  }
  const QStringList ids = idsFromMime(mime);
  if (ids.isEmpty())
    return;
  emit studioAssetsDropped(m_binId, ids);
  event->acceptProposedAction();
}
