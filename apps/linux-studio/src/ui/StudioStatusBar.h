#pragma once

#include <QWidget>

class QLabel;
class QPushButton;

class StudioStatusBar : public QWidget {
  Q_OBJECT
public:
  explicit StudioStatusBar(QWidget *parent = nullptr);
  void setProjectName(const QString &name);
  void setSaveStatus(const QString &text, const QString &colorClass = {});
  void setJobStatus(const QString &text);
  void setEncoder(const QString &enc);
  void setProxyCount(int n, const QString &tooltip = {});
  void setTtfps(double seconds);
  void setNotice(const QString &text);

signals:
  void projectClicked();

private:
  QPushButton *m_project = nullptr;
  QLabel *m_save = nullptr;
  QLabel *m_job = nullptr;
  QLabel *m_encoder = nullptr;
  QLabel *m_proxies = nullptr;
  QLabel *m_ttfps = nullptr;
  QLabel *m_notice = nullptr;
  QLabel *m_saveDot = nullptr;
  QLabel *m_jobDot = nullptr;
  QLabel *m_encDot = nullptr;
  QLabel *m_proxyDot = nullptr;
  QLabel *m_ttfpsDot = nullptr;
};
