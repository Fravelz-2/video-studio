#pragma once

#include <QWidget>
#include <QVector>
#include <QString>

struct TimelineClip {
  QString id;
  QString label;
  QString path;
  int track = 0;
  double start = 0;
  double duration = 1;
};

struct TimelineMarker {
  double time = 0;
  QString label;
};

/// Performant timeline: paints only visible clips (culling), O(n) layout.
class TimelineWidget : public QWidget {
  Q_OBJECT
public:
  enum Tool { Select, Razor, Multi };

  explicit TimelineWidget(QWidget *parent = nullptr);

  void setClips(const QVector<TimelineClip> &clips);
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
  void undo();
  void redo();
  bool canUndo() const { return !m_undo.isEmpty(); }
  bool canRedo() const { return !m_redo.isEmpty(); }

signals:
  void playheadChanged(double seconds);
  void clipTrimmed(const QString &id, double start, double duration);
  void razorAt(double seconds, int track);
  void clipsChanged();

protected:
  void paintEvent(QPaintEvent *event) override;
  void mousePressEvent(QMouseEvent *event) override;
  void mouseMoveEvent(QMouseEvent *event) override;
  void mouseReleaseEvent(QMouseEvent *event) override;
  void wheelEvent(QWheelEvent *event) override;
  void leaveEvent(QEvent *event) override;

private:
  void pushUndo();
  void updateCursorFromPos(const QPoint &pos);
  double xToTime(int x) const;
  int timeToX(double t) const;
  double snapTime(double t) const;

  QVector<TimelineClip> m_clips;
  QVector<TimelineMarker> m_markers;
  double m_playhead = 0;
  double m_pps = 40;
  double m_scroll = 0;
  double m_workA = 0;
  double m_workB = -1;
  Tool m_tool = Select;
  bool m_snap = true;
  bool m_dragging = false;
  QString m_dragId;
  double m_dragOrigin = 0;
  QString m_emptyHint = QStringLiteral("Importa un clip para empezar");
  QVector<QVector<TimelineClip>> m_undo;
  QVector<QVector<TimelineClip>> m_redo;
};
