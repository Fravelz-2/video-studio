#pragma once

#include <QHash>
#include <QSet>
#include <QPixmap>
#include <QSize>
#include <QStringList>
#include <QVector>
#include <QWidget>

#include "ui/TimelineCoordinate.h"
#include "ui/TimelineDrop.h"
#include "ui/TimelineHit.h"
#include "ui/TimelineLane.h"
#include "ui/TimelineTypes.h"

class QScrollBar;
class TimelineMediaCache;

class QDragEnterEvent;
class QDragMoveEvent;
class QDragLeaveEvent;
class QDropEvent;
class QMimeData;

/// Performant timeline: paints only visible clips (culling), O(n) layout.
class TimelineWidget : public QWidget {
  Q_OBJECT
public:
  enum Tool { Select, Razor };

  explicit TimelineWidget(QWidget *parent = nullptr);

  void setClips(const QVector<TimelineClip> &clips);
  void setTracks(const QVector<TimelineTrack> &tracks);
  void addTrack(const QString &type);
  void applyLaneResolve(const QString &clipId, int preferredTrack, double start);
  bool removeTrack(int trackId);
  QString trackType(int trackId) const;
  bool isVideoTrack(int trackId) const;
  int firstUnlockedAudioTrackId() const;
  /// Scroll so `trackIdA` (and optional `trackIdB`) sit in the viewport.
  void ensureTracksVisible(int trackIdA, int trackIdB = -1);
  int nextTrackId() const;
  int preferredHeight() const;
  int minimumUsefulHeight() const;
  QSize sizeHint() const override;
  QSize minimumSizeHint() const override;
  QVector<TimelineTrack> tracks() const { return m_tracks; }
  void setPlayhead(double seconds);
  double playhead() const { return m_playhead; }
  void setPixelsPerSecond(double pps);
  double pixelsPerSecond() const { return m_pps; }
  /// Repeat the first filmstrip capture across the clip instead of unique frames.
  void setFilmstripRepeat(bool on);
  bool filmstripRepeat() const { return m_filmstripRepeat; }
  void setTool(Tool t) {
    m_tool = t;
    update();
  }
  void setSnap(bool on) { m_snap = on; }
  bool snap() const { return m_snap; }
  void addMarker(double t, const QString &label);
  void setMarkers(const QVector<TimelineMarker> &markers);
  QVector<TimelineMarker> markers() const { return m_markers; }
  void removeMarkerAt(int index);
  void renameMarkerAt(int index, const QString &label);
  int nextMarkerIndex(double from) const;
  int prevMarkerIndex(double from) const;
  bool trackMuted(int trackId) const;
  bool trackLocked(int trackId) const;
  void toggleTrackMuted(int trackId);
  void toggleTrackLocked(int trackId);
  void setWorkArea(double a, double b);
  void clearWorkArea();
  bool hasWorkArea() const { return m_workB > m_workA + 0.04; }
  double workAreaIn() const { return m_workA; }
  double workAreaOut() const { return m_workB; }
  void markWorkIn();
  void markWorkOut();
  void clearExportRange();
  void createDefaultWorkArea();
  void previewWorkArea(double a, double b);
  void commitWorkArea();
  double timeAtWidgetX(int x) const;
  /// Tiempo en X sin snap (arrastre de rango / asa).
  double rawTimeAtWidgetX(int x) const;
  int widgetXForTime(double t) const;
  QVector<TimelineClip> clips() const { return m_clips; }
  void setEmptyHint(const QString &text);
  void applyRazor(double seconds, int track);
  void splitAtPlayhead();
  void rippleDeleteSelected();
  void liftDeleteSelected();
  void selectClipAt(const QPoint &pos);
  QString selectedClipId() const { return m_selectedId; }
  QStringList selectedClipIds() const;
  void setSelectedClipIds(const QStringList &ids, const QString &primary = {});
  void clearSelection();
  void selectClip(const QString &id, Qt::KeyboardModifiers mods = {});
  void copySelected();
  void duplicateSelected();
  bool pasteAtPlayhead();
  bool hasClipboard() const { return !m_clipboard.isEmpty(); }
  void unlinkSelected();
  void linkSelected();
  const TimelineClip *clipAtTime(double t, int trackId) const;
  const TimelineClip *clipUnderPlayhead() const;
  /// Vídeo a pantalla completa más alto bajo `t` (V2 cubre V1). nullptr = hueco.
  const TimelineClip *programClipAt(double t) const;
  /// Pista de secuencia (0 si hay clips; si no, primera video con clips).
  int sequenceTrackId() const;
  bool playheadInGap(double t) const;
  bool playheadInGap(double t, int trackId) const;
  double mappedSourceTime(double t, int trackId = 0) const;
  double concatDuration() const;
  /// Visible length: minSpan when empty, else furthest clip / marker / work area (no trailing pad).
  double spanSeconds() const;
  double minSpanSeconds() const { return m_minSpanSeconds; }
  void setMinSpanSeconds(double seconds);
  double concatTimeAt(double t) const;
  double nextClipStart(double t, int trackId = 0) const;
  double dropTimeAt(const QPoint &pos) const;
  void ensurePlayheadVisible();
  void setClipThumb(const QString &path, const QPixmap &px);
  static QString clipDecodePath(const TimelineClip &c);
  static QString clipWaveformPath(const TimelineClip &c);
  TimelineMediaCache *mediaCache() const { return m_media; }
  void invalidateMediaForClip(const TimelineClip &c);
  void refreshVisibleMediaPreviews();
  void trimClipEdges(const QString &id, double newStart, double newDuration);
  void toggleClipEffect(const QString &effect, bool on);
  void setSelectedClipTransition(const QString &effect);
  void setSelectedClipTransitionDuration(double seconds);
  void setSelectedClipFilters(const QVector<ClipFilter> &filters);
  void setSelectedClipTransform(const ClipTransform &xf, bool recordUndo = true);
  void upsertSelectedKeyframe(const QString &property, double tLocal, double value);
  ClipTransform selectedClipTransform() const;
  QVector<ClipFilter> selectedClipFilters() const;
  ClipTransition selectedClipTransition() const;
  TimelineClip selectedClip() const;
  void setSelectedClipSpeed(double speed);
  void setSelectedClipAudio(double volume, double fadeIn, double fadeOut);
  void setSelectedClipMask(const ClipMask &mask, bool recordUndo = true);
  void setSelectedClipSpherical(const ClipSpherical &sph, bool recordUndo = true);
  ClipMask selectedClipMask() const;
  ClipSpherical selectedClipSpherical() const;
  QStringList selectedClipEffects() const;
  void undo();
  void redo();
  void clearEditHistory();
  bool canUndo() const { return !m_undo.isEmpty(); }
  bool canRedo() const { return !m_redo.isEmpty(); }

signals:
  void playheadChanged(double seconds);
  void clipTrimmed(const QString &id, double start, double duration);
  void razorAt(double seconds, int track);
  void clipsChanged();
  void selectedClipChanged(const QString &id);
  void editStateChanged();
  void assetDropped(const QString &assetId, double time, int track);
  void textPresetDropped();
  void tracksChanged();
  void markersChanged();
  void addAtPlayheadRequested();
  void workAreaChanged();
  void viewChanged();
  void minSpanChanged();

protected:
  void paintEvent(QPaintEvent *event) override;
  void mousePressEvent(QMouseEvent *event) override;
  void mouseMoveEvent(QMouseEvent *event) override;
  void mouseReleaseEvent(QMouseEvent *event) override;
  void wheelEvent(QWheelEvent *event) override;
  void keyPressEvent(QKeyEvent *event) override;
  void leaveEvent(QEvent *event) override;
  void dragEnterEvent(QDragEnterEvent *event) override;
  void dragMoveEvent(QDragMoveEvent *event) override;
  void dragLeaveEvent(QDragLeaveEvent *event) override;
  void dropEvent(QDropEvent *event) override;
  void contextMenuEvent(QContextMenuEvent *event) override;

