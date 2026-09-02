#pragma once

#include "ui/PreviewController.h"
#include "ui/ProjectSession.h"
#include "ui/EditHistory.h"

#include <QByteArray>
#include <QElapsedTimer>
#include <QJsonObject>
#include <QList>
#include <QMainWindow>
#include <QPointer>
#include <QSet>
#include <QString>
#include <QStringList>
#include <QVector>

class QLabel;
class QSlider;
class QTimer;
class QStackedWidget;
class QSplitter;
class QPushButton;
class QAction;
class QActionGroup;
class QWidget;
class QMenu;
class QToolButton;
class StudioStackSplit;
class MpvWidget;
class AutomatePanel;
class TimelineWidget;
class TimelineRangeStrip;
class CanvasOverlay;
class InspectorPanel;
class StudioSidePanels;
class MotionPanel;
class BackgroundPanel;
class CapturePanel;
class PreviewHost;
class TransportBar;
class StudioStatusBar;
class MediaLibraryPanel;
class StillStudioWindow;
class ExportQueue;
class ExportDialog;
class RailButton;
class IconButton;
class PanelHeader;

namespace vs::engine {
struct Asset;
}

class MainWindow : public QMainWindow {
  Q_OBJECT
public:
  explicit MainWindow(QWidget *parent = nullptr);

protected:
  void closeEvent(QCloseEvent *event) override;
  bool eventFilter(QObject *watched, QEvent *event) override;

private slots:
  void onImport();
  void onAssetActivated(const QString &id);
  void onAssetDoubleClicked(const QString &id);
  void onScrub(int value);
  void onPlayPause();
  void pollProxies();
  void onPosition(double s);
  void onDuration(double s);
  void onTimelinePlayhead(double s);
  void onExport();
  void onExportClip();
  void updateExportRangeLabel();
  void ensureExportUi();
  void refreshExportDialog();
  void enqueueExportSequence(bool requireRange);
  void enqueueExportClips();
  void enqueueExportAudio();
  void enqueueExportStill();
  void onProjects();
  void onNewProject();
  void onOpenProject();
  void applyOpenedProject(class ProjectsDialog &dlg);
  void showModule(int index);
  void syncMotionPanel();
  void onSave();
  void onSaveAs();
  void onJobActivity(const QString &text);
  void onAddResultPath(const QString &path);
  void onAutoCaptions(const QString &payload);
  void onMixChanged();
  void onCanvasSelection(const QString &id);
  void onTransform(const QString &id, double x, double y, double w, double h);
  void onTextChanged(const QString &id, const QString &text);
  void onUndo();
  void onRedo();
  void updateUndoRedoActions();
  void onDoctor();
  void onFirstRun();
  /// Continuaciones de onDoctor / onFirstRun: el sondeo llega desde el pool de I/O.
  void showDoctorDialog(const QJsonObject &doctor);
  void showFirstRunDialog(const QJsonObject &doctor);
  void onOpenInEditor(const QString &path, const QString &srtPath, const QString &jobId,
                      const QString &preset);
  void onTtfpsUpdated(double seconds);
  void onHydrateCaptions();
  void onPackReady(const QString &path);
  void toggleFullscreen();
  void onLayoutChanged();
  void onAbout();
  void persistSplitters();
  void openStillStudio();
  void onSkipBack();
  void onSkipForward();
  void autosaveTick();

private:
  void refreshAssets();
  /// Rewrite clip.path to the catalog proxy when one becomes ready.
  void bindTimelineClipsToProxies();
  /// Drop timeline clips that play deleted library assets.
  void removeTimelineClipsForAssets(const QVector<vs::engine::Asset> &assets);
  void updateStatus();
  void buildMenus();
  void setupHotkeys();
  void setRailActive(int index);
  void updatePlayIcon(bool playing);
  void updateTransportClocks();
  void applyClipThumb(const QString &mediaPath);
  QWidget *wrapRegion(QWidget *inner);
  void togglePanel(QWidget *panel, QAction *action);
  QString timelineJson() const;
  void restoreTimeline(const QString &json);
  void importPaths(const QStringList &files);
  /// Progreso y cierre de la importación asíncrona lanzada por `importPaths`.
  void showImportProgress(int done, int total);
  void finishImport(const QString &lastId, const QStringList &errors);
  void applyDefaultLayout();
  void restoreUiLayout(const QJsonObject &ui);
  QJsonObject uiLayoutJson() const;
  void setPreviewEmptyVisible(bool on);
  void addPathToTimeline(const QString &previewPath, const QString &label,
                         const QString &masterPath = QString(), double startTime = -1,
                         int trackId = -1, const QString &assetId = {});
  void applyLookPreview();
  void syncTitleAnimPreview();
  void applyCaptionsPreview(const QString &srtBody);
  void applyTimelineTool(int tool);
  void lockPreview(bool on);
  void showShortcutsDialog();
  void showSettingsDialog();
  void applyPreviewVolume();
  void refreshMarkerMenu();
  void addMarkerAtPlayhead();
  void seekRelativeMarker(int direction);
  void resetEditState();
  /// Id del proyecto vivo, resolviéndolo contra el engine si aún no lo tenemos.
  QString activeProjectId() const;
  QString autosaveFilePath() const;
  void rematchTimelineMedia(const QString &oldPath, const QString &newPath);
  void clearAutosave();
  /// Al arrancar: si quedó un autosave, la sesión anterior no cerró limpia.
  void maybeRecoverAutosave();
  void syncChrome();
  /// Único punto que ensucia el proyecto. Refresca el chrome sólo en la
  /// transición limpio -> sucio, para que valga en handlers de arrastre.
  void markDirty();
  void followTimelinePreview(bool exactSeek = false);
  void enterSequencePreview();
  void enterMediaPreview(const QString &assetId);
  void applyPreviewModeToggle(bool sequenceMode);
  void syncPreviewModeChrome();
  void syncProgramCanvasVisible();
  void skipTimeline(double seconds);
  void stepPlayheadFrames(int frames);
  void loadSidecarsAsync();
  void bindPreviewController();
  bool isEmptySequencePreview() const;
  /// Vacío, hueco, still o vídeo de secuencia: reloj de timeline.
  bool usesTimelineClockPlayback() const;
  /// Modo Secuencia: scrub y Corte siguen el span del timeline.
  bool usesSequenceTimelineScrub() const;
  void updateEmptySequenceTransport();
  void stopGapTimer();
  void stopEmptySequencePlayback();
  void tickEmptySequence();
  void setProjectAspect(const QString &aspect, bool dirty = true);

