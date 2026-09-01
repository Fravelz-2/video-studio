#include "ui/PreviewHost.h"
#include "preview/MpvWidget.h"
#include "preview/SequenceCompositor.h"
#include "ui/AspectGuideOverlay.h"
#include "ui/CanvasOverlay.h"
#include "ui/ProjectSession.h"

#include <QDragEnterEvent>
#include <QDragMoveEvent>
#include <QDropEvent>
#include <QLabel>
#include <QLinearGradient>
#include <QMimeData>
#include <QPainter>
#include <QPaintEvent>
#include <QResizeEvent>
#include <QShowEvent>
#include <QSizePolicy>
#include <QtMath>
#include <QVBoxLayout>

GapBackgroundLayer::GapBackgroundLayer(QWidget *parent) : QWidget(parent) {
  setObjectName(QStringLiteral("PreviewWell"));
  setAttribute(Qt::WA_TransparentForMouseEvents);
}

void GapBackgroundLayer::setBackground(const QString &type, const QColor &c1, const QColor &c2,
                                       double angle, const QPixmap &image, const QString &fit) {
  m_type = type.isEmpty() ? QStringLiteral("color") : type;
  m_c1 = c1.isValid() ? c1 : QColor(vs::background::defaultColor());
  m_c2 = c2.isValid() ? c2 : QColor(vs::background::defaultColor2());
  m_angle = angle;
  m_image = image;
  m_fit = fit.isEmpty() ? QStringLiteral("cover") : fit;
  update();
}

void GapBackgroundLayer::paintEvent(QPaintEvent *event) {
  Q_UNUSED(event);
  QPainter p(this);
  p.setRenderHint(QPainter::SmoothPixmapTransform, true);
  const QRect r = rect();
  if (m_type == QLatin1String("gradient")) {
    const double rad = qDegreesToRadians(m_angle);
    const QPointF c = r.center();
    const double len = qMax(r.width(), r.height());
    const QPointF a = c - QPointF(qCos(rad), qSin(rad)) * len * 0.5;
    const QPointF b = c + QPointF(qCos(rad), qSin(rad)) * len * 0.5;
    QLinearGradient g(a, b);
    g.setColorAt(0.0, m_c1);
    g.setColorAt(1.0, m_c2);
    p.fillRect(r, g);
    return;
  }
  if (m_type == QLatin1String("image") && !m_image.isNull()) {
    p.fillRect(r, m_c1);
    QSize target = m_image.size();
    target.scale(r.size(), m_fit == QLatin1String("contain") ? Qt::KeepAspectRatio
                                                             : Qt::KeepAspectRatioByExpanding);
    const QRect dest(QPoint((r.width() - target.width()) / 2, (r.height() - target.height()) / 2),
                     target);
    p.drawPixmap(dest, m_image);
    return;
  }
  // color (default) and video (mpv shows the file; layer stays solid fallback)
  p.fillRect(r, m_c1);
}

PreviewHost::PreviewHost(QWidget *parent) : QWidget(parent) {
  setObjectName(QStringLiteral("PreviewWell"));
  setMinimumHeight(120);
  setMinimumWidth(320);
  setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Expanding);
  setAcceptDrops(true);
  // Geometry is owned by syncOverlayGeometry (not a QLayout): mpv + overlays must
  // always fill the host so the 16:9 guide can pillarbox/letterbox centered.
  m_preview = new MpvWidget(this);
  m_preview->setObjectName(QStringLiteral("PreviewWell"));
  m_preview->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Ignored);
  m_compositor = new SequenceCompositor(this);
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
  m_gapWrap = new GapBackgroundLayer(this);
  m_gapWrap->hide();
  m_emptyWrap->raise();
  m_gapWrap->raise();
  m_compositor->raise();
  m_aspectGuide->raise();
  m_canvas->raise();
}

void PreviewHost::setAspect(const QString &aspect) {
  if (m_aspectGuide)
    m_aspectGuide->setAspect(aspect);
}

void PreviewHost::setProgramOverlaysVisible(bool canvasOn, bool aspectGuideOn) {
  if (m_canvas)
    m_canvas->setVisible(canvasOn);
  if (m_aspectGuide)
    m_aspectGuide->setVisible(aspectGuideOn);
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

void PreviewHost::setGapBackground(const QString &type, const QString &color, const QString &color2,
                                   double angle, const QString &imagePath, const QString &fit) {
  const QString t = type.isEmpty() ? QStringLiteral("color") : type;
  const QString f = fit.isEmpty() ? QStringLiteral("cover") : fit;
  const bool same = t == m_gapType && color == m_gapColor && color2 == m_gapColor2 &&
                    qFuzzyCompare(angle + 1.0, m_gapAngle + 1.0) && imagePath == m_gapImagePath &&
                    f == m_gapFit;
  if (same)
    return;

  const bool needLoad =
      t == QLatin1String("image") && !imagePath.isEmpty() &&
      (imagePath != m_gapImagePath || m_gapImage.isNull() || m_gapType != QLatin1String("image"));
  if (needLoad) {
    m_gapImage = QPixmap();
    m_gapImage.load(imagePath);
  } else if (t != QLatin1String("image")) {
    m_gapImage = QPixmap();
  }

  m_gapType = t;
  m_gapColor = color;
  m_gapColor2 = color2;
  m_gapAngle = angle;
  m_gapImagePath = imagePath;
  m_gapFit = f;

  if (m_gapWrap)
    m_gapWrap->setBackground(t, QColor(color), QColor(color2), angle, m_gapImage, f);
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

void PreviewHost::setCompositorCache(TimelineMediaCache *cache) {
  if (m_compositor)
    m_compositor->setCache(cache);
}

void PreviewHost::syncOverlayGeometry() {
  const QRect r = rect();
  if (m_preview)
    m_preview->setGeometry(r);
  if (m_compositor)
    m_compositor->setGeometry(r);
  if (m_aspectGuide)
    m_aspectGuide->setGeometry(r);
  if (m_canvas)
    m_canvas->setGeometry(r);
  if (m_emptyWrap)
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
    const QRect r = rect();
    const QPoint p = event->position().toPoint() - r.topLeft();
    const QPointF n(double(p.x()) / qMax(1, r.width()), double(p.y()) / qMax(1, r.height()));
    emit textPresetDropped(n);
    event->acceptProposedAction();
  }
}
