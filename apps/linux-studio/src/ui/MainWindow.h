#pragma once

#include <QMainWindow>
#include <QString>
#include <QVector>

class QListWidget;
class QLabel;
class QSlider;
class QTimer;
class QStackedWidget;
class QSplitter;
class QPushButton;
class QAction;
class QWidget;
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
  void resizeEvent(QResizeEvent *event) override;
  bool eventFilter(QObject *watched, QEvent *event) override;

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
  void onSave();
  void onJobActivity(const QString &text);
  void onAddResultPath(const QString &path);
  void onAutoCaptions(const QString &payload);
  void onMixChanged(double voice, double music);
  void onCanvasSelection(const QString &id);
  void onTransform(const QString &id, double x, double y, double w, double h, double rot);
  void onTextChanged(const QString &id, const QString &text);
  void onUndo();
  void onRedo();
  void onDoctor();
  void onHydrateCaptions();
  void onPackReady(const QString &path);
  void toggleFullscreen();

private:
  void refreshAssets();
  void updateStatus();
  void buildMenus();
  void setupHotkeys();
  void setRailActive(int index);
  QWidget *wrapRegion(QWidget *inner, const char *edge = "none");
  void togglePanel(QWidget *panel, QAction *action);
  QString timelineJson() const;
  void restoreTimeline(const QString &json);
  void importPaths(const QStringList &files);

  QString m_projectId;
  QString m_projectName = QStringLiteral("Proyecto local");
  QListWidget *m_assets = nullptr;
  QLabel *m_mediaEmpty = nullptr;
  QLabel *m_previewEmpty = nullptr;
  MpvWidget *m_preview = nullptr;
  CanvasOverlay *m_canvas = nullptr;
  QWidget *m_previewHost = nullptr;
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
  QSplitter *m_centerSplit = nullptr;
  QWidget *m_mediaPanel = nullptr;
  QWidget *m_rightPanel = nullptr;
  QWidget *m_timelinePanel = nullptr;
  QAction *m_actCatalog = nullptr;
  QAction *m_actInspectorPanel = nullptr;
  QAction *m_actTimeline = nullptr;
  QVector<QPushButton *> m_railButtons;
  QString m_jobStatusText;
  bool m_scrubbing = false;
  bool m_dirty = false;
  bool m_savedOnce = true;
};
