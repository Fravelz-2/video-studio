#include "preview/SequenceCompositor.h"
#include "preview/DecoderSlot.h"
#include "ui/EffectCatalog.h"
#include "ui/Theme.h"
#include "ui/TransitionBlend.h"

#include <QColor>
#include <QLinearGradient>
#include <QPainter>
#include <QPaintEvent>
#include <QtMath>

SequenceCompositor::SequenceCompositor(QWidget *parent) : QWidget(parent) {
  setAttribute(Qt::WA_TransparentForMouseEvents, true);
  setObjectName(QStringLiteral("PreviewWell"));
  m_slot = new DecoderSlot(this);
  hide();
}

void SequenceCompositor::setCache(TimelineMediaCache *cache) {
  if (m_slot)
    m_slot->setCache(cache);
}

void SequenceCompositor::setEnabledCompositor(bool on) {
  m_on = on;
  setVisible(on);
  if (on)
    update();
}

void SequenceCompositor::setBackground(const ProjectBackground &bg, const QPixmap &image) {
  m_bg = bg;
  m_bgImage = image;
  update();
}

void SequenceCompositor::setResolved(const vs::ResolvedFrame &frame,
                                     const QVector<TimelineClip> &clips) {
  m_frame = frame;
  m_clips = clips;
  update();
}

QRect SequenceCompositor::layerRect(const ClipTransform &xf) const {
  const int W = qMax(1, width());
  const int H = qMax(1, height());
  const double w = qBound(0.02, xf.w * xf.scale, 2.0);
  const double h = qBound(0.02, xf.h * xf.scale, 2.0);
  return QRect(int(xf.x * W), int(xf.y * H), int(w * W), int(h * H));
}

QImage SequenceCompositor::layerImage(const vs::ResolvedLayer &layer,
                                      const QVector<TimelineClip> &clips) {
  double sourceIn = 0;
  double duration = 1;
  QString path = layer.path;
  for (const TimelineClip &c : clips) {
    if (c.id != layer.clipId)
      continue;
    sourceIn = c.sourceIn;
    duration = c.duration;
    path = c.path.isEmpty() ? c.masterPath : c.path;
    break;
  }
  if (!m_slot)
    return {};
  QImage img = m_slot->frame(path, sourceIn, duration, layer.sourceTime);
  if (img.isNull())
    return {};
  for (const ClipFilter &f : layer.filters) {
    if (!f.enabled)
      continue;
    if (f.id == QLatin1String("bw")) {
      QImage g = img.convertToFormat(QImage::Format_Grayscale8);
      img = g.convertToFormat(QImage::Format_ARGB32);
    } else if (f.id == QLatin1String("blur")) {
      const int r = qMax(1, int(f.amount * 8.0 + 0.5));
      const QSize small(qMax(1, img.width() / (r + 1)), qMax(1, img.height() / (r + 1)));
      img = img.scaled(small, Qt::IgnoreAspectRatio, Qt::SmoothTransformation)
                .scaled(img.size(), Qt::IgnoreAspectRatio, Qt::SmoothTransformation);
    }
  }
  return img;
}

void SequenceCompositor::paintEvent(QPaintEvent *event) {
  Q_UNUSED(event);
  if (!m_on)
    return;
  QPainter p(this);
  p.setRenderHint(QPainter::SmoothPixmapTransform, true);
  const QRect r = rect();
  if (m_bg.type == QLatin1String("gradient")) {
    const double rad = qDegreesToRadians(m_bg.angle);
    const QPointF c = r.center();
    const double len = qMax(r.width(), r.height());
    const QPointF a = c - QPointF(qCos(rad), qSin(rad)) * len * 0.5;
    const QPointF b = c + QPointF(qCos(rad), qSin(rad)) * len * 0.5;
    QLinearGradient g(a, b);
    g.setColorAt(0.0, QColor(m_bg.color));
    g.setColorAt(1.0, QColor(m_bg.color2));
    p.fillRect(r, g);
  } else if (m_bg.type == QLatin1String("image") && !m_bgImage.isNull()) {
    p.fillRect(r, QColor(m_bg.color));
    QSize target = m_bgImage.size();
    target.scale(r.size(), m_bg.fit == QLatin1String("contain") ? Qt::KeepAspectRatio
                                                                : Qt::KeepAspectRatioByExpanding);
    const QRect dest(QPoint((r.width() - target.width()) / 2, (r.height() - target.height()) / 2),
                     target);
    p.drawPixmap(dest, m_bgImage);
  } else {
    p.fillRect(r, QColor(m_bg.color.isEmpty() ? vs::theme::previewVoid() : QColor(m_bg.color)));
  }

  auto drawLayer = [&](const vs::ResolvedLayer &layer, const QImage &img) {
    if (img.isNull())
      return;
    p.save();
    p.setOpacity(qBound(0.0, layer.opacity, 1.0));
    const QRect dest = layerRect(layer.transform);
    if (qAbs(layer.transform.rotation) > 0.5) {
      p.translate(dest.center());
      p.rotate(layer.transform.rotation);
      p.translate(-dest.center());
    }
    p.drawImage(dest, img);
    p.restore();
  };

  if (m_frame.video.size() >= 2 && !m_frame.transitionId.isEmpty()) {
    QImage a = layerImage(m_frame.video[0], m_clips);
    QImage b = layerImage(m_frame.video[1], m_clips);
    if (!a.isNull() && a.size() != r.size())
      a = a.scaled(r.size(), Qt::KeepAspectRatioByExpanding, Qt::SmoothTransformation);
    if (!b.isNull() && b.size() != r.size())
      b = b.scaled(r.size(), Qt::KeepAspectRatioByExpanding, Qt::SmoothTransformation);
    const QImage blended = vs::blendTransition(a, b, m_frame.transitionId, m_frame.transitionMix);
    p.drawImage(r, blended);
    for (int i = 2; i < m_frame.video.size(); ++i)
      drawLayer(m_frame.video[i], layerImage(m_frame.video[i], m_clips));
  } else {
    for (const vs::ResolvedLayer &layer : m_frame.video)
      drawLayer(layer, layerImage(layer, m_clips));
  }

  // Text and stickers stay on CanvasOverlay (handles + hit-test).
}
