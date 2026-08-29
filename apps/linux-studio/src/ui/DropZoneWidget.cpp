#include "ui/DropZoneWidget.h"
#include "ui/IconHelper.h"
#include "ui/Theme.h"

#include <QDragEnterEvent>
#include <QDropEvent>
#include <QHBoxLayout>
#include <QLabel>
#include <QMouseEvent>
#include <QKeyEvent>
#include <QMimeData>
#include <QStyle>
#include <QVBoxLayout>

DropZoneWidget::DropZoneWidget(QWidget *parent) : QFrame(parent) {
  setObjectName(QStringLiteral("DropZone"));
  setAcceptDrops(true);
  setCursor(Qt::PointingHandCursor);
  setFocusPolicy(Qt::StrongFocus);
  setAccessibleName(QStringLiteral("Zona para importar vídeo o audio"));

  m_layout = new QVBoxLayout(this);
  m_layout->setContentsMargins(12, 12, 12, 12);
  m_layout->setSpacing(6);

  m_icon = new QLabel(this);
  m_icon->setAlignment(Qt::AlignCenter);
  m_icon->setPixmap(
      IconHelper::tintedPixmap(QStringLiteral(":/icons/upload.svg"), vs::theme::muted(), 32));

  m_hint = new QLabel(QStringLiteral("Arrastra vídeo o audio aquí"), this);
  m_hint->setObjectName(QStringLiteral("EmptyTitle"));
  m_hint->setAlignment(Qt::AlignCenter);
  m_hint->setWordWrap(true);

  m_subtitle = new QLabel(this);
  m_subtitle->setObjectName(QStringLiteral("MutedLabel"));
  m_subtitle->setAlignment(Qt::AlignCenter);
  m_subtitle->setWordWrap(true);
  m_subtitle->hide();

  m_asset = new QLabel(this);
  m_asset->setObjectName(QStringLiteral("MonoLabel"));
  m_asset->setAlignment(Qt::AlignCenter);
  m_asset->setWordWrap(true);
  m_asset->hide();

  m_layout->addStretch(1);
  m_layout->addWidget(m_icon, 0, Qt::AlignHCenter);
  m_layout->addWidget(m_hint);
  m_layout->addWidget(m_subtitle);
  m_layout->addWidget(m_asset);
  m_layout->addStretch(1);

  applyMode();
}

void DropZoneWidget::setHint(const QString &text) { m_hint->setText(text); }

void DropZoneWidget::setSubtitle(const QString &text) {
  m_subtitle->setText(text);
  m_subtitle->setVisible(!text.isEmpty());
}

void DropZoneWidget::setMode(Mode mode) {
  if (m_mode == mode)
    return;
  m_mode = mode;
  applyMode();
}

void DropZoneWidget::applyMode() {
  const bool compact = m_mode == Mode::CompactFooter;
  setProperty("compact", compact);
  setProperty("empty", !compact);
  if (compact) {
    m_layout->setContentsMargins(12, vs::theme::chromePadY, 12, 12);
    m_layout->setSpacing(6);
    setMinimumHeight(vs::theme::dropZoneCompactMinH);
    setMaximumHeight(QWIDGETSIZE_MAX);
    setSizePolicy(QSizePolicy::Preferred, QSizePolicy::Maximum);
    m_icon->setPixmap(
        IconHelper::tintedPixmap(QStringLiteral(":/icons/upload.svg"), vs::theme::muted(), 16));
    m_hint->setText(QStringLiteral("Importar"));
    m_hint->setObjectName(QStringLiteral("MutedLabel"));
    m_subtitle->hide();
    m_icon->show();
    if (!m_hasAsset)
      m_hint->show();
  } else {
    m_layout->setContentsMargins(12, 12, 12, 12);
    m_layout->setSpacing(6);
    setMinimumHeight(vs::theme::dropZoneEmptyMinH);
    setMaximumHeight(QWIDGETSIZE_MAX);
    setSizePolicy(QSizePolicy::Preferred, QSizePolicy::Preferred);
    m_icon->setPixmap(
        IconHelper::tintedPixmap(QStringLiteral(":/icons/upload.svg"), vs::theme::muted(), 32));
    m_hint->setText(QStringLiteral("Arrastra vídeo o audio aquí"));
    m_hint->setObjectName(QStringLiteral("EmptyTitle"));
    m_subtitle->setVisible(!m_hasAsset && !m_subtitle->text().isEmpty());
    m_icon->show();
  }
  style()->unpolish(this);
  style()->polish(this);
  updateGeometry();
  update();
}

void DropZoneWidget::setAssetName(const QString &name) {
  m_hasAsset = !name.isEmpty();
  m_asset->setText(name);
  m_asset->setVisible(m_hasAsset);
  m_hint->setVisible(!m_hasAsset);
  m_subtitle->setVisible(!m_hasAsset && m_mode == Mode::EmptyProminent &&
                         !m_subtitle->text().isEmpty());
  m_icon->setVisible(!m_hasAsset);
}

void DropZoneWidget::clearAsset() { setAssetName({}); }

void DropZoneWidget::setHover(bool on) {
  setProperty("hover", on);
  style()->unpolish(this);
  style()->polish(this);
}

void DropZoneWidget::mousePressEvent(QMouseEvent *event) {
  if (event->button() == Qt::LeftButton)
    emit importClicked();
  QFrame::mousePressEvent(event);
}

void DropZoneWidget::keyPressEvent(QKeyEvent *event) {
  if (event->key() == Qt::Key_Return || event->key() == Qt::Key_Enter ||
      event->key() == Qt::Key_Space) {
    emit importClicked();
    event->accept();
    return;
  }
  QFrame::keyPressEvent(event);
}

void DropZoneWidget::dragEnterEvent(QDragEnterEvent *event) {
  if (event->mimeData()->hasUrls()) {
    event->acceptProposedAction();
    setHover(true);
  }
}

void DropZoneWidget::dragLeaveEvent(QDragLeaveEvent *) { setHover(false); }

void DropZoneWidget::dropEvent(QDropEvent *event) {
  setHover(false);
  QStringList paths;
  for (const QUrl &u : event->mimeData()->urls()) {
    if (u.isLocalFile())
      paths << u.toLocalFile();
  }
  if (!paths.isEmpty()) {
    emit filesDropped(paths);
    event->acceptProposedAction();
  }
}
