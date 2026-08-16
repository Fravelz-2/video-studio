#pragma once

#include <QWidget>

class QListWidget;

/// 2D device mockups (3D deferred).
class MockupPanel : public QWidget {
  Q_OBJECT
public:
  explicit MockupPanel(QWidget *parent = nullptr);

signals:
  void mockupSelected(const QString &id);

private:
  QListWidget *m_list = nullptr;
};
