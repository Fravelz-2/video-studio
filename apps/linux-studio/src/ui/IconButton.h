#pragma once

#include <QToolButton>

class IconButton : public QToolButton {
  Q_OBJECT
public:
  enum Variant { Normal, Accent, Muted };

  explicit IconButton(const QString &iconResource, QWidget *parent = nullptr);
  void setIconResource(const QString &resource);
  void setVariant(Variant v);
  void setCircular(bool on);

protected:
  void paintEvent(QPaintEvent *event) override;

private:
  void refreshIcon();

  QString m_iconResource;
  Variant m_variant = Normal;
  bool m_circular = false;
};
