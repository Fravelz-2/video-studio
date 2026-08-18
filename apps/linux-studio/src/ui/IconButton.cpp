#include "ui/IconButton.h"
#include "ui/IconHelper.h"
#include "ui/Theme.h"

#include <QPainter>
#include <QPaintEvent>
#include <QPen>
#include <QStyleOptionToolButton>

IconButton::IconButton(const QString &iconResource, QWidget *parent)
    : QToolButton(parent), m_iconResource(iconResource) {
  setAutoRaise(true);
  setFocusPolicy(Qt::StrongFocus);
  setCursor(Qt::PointingHandCursor);
  refreshIcon();
}

void IconButton::setIconResource(const QString &resource) {
  m_iconResource = resource;
  refreshIcon();
}

void IconButton::setVariant(Variant v) {
  m_variant = v;
  refreshIcon();
}

void IconButton::setCircular(bool on) {
  m_circular = on;
  update();
}

void IconButton::refreshIcon() {
  QColor c = vs::theme::foreground();
  if (m_variant == Accent)
    c = Qt::white;
  else if (m_variant == Muted)
    c = vs::theme::muted();
  const int sz = m_circular ? 18 : 20;
  setIcon(IconHelper::tinted(m_iconResource, c, sz));
}

void IconButton::paintEvent(QPaintEvent *) {
  QStyleOptionToolButton opt;
  initStyleOption(&opt);
  QPainter p(this);
  if (m_circular && m_variant == Accent) {
    p.setRenderHint(QPainter::Antialiasing);
    p.setPen(Qt::NoPen);
    p.setBrush(isDown() ? vs::theme::accentHover() : vs::theme::accent());
    p.drawEllipse(rect().adjusted(2, 2, -2, -2));
  } else if (underMouse() && !m_circular) {
    p.fillRect(rect(), vs::theme::panelElevated());
  }
  if (isChecked() || property("active").toBool()) {
    p.fillRect(rect(), vs::theme::accentSoft());
  }
  const QIcon ic = icon();
  if (!ic.isNull()) {
    const int sz = m_circular ? 18 : 20;
    const QRect r((width() - sz) / 2, (height() - sz) / 2, sz, sz);
    ic.paint(&p, r);
  }
  if (hasFocus()) {
    p.setRenderHint(QPainter::Antialiasing);
    p.setBrush(Qt::NoBrush);
    p.setPen(QPen(vs::theme::accent(), 2));
    if (m_circular)
      p.drawEllipse(rect().adjusted(2, 2, -2, -2));
    else
      p.drawRoundedRect(rect().adjusted(1, 1, -1, -1), 4, 4);
  }
}
