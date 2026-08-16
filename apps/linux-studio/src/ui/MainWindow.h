#pragma once

#include <QMainWindow>
#include <QString>

class QListWidget;
class QSlider;
class QLabel;
class QTimer;
class QStackedWidget;
class MpvWidget;
class AutomatePanel;
class TimelineWidget;
class CanvasOverlay;
class InspectorPanel;
class StudioSidePanels;
class CapturePanel;
class PhotoPanel;
class MockupPanel;

class MainWindow : public QMainWindow {
  Q_OBJECT
public:
  explicit MainWindow(QWidget *parent = nullptr);

protected:
  void keyPressEvent(QKeyEvent *event) override;
  void closeEvent(QCloseEvent *event) override;

private slots:
  void onImport();
  void onAssetActivated();
  void onScrub(int value);
  void onPlayPause();
  void pollProxies();
  void onPosition(double s);
  void onDuration(double s);
  void onTimelinePlayhead(double s);
  void onExport();
  void onProjects();
  void showModule(int index);

private:
  void refreshAssets();
  void updateStatus();
  void buildMenus();
  void setupHotkeys();

  QString m_projectId;
  QListWidget *m_assets = nullptr;
  MpvWidget *m_preview = nullptr;
  CanvasOverlay *m_canvas = nullptr;
  QSlider *m_scrub = nullptr;
  QLabel *m_timeLabel = nullptr;
  QTimer *m_proxyTimer = nullptr;
  AutomatePanel *m_automate = nullptr;
  TimelineWidget *m_timeline = nullptr;
  InspectorPanel *m_inspector = nullptr;
  StudioSidePanels *m_side = nullptr;
  CapturePanel *m_capture = nullptr;
  PhotoPanel *m_photo = nullptr;
  MockupPanel *m_mockups = nullptr;
  QStackedWidget *m_rightStack = nullptr;
  bool m_scrubbing = false;
  bool m_dirty = false;
};
