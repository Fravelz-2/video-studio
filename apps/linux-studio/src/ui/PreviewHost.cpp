#include "ui/PreviewHost.h"
#include "preview/MpvWidget.h"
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
  lay->addWidget(m_preview, 1);
  m_canvas = new CanvasOverlay(this);
  m_canvas->setAttribute(Qt::WA_TransparentForMouseEvents, false);
  m_emptyWrap = new QWidget(this);
  m_emptyWrap->setAttribute(Qt::WA_TransparentForMouseEvents);
  auto *emptyLay = new QVBoxLayout(m_emptyWrap);
  emptyLay->setAlignment(Qt::AlignCenter);
  m_emptyTitle = new QLabel(QStringLiteral("Sin media"), m_emptyWrap);
  m_emptyTitle->setObjectName(QStringLiteral("EmptyTitle"));
  m_emptyTitle->setAlignment(Qt::AlignCenter);
  m_emptyHint = new QLabel(m_emptyWrap);
  m_emptyHint->setObjectName(QStringLiteral("EmptyHint"));
  m_emptyHint->setAlignment(Qt::AlignCenter);
  m_emptyHint->setWordWrap(true);
  emptyLay->addWidget(m_emptyTitle);
  emptyLay->addWidget(m_emptyHint);
  m_emptyWrap->raise();
  m_canvas->raise();
}

void PreviewHost::setEmptyVisible(bool on) { m_emptyWrap->setVisible(on); }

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
  m_canvas->setGeometry(r);
  m_emptyWrap->setGeometry(r);
}
