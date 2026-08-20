#include "ui/PreviewHost.h"
#include "preview/MpvWidget.h"
#include "ui/AspectGuideOverlay.h"
#include "ui/CanvasOverlay.h"

#include <QDragEnterEvent>
#include <QDragMoveEvent>
#include <QDropEvent>
#include <QLabel>
#include <QMimeData>
#include <QResizeEvent>
#include <QShowEvent>
#include <QVBoxLayout>

PreviewHost::PreviewHost(QWidget *parent) : QWidget(parent) {
  setMinimumHeight(280);
  setAcceptDrops(true);
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(0, 0, 0, 0);
  m_preview = new MpvWidget(this);
  m_preview->setObjectName(QStringLiteral("PreviewWell"));
  lay->addWidget(m_preview, 1);
  m_aspectGuide = new AspectGuideOverlay(this);
  m_canvas = new CanvasOverlay(this);
  m_emptyWrap = new QWidget(this);
  m_emptyWrap->setAttribute(Qt::WA_TransparentForMouseEvents);
  auto *emptyLay = new QVBoxLayout(m_emptyWrap);
  emptyLay->setAlignment(Qt::AlignCenter);
  m_emptyTitle = new QLabel(QStringLiteral("Sin clip"), m_emptyWrap);
  m_emptyTitle->setObjectName(QStringLiteral("EmptyTitle"));
  m_emptyTitle->setAlignment(Qt::AlignCenter);
  m_emptyHint = new QLabel(m_emptyWrap);
  m_emptyHint->setObjectName(QStringLiteral("EmptyHint"));
  m_emptyHint->setAlignment(Qt::AlignCenter);
  m_emptyHint->setWordWrap(true);
  emptyLay->addWidget(m_emptyTitle);
  emptyLay->addWidget(m_emptyHint);
  m_gapWrap = new QWidget(this);
  m_gapWrap->setObjectName(QStringLiteral("PreviewWell"));
  m_gapWrap->setAttribute(Qt::WA_TransparentForMouseEvents);
  auto *gapLay = new QVBoxLayout(m_gapWrap);
  gapLay->setAlignment(Qt::AlignCenter);
  m_gapTitle = new QLabel(QString(), m_gapWrap);
  m_gapTitle->setObjectName(QStringLiteral("EmptyTitle"));
  m_gapTitle->setAlignment(Qt::AlignCenter);
  m_gapTitle->setWordWrap(true);
  m_gapTitle->hide();
  m_gapHint = new QLabel(QString(), m_gapWrap);
  m_gapHint->setObjectName(QStringLiteral("EmptyHint"));
  m_gapHint->setAlignment(Qt::AlignCenter);
  m_gapHint->setWordWrap(true);
  m_gapHint->hide();
  gapLay->addWidget(m_gapTitle);
  gapLay->addWidget(m_gapHint);
  m_gapWrap->hide();
  m_emptyWrap->raise();
  m_gapWrap->raise();
  m_aspectGuide->raise();
  m_canvas->raise();
}

void PreviewHost::setAspect(const QString &aspect) {
  if (m_aspectGuide)
    m_aspectGuide->setAspect(aspect);
}

void PreviewHost::setEmptyVisible(bool on) { m_emptyWrap->setVisible(on); }

void PreviewHost::setGapVisible(bool on) {
  m_gapMode = on;
  syncGapLayer();
}

void PreviewHost::setPlayerVisible(bool on) {
  m_playerVisible = on;
  if (m_preview)
    m_preview->setVisible(on);
  syncGapLayer();
}

void PreviewHost::syncGapLayer() {
  if (m_gapWrap)
    m_gapWrap->setVisible(!m_playerVisible || m_gapMode);
}

void PreviewHost::setEmptyText(const QString &title, const QString &hint) {
  m_emptyTitle->setText(title);
  m_emptyHint->setText(hint);
}

void PreviewHost::resizeEvent(QResizeEvent *event) {
  QWidget::resizeEvent(event);
  syncOverlayGeometry();
}

void PreviewHost::showEvent(QShowEvent *event) {
  QWidget::showEvent(event);
  syncOverlayGeometry();
}

void PreviewHost::syncOverlayGeometry() {
  const QRect r = m_preview->geometry();
  if (m_aspectGuide)
    m_aspectGuide->setGeometry(r);
  m_canvas->setGeometry(r);
  m_emptyWrap->setGeometry(r);
  if (m_gapWrap)
    m_gapWrap->setGeometry(r);
}

void PreviewHost::dragEnterEvent(QDragEnterEvent *event) {
  if (event->mimeData()->hasFormat(QStringLiteral("application/x-studio-asset")) ||
      event->mimeData()->hasFormat(QStringLiteral("application/x-studio-text-preset")))
    event->acceptProposedAction();
}

void PreviewHost::dragMoveEvent(QDragMoveEvent *event) {
  if (event->mimeData()->hasFormat(QStringLiteral("application/x-studio-asset")) ||
      event->mimeData()->hasFormat(QStringLiteral("application/x-studio-text-preset")))
    event->acceptProposedAction();
}

void PreviewHost::dropEvent(QDropEvent *event) {
  const QMimeData *mime = event->mimeData();
  if (mime->hasFormat(QStringLiteral("application/x-studio-asset"))) {
    const QByteArray id = mime->data(QStringLiteral("application/x-studio-asset"));
    if (!id.isEmpty()) {
      emit assetDropped(QString::fromUtf8(id));
      event->acceptProposedAction();
      return;
    }
  }
  if (mime->hasFormat(QStringLiteral("application/x-studio-text-preset"))) {
    const QRect r = m_preview ? m_preview->geometry() : rect();
    const QPoint p = event->position().toPoint() - r.topLeft();
    const QPointF n(double(p.x()) / qMax(1, r.width()), double(p.y()) / qMax(1, r.height()));
    emit textPresetDropped(n);
    event->acceptProposedAction();
  }
}
