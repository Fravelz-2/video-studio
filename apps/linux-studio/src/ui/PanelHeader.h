#pragma once

#include <QWidget>

class QLabel;

class PanelHeader : public QWidget {
  Q_OBJECT
public:
  explicit PanelHeader(const QString &title, const QString &subtitle = {},
                       QWidget *parent = nullptr);
  void setTitle(const QString &title);
  void setSubtitle(const QString &subtitle);

private:
  QLabel *m_title = nullptr;
  QLabel *m_subtitle = nullptr;
};