  QString m_projectId;
  QString m_projectPath;
  QString m_projectName = QStringLiteral("Proyecto local");
  void loadPreview(const QString &path, bool preserveTransport = false);

  MediaLibraryPanel *m_mediaLibrary = nullptr;
  CapturePanel *m_capture = nullptr;
  ExportQueue *m_exportQueue = nullptr;
  QPointer<ExportDialog> m_exportDlg;
  MotionPanel *m_motion = nullptr;
  BackgroundPanel *m_backgroundPanel = nullptr;
  QPointer<StillStudioWindow> m_stillStudio;
  PreviewHost *m_previewHost = nullptr;
  MpvWidget *m_preview = nullptr;
  CanvasOverlay *m_canvas = nullptr;
  TransportBar *m_transport = nullptr;
  QSlider *m_scrub = nullptr;
  QLabel *m_timeLabel = nullptr;
  IconButton *m_playBtn = nullptr;
  QTimer *m_proxyTimer = nullptr;
  QTimer *m_autosaveTimer = nullptr;
  QTimer *m_emptySeqTimer = nullptr;
  /// Reloj de pared del avance en hueco: el timer puede llegar tarde.
  QElapsedTimer m_emptySeqClock;
  bool m_emptySeqPlaying = false;
  bool m_sequencePlaying = false;
  QString m_seqClockClipId;
  AutomatePanel *m_automate = nullptr;
  TimelineWidget *m_timeline = nullptr;
  InspectorPanel *m_inspector = nullptr;
  StudioSidePanels *m_side = nullptr;
  QStackedWidget *m_leftStack = nullptr;
  QWidget *m_previewColumn = nullptr;
  QSplitter *m_centerSplit = nullptr;
  StudioStackSplit *m_verticalSplit = nullptr;
  QWidget *m_mediaPanel = nullptr;
  QWidget *m_rightPanel = nullptr;
  QWidget *m_timelinePanel = nullptr;
  StudioStatusBar *m_studioStatus = nullptr;
  QAction *m_actCatalog = nullptr;
  QAction *m_actInspectorPanel = nullptr;
  QAction *m_actTimeline = nullptr;
  QActionGroup *m_aspectGroup = nullptr;
  QAction *m_actUndo = nullptr;
  QAction *m_actRedo = nullptr;
  QVector<RailButton *> m_railButtons;
  IconButton *m_toolSelect = nullptr;
  IconButton *m_toolRazor = nullptr;
  IconButton *m_toolSplit = nullptr;
  IconButton *m_toolSnap = nullptr;
  IconButton *m_toolMarker = nullptr;
  QToolButton *m_markerGo = nullptr;
  TimelineRangeStrip *m_rangeStrip = nullptr;
  QWidget *m_rangeBar = nullptr;
  QPushButton *m_createRangeBtn = nullptr;
  QPushButton *m_exportClipBtn = nullptr;
  QPushButton *m_clearRangeBtn = nullptr;
  QString m_jobStatusText;
  bool m_scrubbing = false;
  QString m_previewPath;
  bool m_previewLocked = false;
  QString m_workPreviewPath;
  bool m_dirty = false;
  /// Activo mientras se rehidrata un proyecto: las señales que emiten los
  /// setters de timeline/canvas no son ediciones del usuario.
  bool m_restoringProject = false;
  bool m_exportBusy = false;
  bool m_importPending = false;
  bool m_onCaptureRail = false;
  bool m_followingTimeline = false;
  bool m_previewSequenceMode = false;
  QString m_captionsJobId;
  QString m_captionsPreset;
  QStringList m_pendingDurationIds;
  double m_lookBrightness = 0.0;
  double m_lookContrast = 1.0;
  double m_lookSaturation = 1.0;
  double m_lookTemperature = 0.0;
  double m_lookTint = 0.0;
  QString m_lookPreset;
  ProjectBackground m_background;
  QString m_projectAspect = QStringLiteral("16:9");
  void syncClipOverlay();
  void syncInspectorFromClip(const QString &id);
  void applyGapBackgroundPreview();
  void updateSequenceCompositor();
  void setProjectBackground(const ProjectBackground &bg, bool dirty = true);
  struct CompositionSnapshot {
    ProjectLook look;
    ProjectBackground background;
    int voiceMix = 100;
    int musicMix = 100;
    bool titleAnimIn = false;
    bool titleAnimOut = false;
  };
  CompositionSnapshot captureComposition() const;
  void applyCompositionSnapshot(const CompositionSnapshot &snap);
  void noteCompositionEdit();
  vs::EditHistory<CompositionSnapshot> m_compHistory;
  bool m_compUndoOpen = false;
  bool m_applyingCompUndo = false;
  QTimer *m_compUndoHoldTimer = nullptr;
  bool nleLayoutSane() const;
  double m_lastShownPos = -1.0;
  double m_lastShownDur = -1.0;
  double m_pendingSourceSeek = -1.0;
  bool m_updatingPlayheadFromPreview = false;
  int m_lastProxyPendingCount = -1;
  QSet<QString> m_pendingThumbIds;
  PreviewController m_previewCtl;
  bool m_titleAnimIn = false;
  bool m_titleAnimOut = false;
  /// Identity opacity already applied; skip concat/span work on every mpv tick.
  bool m_titleAnimIdleApplied = false;
  qint64 m_lastStatusPollMs = 0;
  bool m_jobsPollNeeded = true;
};