  void resizeEvent(QResizeEvent *event) override;

private:
  using HitTarget = vs::TimelineHitKind;
  enum class DragMode { None, Playhead, ClipMove, TrimLeft, TrimRight };

  void addTrackInternal(const QString &type, bool undo);
  QVector<TimelineInterval> intervalsExcept(const QString &id) const;
  QVector<TimelineTrackRef> trackRefs() const;
  void pushUndo();
  TimelineEditSnapshot snapshot() const;
  void applySnapshot(const TimelineEditSnapshot &snap);
  void updateCursorFromPos(const QPoint &pos);
  vs::TimelineView view() const;
  double xToTime(int x) const;
  int timeToX(double t) const;
  double snapTime(double t) const;
  double clampToSpan(double t) const;
  void updateScrollRange();
  int trackAtY(int y) const;
  int trackRow(int trackId) const;
  TimelineClip *clipAt(const QPoint &pos);
  HitTarget hitTestDetailed(const QPoint &pos, TimelineClip **outClip) const;
  bool clipOrLinkLocked(const QString &clipId) const;
  QRect muteBtnRect(int row) const;
  QRect lockBtnRect(int row) const;
  QRect addVideoTrackRect() const;
  QRect addAudioTrackRect() const;
  int addButtonsY() const;
  void showTrackHeaderMenu(const QPoint &globalPos, int row);
  int trackCountOfType(const QString &type) const;
  static constexpr int kMaxTracksPerType = 6;
  static constexpr int kAddTrackButtonsH = 26;
  int trackLaneY(int row) const;
  int vBarWidth() const;
  void layoutScrollBars();
  int headerRowAtY(int y) const;
  int markerIndexAt(const QPoint &pos) const;
  void showClipContextMenu(const QPoint &globalPos, const TimelineClip *clip);
  void showGapContextMenu(const QPoint &globalPos);
  void showMarkerContextMenu(const QPoint &globalPos, int index);
  void scheduleVisibleMedia();
  void queueVisibleMedia();
  double dropPreviewDuration(const QMimeData *mime) const;
  void startAsyncDurationProbe(const QString &assetId) const;
  QVector<TimelineInterval> clipIntervals() const;
  void clearDropPlan();
  void setMoveGhost(double start, int destTrack);
  void setLibraryGhost(const QPoint &pos, const QMimeData *mime);
  static bool mimeIsAsset(const QMimeData *mime);
  static bool mimeIsTitle(const QMimeData *mime);
  void invalidateSequenceTrackCache() { m_sequenceTrackDirty = true; }
  void emitSelectionChanged();
  bool isClipSelected(const QString &id) const;
  QSet<QString> expandSelectionWithLinks(const QSet<QString> &ids) const;
  QVector<TimelineClip> cloneClipsRemapped(const QVector<TimelineClip> &src,
                                           double timeDelta) const;
  void removeSelectedClips(bool ripple);

