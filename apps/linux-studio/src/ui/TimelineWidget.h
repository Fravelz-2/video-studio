#pragma once

#include <QWidget>
#include <QVector>
#include <QPixmap>
#include <QHash>

class QScrollBar;

class QDragEnterEvent;
class QDropEvent;

struct TimelineTrack {
  int id = 0;
  QString type = QStringLiteral("video"); // video | audio
  bool muted = false;
  bool locked = false;
};

struct TimelineClip {
  QString id;
  QString label;
  QString path;
  QString masterPath;
  int track = 0;
  double start = 0;       // timeline position (seconds)
  double sourceIn = 0;    // in-point in source media
  double duration = 1;
  double mediaDuration = 0; // 0 = unknown
  QString linkedId;
  QStringList effects;
};

struct TimelineMarker {
  double time = 0;
  QString label;
};

/// Performant timeline: paints only visible clips (culling), O(n) layout.
class TimelineWidget : public QWidget {
  Q_OBJECT
public:
  enum Tool { Select, Razor };

  explicit TimelineWidget(QWidget *parent = nullptr);

  void setClips(const QVector<TimelineClip> &clips);
  void setTracks(const QVector<TimelineTrack> &tracks);
  QVector<TimelineTrack> tracks() const { return m_tracks; }
  void setPlayhead(double seconds);
  double playhead() const { return m_playhead; }
  void setPixelsPerSecond(double pps);
  double pixelsPerSecond() const { return m_pps; }
  void setTool(Tool t) { m_tool = t; update(); }
  void setSnap(bool on) { m_snap = on; }
  void addMarker(double t, const QString &label);
  void setWorkArea(double a, double b);
  QVector<TimelineClip> clips() const { return m_clips; }
  void setEmptyHint(const QString &text);
  void applyRazor(double seconds, int track);
  void splitAtPlayhead();
  void rippleDeleteSelected();
  void selectClipAt(const QPoint &pos);
  QString selectedClipId() const { return m_selectedId; }
  void unlinkSelected();
  const TimelineClip *clipAtTime(double t, int trackId) const;
  bool playheadInGap(double t, int trackId = 0) const;
  double mappedSourceTime(double t, int trackId = 0) const;
  double concatDuration() const;
  double concatTimeAt(double t) const;
  double nextClipStart(double t, int trackId = 0) const;
  double dropTimeAt(const QPoint &pos) const;
  void ensurePlayheadVisible();
  void setClipThumb(const QString &path, const QPixmap &px);
  void trimClipEdges(const QString &id, double newStart, double newDuration);
  void toggleClipEffect(const QString &effect, bool on);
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
  void assetDropped(const QString &assetId, double time);

protected:
  void paintEvent(QPaintEvent *event) override;
  void mousePressEvent(QMouseEvent *event) override;
  void mouseMoveEvent(QMouseEvent *event) override;
  void mouseReleaseEvent(QMouseEvent *event) override;
  void wheelEvent(QWheelEvent *event) override;
  void keyPressEvent(QKeyEvent *event) override;
  void leaveEvent(QEvent *event) override;
  void dragEnterEvent(QDragEnterEvent *event) override;
  void dropEvent(QDropEvent *event) override;

  void resizeEvent(QResizeEvent *event) override;

private:
  enum class HitTarget { None, Body, LeftEdge, RightEdge };
  enum class DragMode { None, Playhead, ClipMove, TrimLeft, TrimRight };

  void pushUndo();
  void updateCursorFromPos(const QPoint &pos);
  double xToTime(int x) const;
  int timeToX(double t) const;
  double snapTime(double t) const;
  int trackAtY(int y) const;
  int trackRow(int trackId) const;
  TimelineClip *clipAt(const QPoint &pos);
  HitTarget hitTestDetailed(const QPoint &pos, TimelineClip **outClip) const;

  QVector<TimelineClip> m_clips;
  QVector<TimelineTrack> m_tracks;
  QString m_selectedId;
  DragMode m_dragMode = DragMode::None;
  HitTarget m_lastHit = HitTarget::None;
  QVector<TimelineMarker> m_markers;
  double m_playhead = 0;
  double m_pps = 40;
  double m_scroll = 0;
  double m_workA = 0;
  double m_workB = -1;
  Tool m_tool = Select;
  bool m_snap = true;
  QString m_dragId;
  double m_dragOrigin = 0;
  double m_dragClipStart = 0;
  double m_trimOrigStart = 0;
  double m_trimOrigSourceIn = 0;
  double m_trimOrigDuration = 0;
  QString m_emptyHint = QStringLiteral("Importa un clip o abre un resultado de Auto");
  QString m_trimLinkedId;
  QVector<QVector<TimelineClip>> m_undo;
  QVector<QVector<TimelineClip>> m_redo;
  QString m_hoverId;
  double m_snapGuide = -1;
  bool m_dragMoved = false;
  QScrollBar *m_hScroll = nullptr;
  QHash<QString, QPixmap> m_thumbs;
};
