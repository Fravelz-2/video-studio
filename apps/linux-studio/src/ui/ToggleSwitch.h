#pragma once

#include <QAbstractButton>

/// Interruptor pista + thumb (QCheckBox+QSS no dibuja el knob y recorta el pill).
class ToggleSwitch : public QAbstractButton {
  Q_OBJECT
public:
  explicit ToggleSwitch(QWidget *parent = nullptr);

  QSize sizeHint() const override;
  QSize minimumSizeHint() const override;

protected:
  void paintEvent(QPaintEvent *event) override;
  void enterEvent(QEnterEvent *event) override;
  void leaveEvent(QEvent *event) override;

private:
  bool m_hover = false;
};
