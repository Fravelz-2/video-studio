#pragma once

#include <QWidget>
#include <QString>

class QLabel;
class QSlider;

class PhotoPanel : public QWidget {
  Q_OBJECT
public:
  explicit PhotoPanel(QWidget *parent = nullptr);
  void setImagePath(const QString &path);

signals:
  void exportRequested(const QString &path, int grade);

private:
  QLabel *m_preview = nullptr;
  QSlider *m_grade = nullptr;
  QString m_path;
};
