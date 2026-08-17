#pragma once

#include <QWidget>

class QLabel;
class QScrollArea;
class QVBoxLayout;

class UserMediaTab : public QWidget {
  Q_OBJECT
public:
  explicit UserMediaTab(QWidget *parent = nullptr);
  void reload();

signals:
  void importRequested(const QString &absolutePath);

private:
  void rebuild();

  QLabel *m_source = nullptr;
  QLabel *m_tip = nullptr;
  QWidget *m_body = nullptr;
  QVBoxLayout *m_bodyLay = nullptr;
};
