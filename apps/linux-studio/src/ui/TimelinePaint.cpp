#include "ui/TimelineWidget.h"
#include "ui/EffectCatalog.h"
#include "ui/FormatTime.h"
#include "ui/KeyframeMath.h"
#include "ui/TimelineDrop.h"
#include "ui/TimelineMath.h"
#include "ui/TimelineMediaCache.h"
#include "ui/TimelineMediaKeys.h"
#include "ui/Theme.h"
#include "ui/IconHelper.h"

#include <QDateTime>
#include <QElapsedTimer>
#include <QLinearGradient>
#include <QPainter>
#include <QPainterPath>
#include <QPixmap>
#include <QPolygon>
#include <QScrollBar>
#include <QStyleOption>
#include <QtMath>

static QColor clipColor(const QString &type) {
  if (type != QLatin1String("video"))
    return vs::theme::audioSoft();
  return vs::theme::videoClip();
}

static QColor clipBorder(const QString &type) {
  if (type != QLatin1String("video"))
    return vs::theme::audio();
  return vs::theme::videoClipBorder();
}

static QPixmap firstValidTile(const QVector<QPixmap> &tiles) {
  for (const QPixmap &px : tiles) {
    if (!px.isNull())
      return px;
  }
  return {};
}

/// Draw tiles at native aspect (no stretch). `repeatFirst` tesela tiles[0] en cada hueco.
static bool paintFilmstripTiles(QPainter &p, const QVector<QPixmap> &tiles, int tileLeft,
                                int tileRight, int clipX, int clipY, int clipW, int clipH,
                                bool repeatFirst, int visRight) {
  const QPixmap sample = firstValidTile(tiles);
  if (sample.isNull())
    return false;
  const int destH = qMax(1, clipH - 2);
  const int tileW = vs::timeline::filmstripDestWidth(sample.width(), sample.height(), destH);
  const int spanW = qMax(1, tileRight - tileLeft);
  const int nSlots = vs::timeline::filmstripSlotCount(spanW, tileW);
  const int unique = tiles.size();
  const int xInner0 = clipX + 1;
  const int xInner1 = clipX + clipW - 1;
  const int yTop = clipY + 1;
  if (xInner1 <= xInner0)
    return false;
  const int drawRight = qMin(xInner1, visRight);
  const int firstSlot = qBound(0, (xInner0 - tileLeft) / tileW, nSlots - 1);
  const int lastSlot = qBound(firstSlot, (drawRight - 1 - tileLeft) / tileW, nSlots - 1);
  p.save();
  p.setClipRect(QRect(xInner0, yTop, xInner1 - xInner0, destH), Qt::IntersectClip);
  bool drew = false;
  for (int slot = firstSlot; slot <= lastSlot; ++slot) {
    const int idx = vs::timeline::filmstripTileIndex(slot, nSlots, unique, repeatFirst);
    QPixmap px;
    if (idx >= 0 && idx < tiles.size() && !tiles[idx].isNull())
      px = tiles[idx];
    else
      px = sample;
    if (px.isNull())
      continue;
    const int tx = tileLeft + slot * tileW;
    p.drawPixmap(QRect(tx, yTop, tileW, destH), px);
    drew = true;
  }
  p.restore();
  if (!drew)
    return false;
  p.setPen(QPen(vs::theme::videoClipBorder(), 1));
  for (int seam = qMax(1, firstSlot); seam <= lastSlot; ++seam) {
    const int seamX = tileLeft + seam * tileW;
    if (seamX > clipX && seamX < clipX + clipW)
      p.drawLine(seamX, yTop, seamX, clipY + clipH - 20);
  }
  return true;
}

