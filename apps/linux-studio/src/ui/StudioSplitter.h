#pragma once

#include <QSplitter>
#include <QSplitterHandle>

class QMouseEvent;

/// Opaque sash for Wayland hit-testing, resized on release instead of live.
/// Resizing live moved the sash under the pointer, and Wayland then reported
/// stale or jumping coordinates that snapped the panes 0%↔100%. During a drag
/// the sash stays put and only a ghost line follows the pointer.
class StudioSplitter : public QSplitter {
public:
  explicit StudioSplitter(Qt::Orientation orientation, QWidget *parent = nullptr);

  void showDragGhost(int pos);
  void hideDragGhost();
  bool dragGhostVisible() const;
  int dragGhostPos() const { return m_ghostPos; }

protected:
  QSplitterHandle *createHandle() override;

private:
  int m_ghostPos = -1;
};

class StudioSplitterHandle : public QSplitterHandle {
public:
  StudioSplitterHandle(Qt::Orientation orientation, StudioSplitter *parent);

protected:
  void showEvent(QShowEvent *event) override;
  void changeEvent(QEvent *event) override;
  void mousePressEvent(QMouseEvent *event) override;
  void mouseMoveEvent(QMouseEvent *event) override;
  void mouseReleaseEvent(QMouseEvent *event) override;

private:
  void applyOpaqueHitTarget();
  int pick(const QPoint &p) const;
  int targetFor(const QPoint &local);

  StudioSplitter *m_owner = nullptr;
  bool m_dragging = false;
  int m_grabOffset = 0;
  int m_target = 0;
};
