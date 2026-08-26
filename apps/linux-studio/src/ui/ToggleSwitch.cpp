#include "ui/ToggleSwitch.h"
#include "ui/Theme.h"

#include <QPainter>
#include <QPaintEvent>
#include <QtMath>

namespace {
constexpr int kTrackW = 42;
constexpr int kTrackH = 24;
constexpr int kThumb = 18;
constexpr int kPad = 3;
/// Margen reservado alrededor del carril para que el anillo de foco no lo tape.
constexpr int kFocusPad = 2;
} // namespace

ToggleSwitch::ToggleSwitch(QWidget *parent) : QAbstractButton(parent) {
  setCheckable(true);
  setCursor(Qt::PointingHandCursor);
  setFocusPolicy(Qt::TabFocus);
  setAttribute(Qt::WA_Hover);
  setSizePolicy(QSizePolicy::Fixed, QSizePolicy::Fixed);
  connect(this, &QAbstractButton::toggled, this, qOverload<>(&QWidget::update));
}

QSize ToggleSwitch::sizeHint() const {
  return QSize(kTrackW + 2 * kFocusPad, kTrackH + 2 * kFocusPad);
}

QSize ToggleSwitch::minimumSizeHint() const { return sizeHint(); }

void ToggleSwitch::paintEvent(QPaintEvent *event) {
  Q_UNUSED(event);
  QPainter p(this);
  p.setRenderHint(QPainter::Antialiasing, true);

  const QRectF track(kFocusPad + 0.5, kFocusPad + 0.5, kTrackW - 1.0, kTrackH - 1.0);
  const qreal radius = track.height() / 2.0;

  QColor trackFill = isChecked() ? vs::theme::accent() : vs::theme::toggleTrackOff();
  QColor trackBorder = isChecked() ? vs::theme::accent() : vs::theme::border();
  if (!isEnabled()) {
    trackFill = vs::theme::disabledBg();
    trackBorder = vs::theme::border();
  } else if (m_hover && isChecked()) {
    trackFill = vs::theme::accentHover();
    trackBorder = vs::theme::accentHover();
  }

  p.setPen(QPen(trackBorder, 1.0));
  p.setBrush(trackFill);
  p.drawRoundedRect(track, radius, radius);

  const qreal thumbY = kFocusPad + (kTrackH - kThumb) / 2.0;
  const qreal thumbX = kFocusPad + (isChecked() ? (kTrackW - kPad - kThumb) : kPad);
  const QRectF thumb(thumbX, thumbY, kThumb, kThumb);

  QColor knob = isEnabled() ? vs::theme::foreground() : vs::theme::disabledText();
  p.setPen(Qt::NoPen);
  p.setBrush(knob);
  p.drawEllipse(thumb);

  if (hasFocus()) {
    const QRectF ring = QRectF(rect()).adjusted(1.0, 1.0, -1.0, -1.0);
    p.setBrush(Qt::NoBrush);
    p.setPen(QPen(vs::theme::accent(), 2));
    p.drawRoundedRect(ring, ring.height() / 2.0, ring.height() / 2.0);
  }
}

void ToggleSwitch::enterEvent(QEnterEvent *event) {
  QAbstractButton::enterEvent(event);
  m_hover = true;
  update();
}

void ToggleSwitch::leaveEvent(QEvent *event) {
  QAbstractButton::leaveEvent(event);
  m_hover = false;
  update();
}