void TimelineWidget::paintEvent(QPaintEvent *) {
  QElapsedTimer paintTimer;
  paintTimer.start();

  updateScrollRange();
  QPainter p(this);
  p.fillRect(rect(), vs::theme::panel());

  const int trackH = vs::theme::trackRowH;
  const int header = vs::theme::rulerH;
  const int tracks = qMax(1, m_tracks.size());
  const int labelW = vs::theme::trackLabelW;
  const int scrollH = m_hScroll ? m_hScroll->sizeHint().height() : 0;
  const int vBarW = vBarWidth();
  const int laneBottom = addButtonsY();
  const int laneH = qMax(0, laneBottom - header);

  int phantomRow = -1;
  if (m_dropPlanActive && m_dropPlan.kind == vs::DropKind::NewTrack) {
    phantomRow = vs::insertedTrackRow(trackRefs(), {m_dropPlan.trackId, m_ghostType, false});
  }
  auto laneY = [&](int row) {
    int y = trackLaneY(row);
    if (phantomRow >= 0 && row >= phantomRow)
      y += trackH;
    return y;
  };

  p.fillRect(0, 0, labelW, height(), vs::theme::panelElevated());
  p.setPen(vs::theme::border());
  p.drawLine(labelW, 0, labelW, height());

  p.setPen(vs::theme::muted());
  p.drawText(QRect(8, 0, labelW - 8, header), Qt::AlignVCenter | Qt::AlignLeft,
             QStringLiteral("Tiempo"));

  QFont mono = font();
  mono.setFamily(QStringLiteral("JetBrains Mono"));
  mono.setPixelSize(11);
  p.setFont(mono);
  const double span = spanSeconds();
  const int spanX = timeToX(span);
  const int minLabelPx = 48;
  const int tickStep = qMax(1, int(std::ceil(minLabelPx / qMax(1.0, m_pps))));
  for (int x = labelW; x < width() && x <= spanX; x += int(qMax(1.0, m_pps))) {
    const double t = xToTime(x);
    if (t > span + 0.001)
      break;
    p.setPen(vs::theme::rulerTick());
    p.drawLine(x, 0, x, header);
    if (int(t + 0.001) % tickStep == 0)
      p.drawText(x + 2, 14, vs::formatTime(t));
  }

  p.save();
  p.setClipRect(0, header, qMax(0, width() - vBarW), laneH);
  for (int tr = 0; tr < tracks; ++tr) {
    const int y = laneY(tr);
    if (y + trackH < header || y >= laneBottom)
      continue;
    const bool muted = m_tracks[tr].muted;
    const bool locked = m_tracks[tr].locked;
    QColor rowBg = vs::theme::trackBg();
    if (muted)
      rowBg = rowBg.darker(125);
    p.fillRect(labelW, y, qMax(0, qMin(width(), spanX) - labelW), trackH - 2, rowBg);
    p.setPen(vs::theme::border());
    p.drawLine(labelW, y + trackH - 2, qMin(width(), spanX), y + trackH - 2);
    QFont lf = font();
    lf.setPixelSize(11);
    p.setFont(lf);
    p.setPen(muted ? vs::theme::disabledText() : vs::theme::muted());
    p.drawText(QRect(8, y, muteBtnRect(tr).x() - 10, trackH), Qt::AlignVCenter | Qt::AlignLeft,
               trackHeaderLabel(m_tracks, tr));
    const QRect muteR = muteBtnRect(tr).translated(0, laneY(tr) - trackLaneY(tr));
    const QRect lockR = lockBtnRect(tr).translated(0, laneY(tr) - trackLaneY(tr));
    const QPixmap mutePm = IconHelper::tintedPixmap(
        muted ? QStringLiteral(":/icons/volume-x.svg") : QStringLiteral(":/icons/volume-2.svg"),
        muted ? vs::theme::accent() : vs::theme::muted(), vs::theme::trackHeaderBtn);
    const QPixmap lockPm = IconHelper::tintedPixmap(
        QStringLiteral(":/icons/lock.svg"), locked ? vs::theme::accent() : vs::theme::muted(),
        vs::theme::trackHeaderBtn);
    p.drawPixmap(muteR, mutePm);
    p.drawPixmap(lockR, lockPm);
  }
  if (phantomRow >= 0) {
    const int y = trackLaneY(phantomRow);
    QColor rowBg = vs::theme::trackBg();
    rowBg.setAlpha(180);
    p.fillRect(labelW, y, qMax(0, qMin(width(), spanX) - labelW), trackH - 2, rowBg);
    p.setPen(QPen(vs::theme::accent(), 1, Qt::DashLine));
    p.drawLine(labelW, y + trackH - 2, qMin(width(), spanX), y + trackH - 2);
    p.setPen(vs::theme::accent());
    QFont lf = font();
    lf.setPixelSize(11);
    p.setFont(lf);
    p.drawText(QRect(8, y, labelW - 16, trackH), Qt::AlignVCenter | Qt::AlignLeft,
               QStringLiteral("→ nueva"));
  }
  p.restore();

  if (spanX < width() - vBarW) {
    p.fillRect(qMax(labelW, spanX), 0, width() - vBarW - qMax(labelW, spanX), height() - scrollH,
               vs::theme::background());
    p.setPen(vs::theme::border());
    p.drawLine(spanX, 0, spanX, height() - scrollH);
  }

  auto paintAdd = [&](const QRect &r, const QString &label, bool enabled) {
    p.setBrush(vs::theme::panelElevated());
    p.setPen(vs::theme::border());
    p.drawRoundedRect(r, 4, 4);
    p.setPen(enabled ? vs::theme::muted() : vs::theme::disabledText());
    QFont f = font();
    f.setPixelSize(10);
    p.setFont(f);
    p.drawText(r, Qt::AlignCenter, label);
  };
  paintAdd(addVideoTrackRect(), QStringLiteral("+V"),
           trackCountOfType(QStringLiteral("video")) < kMaxTracksPerType);
  paintAdd(addAudioTrackRect(), QStringLiteral("+A"),
           trackCountOfType(QStringLiteral("audio")) < kMaxTracksPerType);
  p.setBrush(Qt::NoBrush);

  if (m_clips.isEmpty()) {
    p.setPen(vs::theme::muted());
    const int hintW = qMax(80, qMin(width() - vBarW, spanX) - labelW - 32);
    p.drawText(QRect(labelW + 16, header, hintW, height() - header - scrollH - 8),
               Qt::AlignCenter | Qt::TextWordWrap, m_emptyHint);
  } else {
    // Empty spans on the timeline are not marked (no hatch).
  }

  if (hasWorkArea()) {
    const int x0 = qMax(labelW, timeToX(m_workA));
    const int x1 = timeToX(m_workB);
    const int overlayH = height() - scrollH;
    QColor fill = vs::theme::accent();
    fill.setAlpha(18);
    p.fillRect(x0, 0, qMax(0, x1 - x0), overlayH, fill);
    p.setPen(QPen(vs::theme::accent(), 1, Qt::DashLine));
    p.drawLine(x0, 0, x0, overlayH);
    p.drawLine(x1, 0, x1, overlayH);
  }

  p.setClipRect(labelW, header, qMax(0, width() - labelW - vBarW), laneH);
  for (const TimelineClip &c : m_clips) {
    const int row = trackRow(c.track);
    if (row < 0)
      continue;
    const int clipLeft = timeToX(c.start);
    const int clipRight = timeToX(c.start + c.duration);
    const int x = qMax(labelW, clipLeft);
    const int w = qMax(4, clipRight - x);
    if (clipRight < labelW || x > width() - vBarW)
      continue;
    const int y = laneY(row) + vs::theme::clipPadTop;
    if (y + vs::theme::clipBodyH < header || y >= laneBottom)
      continue;
    const int h = vs::theme::clipBodyH;
    const bool selected = isClipSelected(c.id);
    const QString ty = trackType(c.track);
    const QString decodePath = clipDecodePath(c);
    const QString wavePath = clipWaveformPath(c);
    const vs::timeline::PreviewWindow win = vs::timeline::clipPreviewWindow(
        c.start, c.duration, c.sourceIn, c.speed, xToTime(labelW), xToTime(width() - vBarW));
    // Paint is RAM-only: scheduleVisibleMedia enqueues filmstrip/waveform work.
    p.fillRect(x, y, w, h, clipColor(ty));
    if (m_dropPlanActive && !m_ghostFromLibrary && c.id == m_dragId) {
      QColor dim = vs::theme::panel();
      dim.setAlpha(120);
      p.fillRect(x, y, w, h, dim);
    }
    const int x0 = qMax(clipLeft, labelW);
    const int x1 = qMin(clipRight, width() - vBarW);
    if (ty != QLatin1String("video") && x1 - x0 > 8) {
      QVector<qint8> pk;
      WaveformStatus waveSt = WaveformStatus::Missing;
      bool windowed = false;
      if (vs::timeline::previewWindowValid(win)) {
        pk = m_media->waveformPeaks(wavePath, win.sourceIn, win.duration);
        waveSt = m_media->waveformStatus(wavePath, win.sourceIn, win.duration);
        windowed = pk.size() >= 4;
      }
      if (!windowed) {
        pk = m_media->waveformPeaks(wavePath);
        waveSt = m_media->waveformStatus(wavePath);
      }
      if (waveSt == WaveformStatus::Ready && pk.size() >= 4) {
        const int pairs = pk.size() / 2;
        const int mid = y + h / 2;
        const int amp = qMax(2, h / 2 - 4);
        const double waveT0 =
            windowed ? vs::timelineFromSource(c.start, c.sourceIn, win.sourceIn, c.speed) : c.start;
        const double waveT1 =
            windowed
                ? vs::timelineFromSource(c.start, c.sourceIn, win.sourceIn + win.duration, c.speed)
                : (c.start + c.duration);
        const int waveLeft = timeToX(waveT0);
        const int waveRight = timeToX(waveT1);
        const int clipW = qMax(1, waveRight - waveLeft);
        const double mediaDur = c.mediaDuration > 0.05 ? c.mediaDuration : c.duration;
        const int i0 = qBound(0, int(c.sourceIn / mediaDur * pairs), pairs - 1);
        const int i1 = qBound(i0 + 1, int((c.sourceIn + c.duration) / mediaDur * pairs), pairs - 1);
        const QVector<vs::timeline::WaveEnvelopePoint> env = vs::timeline::waveEnvelope(
            pk, x0 + 1, x1 - 1, waveLeft, clipW, mid, amp, windowed, i0, i1);
        if (env.size() >= 4) {
          QPainterPath wave;
          wave.moveTo(env.constFirst().x, env.constFirst().y);
          for (int i = 1; i < env.size(); ++i)
            wave.lineTo(env.at(i).x, env.at(i).y);
          wave.closeSubpath();
          QColor fill = vs::theme::audio();
          fill.setAlpha(210);
          p.setBrush(fill);
          p.setPen(Qt::NoPen);
          p.drawPath(wave);
          p.setBrush(Qt::NoBrush);
        }
      } else if (waveSt == WaveformStatus::Failed) {
        QFont wf = font();
        wf.setPixelSize(10);
        p.setFont(wf);
        p.setPen(vs::theme::muted());
        p.drawText(QRect(x0 + 8, y, qMax(0, x1 - x0 - 16), h - 19),
                   Qt::AlignVCenter | Qt::AlignLeft, QStringLiteral("Sin audio"));
      }
    }
    if (ty == QLatin1String("video") && w > 24) {
      QVector<QPixmap> tiles;
      int tileLeft = clipLeft;
      int tileRight = clipRight;
      if (vs::timeline::previewWindowValid(win)) {
        tiles = m_media->filmstrip(decodePath, win.sourceIn, win.duration);
        tileLeft = timeToX(vs::timelineFromSource(c.start, c.sourceIn, win.sourceIn, c.speed));
        tileRight = timeToX(
            vs::timelineFromSource(c.start, c.sourceIn, win.sourceIn + win.duration, c.speed));
      }
      if (tiles.isEmpty())
        tiles = m_media->filmstrip(decodePath, c.sourceIn, c.duration);
      bool drewTile = paintFilmstripTiles(p, tiles, tileLeft, tileRight, x, y, w, h,
                                          m_filmstripRepeat, width());
      if (!drewTile) {
        QPixmap thumb = m_thumbs.value(decodePath);
        if (thumb.isNull())
          thumb = m_thumbs.value(c.path);
        if (thumb.isNull() && !c.masterPath.isEmpty())
          thumb = m_thumbs.value(c.masterPath);
        if (!thumb.isNull())
          paintFilmstripTiles(p, {thumb}, clipLeft, clipRight, x, y, w, h, true, width());
      }
    }
    // paintAdd / A/V badge leave a fill brush; without NoBrush this covers filmstrip+wave.
    p.setBrush(Qt::NoBrush);
    p.setPen(QPen(selected ? vs::theme::foreground() : clipBorder(ty), selected ? 2 : 1));
    p.drawRoundedRect(x, y, w, h, 4, 4);
    if (selected || m_hoverId == c.id) {
      p.fillRect(x, y, vs::theme::trimHandlePx, h, vs::theme::foreground());
      p.fillRect(x + w - vs::theme::trimHandlePx, y, vs::theme::trimHandlePx, h,
                 vs::theme::foreground());
    }
    if (!c.linkedId.isEmpty()) {
      const QRect badge(x + 4, y + 3, 26, 13);
      p.setBrush(vs::theme::accent());
      p.setPen(Qt::NoPen);
      p.drawRoundedRect(badge, 3, 3);
      QFont bf = font();
      bf.setPixelSize(9);
      bf.setBold(true);
      p.setFont(bf);
      p.setPen(vs::theme::foreground());
      p.drawText(badge, Qt::AlignCenter, QStringLiteral("A/V"));
      p.setBrush(Qt::NoBrush);
    }
    // Outgoing transition (export xfade): CapCut-like cue on right edge.
    const QString tid = vs::outgoingTransitionId(c);
    const QString transTag = vs::transitionBadge(tid);
    if (!transTag.isEmpty() && ty == QLatin1String("video") && w >= 36) {
      const double dur = vs::outgoingTransitionDuration(c);
      const int tw = qBound(12, int(dur * m_pps), w / 2);
      QLinearGradient wedge(x + w - tw, y, x + w, y);
      QColor fade = vs::theme::accent();
      fade.setAlpha(0);
      QColor solid = vs::theme::accent();
      solid.setAlpha(170);
      wedge.setColorAt(0.0, fade);
      wedge.setColorAt(1.0, solid);
      p.fillRect(x + w - tw, y, tw, h, wedge);
      const QRect tBadge(x + w - 22, y + 3, 18, 13);
      p.setBrush(vs::theme::accent());
      p.setPen(Qt::NoPen);
      p.drawRoundedRect(tBadge, 3, 3);
      QFont tf = font();
      tf.setPixelSize(9);
      tf.setBold(true);
      p.setFont(tf);
      p.setPen(vs::theme::foreground());
      p.drawText(tBadge, Qt::AlignCenter, transTag);
    }
    if (selected && !c.keyframes.isEmpty() && w >= 48) {
      const int ky = y + h - 6;
      p.setBrush(vs::theme::accent());
      p.setPen(Qt::NoPen);
      for (const KeyframeTrack &tr : c.keyframes) {
        for (const Keyframe &k : tr.keys) {
          const int kx = timeToX(c.start + k.t);
          if (kx < x || kx > x + w)
            continue;
          QPolygon dia;
          dia << QPoint(kx, ky - 4) << QPoint(kx + 4, ky) << QPoint(kx, ky + 4)
              << QPoint(kx - 4, ky);
          p.drawPolygon(dia);
        }
      }
    }
    const QRect labelRect(x + 1, y + h - 19, qMax(0, w - 2), 18);
    p.fillRect(labelRect, vs::theme::scrim());
    p.setPen(vs::theme::foreground());
    p.drawText(labelRect.adjusted(7, 0, -7, 0), Qt::AlignVCenter | Qt::AlignLeft,
               p.fontMetrics().elidedText(c.label, Qt::ElideRight, w - 16));
  }

  if (m_dropPlanActive) {
    const double dur = qMax(0.25, m_dropPreviewDuration);
    const int x = qMax(labelW, timeToX(m_dropPlan.start));
    const int xEnd = timeToX(m_dropPlan.start + dur);
    const int w = qMax(28, xEnd - x);
    int y = 0;
    if (m_dropPlan.kind == vs::DropKind::NewTrack && phantomRow >= 0)
      y = trackLaneY(phantomRow) + vs::theme::clipPadTop;
    else {
      const int row = trackRow(m_dropPlan.trackId);
      y = (row >= 0 ? laneY(row) : laneY(0)) + vs::theme::clipPadTop;
    }
    const int h = vs::theme::clipBodyH;
    QColor fill = clipColor(m_ghostType);
    fill.setAlpha(90);
    QColor pen = vs::theme::accent();
    if (m_dropPlan.kind == vs::DropKind::Blocked)
      pen = vs::theme::danger();
    else if (m_dropPlan.kind == vs::DropKind::Magnet)
      pen = vs::theme::muted();
    else if (m_dropPlan.kind == vs::DropKind::NewTrack)
      pen = vs::theme::audio();
    p.setBrush(fill);
    p.setPen(QPen(pen, 2, Qt::DashLine));
    p.drawRoundedRect(x, y, w, h, 4, 4);
    const QString label = vs::dropPlanLabel(m_dropPlan.kind, m_ghostFromLibrary);
    if (!label.isEmpty()) {
      p.setPen(vs::theme::foreground());
      p.drawText(QRect(x + 8, y, w - 16, h), Qt::AlignVCenter | Qt::AlignLeft, label);
    }
  }
  if (m_titleDropHover) {
    p.setPen(vs::theme::foreground());
    p.drawText(QRect(labelW + 16, header + 8, qMax(80, width() - labelW - 32), 24),
               Qt::AlignLeft | Qt::AlignVCenter, QStringLiteral("Soltar título"));
  }
  p.setClipping(false);

  for (const TimelineMarker &m : m_markers) {
    const int x = timeToX(m.time);
    if (x < labelW || x > width() - vBarW)
      continue;
    p.setPen(QPen(vs::theme::marker(), 1));
    p.drawLine(x, header, x, height() - scrollH);
    QPolygon flag;
    flag << QPoint(x, 2) << QPoint(x + 9, 8) << QPoint(x, 14);
    p.setBrush(vs::theme::marker());
    p.setPen(Qt::NoPen);
    p.drawPolygon(flag);
    p.setPen(vs::theme::background());
    QFont mf = font();
    mf.setPixelSize(9);
    p.setFont(mf);
    p.drawText(QRect(x + 10, 1, 48, header - 2), Qt::AlignVCenter | Qt::AlignLeft,
               p.fontMetrics().elidedText(m.label, Qt::ElideRight, 46));
  }

  if (m_snapGuide >= 0) {
    const int gx = timeToX(m_snapGuide);
    p.setPen(QPen(vs::theme::accent(), 1, Qt::DashLine));
    p.drawLine(gx, 0, gx, height());
  }

  const int px = timeToX(m_playhead);
  p.setPen(QPen(vs::theme::accent(), 2));
  p.drawLine(px, 0, px, height() - scrollH);
  const int d = 6;
  QPolygon diamond;
  diamond << QPoint(px, header - d) << QPoint(px + d, header) << QPoint(px, header + d)
          << QPoint(px - d, header);
  p.setBrush(vs::theme::accent());
  p.drawPolygon(diamond);

  const qint64 paintMs = paintTimer.elapsed();
  if (paintMs > 16) {
    static qint64 s_lastWarnMs = 0;
    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    if (now - s_lastWarnMs > 2000) {
      s_lastWarnMs = now;
      qWarning("TimelineWidget::paintEvent took %lld ms (SLA ≤16 ms)",
               static_cast<long long>(paintMs));
    }
  }
}
