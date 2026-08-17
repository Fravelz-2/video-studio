#pragma once

#include <QToolButton>

class RailButton : public QToolButton {
  Q_OBJECT
public:
  explicit RailButton(const QString &iconResource, const QString &label,
                      QWidget *parent = nullptr);
  void setActive(bool on);
  void setSatellite(bool on);

protected:
  void enterEvent(QEnterEvent *event) override;
  void leaveEvent(QEvent *event) override;

private:
  void applyStyleProps();
  void refresh();
  QString m_iconResource;
  QString m_label;
  bool m_active = false;
  bool m_satellite = false;
};
