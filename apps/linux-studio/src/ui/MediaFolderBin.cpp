#include "ui/MediaFolderBin.h"
#include "ui/AssetListWidget.h"
#include "ui/IconHelper.h"
#include "ui/Theme.h"

#include <QApplication>
#include <QContextMenuEvent>
#include <QDrag>
#include <QDragEnterEvent>
#include <QDropEvent>
#include <QHBoxLayout>
#include <QLabel>
#include <QMenu>
#include <QMimeData>
#include <QMouseEvent>
#include <QStyle>
#include <QVBoxLayout>

namespace {
constexpr const char *kFolderMime = "application/x-studio-folder";
constexpr const char *kAssetMime = "application/x-studio-asset";
constexpr const char *kAssetIdsMime = "application/x-studio-asset-ids";

class FolderHeader : public QFrame {
public:
  explicit FolderHeader(MediaFolderBin *bin) : QFrame(bin), m_bin(bin) {
    setObjectName(QStringLiteral("MediaFolderHeader"));
    setCursor(Qt::PointingHandCursor);
  }

protected:
  void mousePressEvent(QMouseEvent *event) override {
    if (event->button() == Qt::LeftButton) {
      m_press = event->pos();
      m_dragged = false;
    }
    QFrame::mousePressEvent(event);
  }

  void mouseMoveEvent(QMouseEvent *event) override {
    if (!m_dragged && (event->buttons() & Qt::LeftButton) &&
        (event->pos() - m_press).manhattanLength() >= QApplication::startDragDistance()) {
      m_dragged = true;
      auto *drag = new QDrag(this);
      auto *mime = new QMimeData;
      mime->setData(QString::fromUtf8(kFolderMime), m_bin->folderId().toUtf8());
      drag->setMimeData(mime);
      drag->exec(Qt::MoveAction);
    }
    QFrame::mouseMoveEvent(event);
  }

  void mouseReleaseEvent(QMouseEvent *event) override {
    if (!m_dragged && event->button() == Qt::LeftButton)
      emit m_bin->toggleRequested(m_bin->folderId());
    QFrame::mouseReleaseEvent(event);
  }

  void contextMenuEvent(QContextMenuEvent *event) override {
    QMenu menu(this);
    QAction *sub = menu.addAction(QStringLiteral("Nueva subcarpeta"));
    QAction *ren = menu.addAction(QStringLiteral("Renombrar"));
    QAction *del = menu.addAction(QStringLiteral("Borrar carpeta"));
    const QAction *picked = menu.exec(event->globalPos());
    if (picked == sub)
      emit m_bin->newSubfolderRequested(m_bin->folderId());
    else if (picked == ren)
      emit m_bin->renameRequested(m_bin->folderId());
    else if (picked == del)
      emit m_bin->deleteRequested(m_bin->folderId());
  }

private:
  MediaFolderBin *m_bin = nullptr;
  QPoint m_press;
  bool m_dragged = false;
};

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

MediaFolderBin::MediaFolderBin(const QString &folderId, QWidget *parent)
    : QFrame(parent), m_id(folderId) {
  setObjectName(QStringLiteral("MediaFolderBin"));
  setAcceptDrops(true);

  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(0, 0, 0, 4);
  lay->setSpacing(4);

  m_header = new FolderHeader(this);
  auto *h = new QHBoxLayout(m_header);
  h->setContentsMargins(6, 4, 8, 4);
  h->setSpacing(6);
  m_chevron = new QLabel(m_header);
  m_chevron->setFixedSize(16, 16);
  m_icon = new QLabel(m_header);
  m_icon->setFixedSize(16, 16);
  m_name = new QLabel(m_header);
  m_name->setObjectName(QStringLiteral("EmptyTitle"));
  m_count = new QLabel(m_header);
  m_count->setObjectName(QStringLiteral("MutedLabel"));
  h->addWidget(m_chevron);
  h->addWidget(m_icon);
  h->addWidget(m_name, 1);
  h->addWidget(m_count);

  m_body = new QWidget(this);
  auto *bodyLay = new QVBoxLayout(m_body);
  bodyLay->setContentsMargins(0, 0, 0, 0);
  bodyLay->setSpacing(4);
  m_assets = new AssetListWidget(m_body);
  AssetListWidget::applyCatalogGrid(m_assets);
  m_assets->setBinId(folderId);
  m_childrenLay = new QVBoxLayout;
  m_childrenLay->setContentsMargins(0, 0, 0, 0);
  m_childrenLay->setSpacing(4);
  bodyLay->addWidget(m_assets);
  bodyLay->addLayout(m_childrenLay);

  lay->addWidget(m_header);
  lay->addWidget(m_body);
}

void MediaFolderBin::setHeader(const QString &name, int assetCount, bool expanded, int depth) {
  m_expanded = expanded;
  m_header->layout()->setContentsMargins(6 + depth * 12, 4, 8, 4);
  m_name->setText(name);
  m_name->setToolTip(name);
  m_count->setText(assetCount == 1 ? QStringLiteral("1 medio")
                                   : QStringLiteral("%1 medios").arg(assetCount));
  const QString chevron = expanded ? QStringLiteral(":/icons/chevron-down.svg")
                                   : QStringLiteral(":/icons/chevron-right.svg");
  m_chevron->setPixmap(IconHelper::tintedPixmap(chevron, vs::theme::muted(), 14));
  m_icon->setPixmap(
      IconHelper::tintedPixmap(QStringLiteral(":/icons/folder.svg"), vs::theme::accent(), 16));
  setBodyVisible(expanded);
}

void MediaFolderBin::setBodyVisible(bool on) { m_body->setVisible(on); }

bool MediaFolderBin::acceptStudioMime(const QMimeData *mime) const {
  if (!mime)
    return false;
  return mime->hasFormat(QString::fromUtf8(kAssetMime)) ||
         mime->hasFormat(QString::fromUtf8(kAssetIdsMime)) ||
         mime->hasFormat(QString::fromUtf8(kFolderMime));
}

void MediaFolderBin::setDropActive(bool on) {
  if (property("dropActive").toBool() == on)
    return;
  setProperty("dropActive", on);
  style()->unpolish(this);
  style()->polish(this);
}

void MediaFolderBin::dragEnterEvent(QDragEnterEvent *event) {
  if (!acceptStudioMime(event->mimeData())) {
    event->ignore();
    return;
  }
  setDropActive(true);
  event->acceptProposedAction();
}

void MediaFolderBin::dragLeaveEvent(QDragLeaveEvent *event) {
  setDropActive(false);
  QFrame::dragLeaveEvent(event);
}

void MediaFolderBin::dropEvent(QDropEvent *event) {
  setDropActive(false);
  const QMimeData *mime = event->mimeData();
  if (mime->hasFormat(QString::fromUtf8(kFolderMime))) {
    const QString src = QString::fromUtf8(mime->data(QString::fromUtf8(kFolderMime)));
    if (src.isEmpty() || src == m_id)
      return;
    emit studioFolderDropped(m_id, src);
    event->acceptProposedAction();
    return;
  }
  const QStringList ids = idsFromMime(mime);
  if (ids.isEmpty())
    return;
  emit studioAssetsDropped(m_id, ids);
  event->acceptProposedAction();
}
