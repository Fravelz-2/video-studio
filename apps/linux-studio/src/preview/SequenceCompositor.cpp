#include "preview/SequenceCompositor.h"
#include "preview/DecoderSlot.h"
#include "ui/SequenceLayerFx.h"
#include "ui/Theme.h"
#include "ui/TransitionBlend.h"

#include <QColor>
#include <QLinearGradient>
#include <QPainter>
#include <QPaintEvent>
#include <QtMath>

SequenceCompositor::SequenceCompositor(QWidget *parent) : QWidget(parent) {
  setAttribute(Qt::WA_TransparentForMouseEvents, true);
  setAttribute(Qt::WA_TranslucentBackground, true);
  setAutoFillBackground(false);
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

void SequenceCompositor::setLiveBaseFromPlayer(bool on) {
  if (m_liveBase == on)
    return;
  m_liveBase = on;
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

void SequenceCompositor::setLook(const ProjectLook &look) {
  m_look = look;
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
  ClipMask mask;
  for (const TimelineClip &c : clips) {
    if (c.id != layer.clipId)
      continue;
    sourceIn = c.sourceIn;
    duration = c.duration;
    path = c.path.isEmpty() ? c.masterPath : c.path;
    mask = c.mask;
    break;
  }
  if (!m_slot)
    return {};
  QImage img = m_slot->frame(path, sourceIn, duration, layer.sourceTime);
  if (img.isNull())
    return {};
  return vs::applySequenceLayerFx(img, m_look, layer.filters, mask);
}

void SequenceCompositor::paintEvent(QPaintEvent *event) {
  Q_UNUSED(event);
  if (!m_on)
    return;
  QPainter p(this);
  p.setRenderHint(QPainter::SmoothPixmapTransform, true);
  const QRect r = rect();
  const bool live = m_liveBase && vs::sequenceLiveBaseFromPlayer(m_frame);
  if (!live) {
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
    if (!a.isNull() && !b.isNull() && a.size() != b.size())
      b = b.scaled(a.size(), Qt::IgnoreAspectRatio, Qt::SmoothTransformation);
    const QImage blended = vs::blendTransition(a, b, m_frame.transitionId, m_frame.transitionMix);
    p.drawImage(r, blended);
    for (int i = 2; i < m_frame.video.size(); ++i)
      drawLayer(m_frame.video[i], layerImage(m_frame.video[i], m_clips));
  } else {
    const int start = vs::compositorPaintStartIndex(live, m_frame);
    for (int i = start; i < m_frame.video.size(); ++i)
      drawLayer(m_frame.video[i], layerImage(m_frame.video[i], m_clips));
  }

  // Text, stickers and clip-transform handles stay on CanvasOverlay.
}
