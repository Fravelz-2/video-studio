#pragma once

#include <QFrame>
#include <QString>

class QLabel;
class QProgressBar;

class JobCardWidget : public QFrame {
  Q_OBJECT
public:
  explicit JobCardWidget(QWidget *parent = nullptr);
  void setJob(const QString &jobId, const QString &preset, const QString &status, int progress,
              const QString &step, const QString &error = {});
  QString jobId() const { return m_jobId; }

private:
  QString m_jobId;
  QLabel *m_title = nullptr;
  QLabel *m_status = nullptr;
  QLabel *m_step = nullptr;
  QLabel *m_error = nullptr;
  QProgressBar *m_progress = nullptr;
};
