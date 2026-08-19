#include "ui/PreviewHost.h"
#include "preview/MpvWidget.h"
#include "ui/AspectGuideOverlay.h"
#include "ui/CanvasOverlay.h"

#include <QLabel>
#include <QResizeEvent>
#include <QShowEvent>
#include <QVBoxLayout>

PreviewHost::PreviewHost(QWidget *parent) : QWidget(parent) {
  setMinimumHeight(280);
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
  m_gapTitle = new QLabel(m_gapWrap);
  m_gapTitle->setObjectName(QStringLiteral("MutedLabel"));
  m_gapTitle->setAlignment(Qt::AlignCenter);
  m_gapTitle->hide();
  gapLay->addWidget(m_gapTitle);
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
