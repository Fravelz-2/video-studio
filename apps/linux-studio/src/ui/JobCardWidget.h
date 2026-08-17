#pragma once

#include <QFrame>

class QLabel;
class QProgressBar;

class JobCardWidget : public QFrame {
  Q_OBJECT
public:
  explicit JobCardWidget(QWidget *parent = nullptr);
  void setJob(const QString &preset, const QString &status, int progress,
              const QString &step, const QString &error = {});

private:
  QLabel *m_title = nullptr;
  QLabel *m_status = nullptr;
  QLabel *m_step = nullptr;
  QProgressBar *m_progress = nullptr;
};
