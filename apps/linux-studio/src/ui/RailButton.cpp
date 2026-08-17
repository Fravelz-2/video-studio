#include "ui/RailButton.h"
#include "ui/IconHelper.h"
#include "ui/Theme.h"

#include <QEnterEvent>
#include <QSizePolicy>
#include <QStyle>

RailButton::RailButton(const QString &iconResource, const QString &label, QWidget *parent)
    : QToolButton(parent), m_iconResource(iconResource), m_label(label) {
  setObjectName(QStringLiteral("RailButton"));
  setText(label);
  setToolButtonStyle(Qt::ToolButtonTextUnderIcon);
  setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Fixed);
  setFixedHeight(vs::theme::railItemH);
  setCheckable(false);
  setAutoRaise(false);
  setCursor(Qt::PointingHandCursor);
  refresh();
}

void RailButton::setActive(bool on) {
  m_active = on;
  setProperty("active", on);
  applyStyleProps();
  refresh();
}

void RailButton::setSatellite(bool on) {
  m_satellite = on;
  setProperty("satellite", on);
  applyStyleProps();
  refresh();
}

void RailButton::enterEvent(QEnterEvent *event) {
  QToolButton::enterEvent(event);
  refresh();
}

void RailButton::leaveEvent(QEvent *event) {
  QToolButton::leaveEvent(event);
  refresh();
}

void RailButton::applyStyleProps() {
  if (style()) {
    style()->unpolish(this);
    style()->polish(this);
  }
  update();
}

void RailButton::refresh() {
  QColor c;
  if (m_active) {
    c = vs::theme::accent();
  } else if (underMouse() && isEnabled()) {
    c = vs::theme::foreground();
  } else if (m_satellite) {
    c = vs::theme::muted();
    c.setAlpha(179);
  } else {
    c = vs::theme::muted();
  }
  setIcon(IconHelper::tinted(m_iconResource, c, vs::theme::railIconSz));
  setIconSize(QSize(vs::theme::railIconSz, vs::theme::railIconSz));
  setText(m_label);
}
