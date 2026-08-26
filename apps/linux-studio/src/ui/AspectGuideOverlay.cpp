#include "ui/AspectGuideOverlay.h"
#include "ui/AspectRatio.h"
#include "ui/Theme.h"

#include <QPainter>
#include <QPaintEvent>

AspectGuideOverlay::AspectGuideOverlay(QWidget *parent) : QWidget(parent) {
  setAttribute(Qt::WA_TransparentForMouseEvents, true);
  setMinimumSize(160, 90);
}

void AspectGuideOverlay::setAspect(const QString &aspect) {
  if (m_aspect == aspect)
    return;
  m_aspect = aspect.isEmpty() ? QStringLiteral("16:9") : aspect;
  update();
}

void AspectGuideOverlay::paintEvent(QPaintEvent *) {
  const QRect frame = vs::aspect::frameRect(size(), m_aspect);
  if (frame.width() < 8 || frame.height() < 8)
    return;

  QPainter p(this);
  p.setRenderHint(QPainter::Antialiasing);

  const QColor shade = vs::theme::scrimStrong();
  p.fillRect(0, 0, width(), frame.top(), shade);
  p.fillRect(0, frame.bottom() + 1, width(), height() - frame.bottom() - 1, shade);
  p.fillRect(0, frame.top(), frame.left(), frame.height(), shade);
  p.fillRect(frame.right() + 1, frame.top(), width() - frame.right() - 1, frame.height(), shade);

  QPen borderPen(vs::theme::accent(), 2);
  p.setPen(borderPen);
  p.setBrush(Qt::NoBrush);
  p.drawRect(frame.adjusted(1, 1, -1, -1));

  const int bracket = qMin(28, qMin(frame.width(), frame.height()) / 4);
  QPen bracketPen(vs::theme::foreground(), 2);
  p.setPen(bracketPen);
  auto drawCorner = [&](int x, int y, int dx, int dy) {
    p.drawLine(x, y, x + dx * bracket, y);
    p.drawLine(x, y, x, y + dy * bracket);
  };
  drawCorner(frame.left(), frame.top(), 1, 1);
  drawCorner(frame.right(), frame.top(), -1, 1);
  drawCorner(frame.left(), frame.bottom(), 1, -1);
  drawCorner(frame.right(), frame.bottom(), -1, -1);

  const QColor thirdColor = QColor(vs::theme::foreground().red(), vs::theme::foreground().green(),
                                   vs::theme::foreground().blue(), 55);
  QPen thirdPen(thirdColor, 1, Qt::DashLine);
  p.setPen(thirdPen);
  for (int i = 1; i <= 2; ++i) {
    const int x = frame.left() + frame.width() * i / 3;
    const int y = frame.top() + frame.height() * i / 3;
    p.drawLine(x, frame.top(), x, frame.bottom());
    p.drawLine(frame.left(), y, frame.right(), y);
  }

  const QString text = vs::aspect::menuLabel(m_aspect);
  QFont f = p.font();
  f.setPixelSize(11);
  f.setBold(true);
  p.setFont(f);
  const QFontMetrics fm(f);
  const int padH = 8;
  const int padV = 4;
  const int tw = fm.horizontalAdvance(text) + padH * 2;
  const int th = fm.height() + padV;
  const QRect badge(frame.left() + 10, frame.top() + 10, tw, th);
  p.setPen(Qt::NoPen);
  p.setBrush(vs::theme::accentSoft());
  p.drawRoundedRect(badge, 4, 4);
  p.setPen(vs::theme::foreground());
  p.drawText(badge, Qt::AlignCenter, text);
}
