#pragma once

#include <QMainWindow>
#include <QString>

class QListWidget;
class QSlider;
class QLabel;
class QTimer;
class MpvWidget;
class AutomatePanel;
class TimelineWidget;

class MainWindow : public QMainWindow {
  Q_OBJECT
public:
  explicit MainWindow(QWidget *parent = nullptr);

private slots:
  void onImport();
  void onAssetActivated();
  void onScrub(int value);
  void onPlayPause();
  void pollProxies();
  void onPosition(double s);
  void onDuration(double s);
  void onTimelinePlayhead(double s);

private:
  void refreshAssets();
  void updateStatus();

  QString m_projectId;
  QListWidget *m_assets = nullptr;
  MpvWidget *m_preview = nullptr;
  QSlider *m_scrub = nullptr;
  QLabel *m_timeLabel = nullptr;
  QTimer *m_proxyTimer = nullptr;
  AutomatePanel *m_automate = nullptr;
  TimelineWidget *m_timeline = nullptr;
  bool m_scrubbing = false;
};
