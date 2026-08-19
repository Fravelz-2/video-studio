#pragma once

#include <QWidget>

class AspectGuideOverlay : public QWidget {
  Q_OBJECT
public:
  explicit AspectGuideOverlay(QWidget *parent = nullptr);
  void setAspect(const QString &aspect);

protected:
  void paintEvent(QPaintEvent *event) override;

private:
  QString m_aspect = QStringLiteral("16:9");
};