  mutable QSet<QString> m_dropProbePending;

  QVector<TimelineClip> m_clips;
  QVector<TimelineTrack> m_tracks;
  mutable int m_sequenceTrackCached = 0;
  mutable bool m_sequenceTrackDirty = true;
  QString m_selectedId;
  QSet<QString> m_selectedIds;
  QVector<TimelineClip> m_clipboard;
  DragMode m_dragMode = DragMode::None;
  HitTarget m_lastHit = HitTarget::None;
  QVector<TimelineMarker> m_markers;
  double m_playhead = 0;
  double m_pps = 40;
  bool m_filmstripRepeat = false;
  double m_scroll = 0;
  int m_vScrollPx = 0;
  /// Último viewport para el que se emitió `viewChanged`. Evita reencolar
  /// filmstrips en cada repintado (`paintEvent` -> `updateScrollRange`).
  double m_lastViewScroll = -1;
  int m_lastMaxScroll = -1;
  int m_lastViewW = -1;
  double m_workA = 0;
  double m_workB = -1;
  double m_minSpanSeconds = 10.0;
  Tool m_tool = Select;
  bool m_snap = true;
  QString m_dragId;
  double m_dragOrigin = 0;
  double m_dragClipStart = 0;
  double m_trimOrigStart = 0;
  double m_trimOrigSourceIn = 0;
  double m_trimOrigDuration = 0;
  QString m_emptyHint =
      QStringLiteral("Importa o graba, o abre un resultado de Automatizar (tecla 6).\n"
                     "Arrastra un medio aquí y exporta (Ctrl+E).");
  QString m_trimLinkedId;
  QVector<TimelineEditSnapshot> m_undo;
  QVector<TimelineEditSnapshot> m_redo;
  QString m_hoverId;
  double m_snapGuide = -1;
  vs::DropPlan m_dropPlan;
  bool m_dropPlanActive = false;
  bool m_ghostFromLibrary = false;
  bool m_titleDropHover = false;
  QString m_ghostType = QStringLiteral("video");
  double m_dropPreviewDuration = 3.0;
  bool m_dragMoved = false;
  QString m_headerTipKey;
  QScrollBar *m_hScroll = nullptr;
  QScrollBar *m_vScroll = nullptr;
  TimelineMediaCache *m_media = nullptr;
  bool m_mediaScheduleQueued = false;
  QHash<QString, QPixmap> m_thumbs;
  mutable QHash<QString, double> m_dropDurationByAsset;
};
