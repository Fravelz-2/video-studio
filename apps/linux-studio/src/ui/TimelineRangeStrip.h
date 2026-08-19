#pragma once

#include <QWidget>

class TimelineWidget;

/// Barra superior para ajustar el rango de exportación (mover y redimensionar).
class TimelineRangeStrip : public QWidget {
  Q_OBJECT

public:
  explicit TimelineRangeStrip(TimelineWidget *timeline, QWidget *parent = nullptr);

protected:
  void paintEvent(QPaintEvent *event) override;
  void mousePressEvent(QMouseEvent *event) override;
  void mouseMoveEvent(QMouseEvent *event) override;
  void mouseReleaseEvent(QMouseEvent *event) override;
  void leaveEvent(QEvent *event) override;

private:
  enum class Hit { None, LeftHandle, RightHandle, Body };
  enum class DragMode { None, Move, ResizeLeft, ResizeRight };

  double timeAtX(int x) const;
  int xForTime(double t) const;
  Hit hitTest(int x) const;
  void updateCursor(Hit hit);
  void applyMoveDrag(double seconds);
  void applyResizeLeftDrag(double seconds);
  void applyResizeRightDrag(double seconds);

  TimelineWidget *m_timeline = nullptr;
  DragMode m_dragMode = DragMode::None;
  double m_moveOffset = 0;

  static constexpr int kHandleHit = 7;
  static constexpr int kHandleDraw = 5;
};
