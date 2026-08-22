#pragma once

#include <QSplitter>
#include <QSplitterHandle>

class QMouseEvent;

/// Opaque sash for Wayland hit-testing. Drag uses the stock Qt formula with
/// mapToParent (local coords) so Wayland's unreliable QCursor::pos / global
/// position cannot snap the sash.
class StudioSplitter : public QSplitter {
public:
  explicit StudioSplitter(Qt::Orientation orientation, QWidget *parent = nullptr);

protected:
  QSplitterHandle *createHandle() override;
};

class StudioSplitterHandle : public QSplitterHandle {
public:
  StudioSplitterHandle(Qt::Orientation orientation, QSplitter *parent);

protected:
  void showEvent(QShowEvent *event) override;
  void changeEvent(QEvent *event) override;
  void mousePressEvent(QMouseEvent *event) override;
  void mouseMoveEvent(QMouseEvent *event) override;
  void mouseReleaseEvent(QMouseEvent *event) override;

private:
  void applyOpaqueHitTarget();
  int pick(const QPoint &p) const;

  bool m_dragging = false;
  int m_mouseOffset = 0;
};
