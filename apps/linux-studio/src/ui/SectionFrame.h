#pragma once

#include <QWidget>
#include <QLayout>

class QLabel;

class SectionFrame : public QWidget {
  Q_OBJECT
public:
  explicit SectionFrame(const QString &title, QWidget *parent = nullptr);
  void setContentLayout(QLayout *layout);

private:
  QLabel *m_title = nullptr;
  QWidget *m_body = nullptr;
};
