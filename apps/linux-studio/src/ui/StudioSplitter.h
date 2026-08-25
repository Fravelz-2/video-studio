#pragma once

#include <QPoint>
#include <QSplitter>
#include <QSplitterHandle>

class QMouseEvent;
class StudioSplitterHandle;

/// Opaque sash for Wayland hit-testing. Live-resizes from splitter-local
/// coordinates (never QCursor::pos / globalPosition). The splitter grabs the
/// mouse so the handle can move without corrupting the event coordinate frame.
class StudioSplitter : public QSplitter {
public:
  explicit StudioSplitter(Qt::Orientation orientation, QWidget *parent = nullptr);

  void beginLiveDrag(StudioSplitterHandle *handle, int grabOffset);
  void liveDragTo(const QPoint &splitterLocal);
  void endLiveDrag(const QPoint &splitterLocal);

protected:
  QSplitterHandle *createHandle() override;
  void mouseMoveEvent(QMouseEvent *event) override;
  void mouseReleaseEvent(QMouseEvent *event) override;

private:
  int pick(const QPoint &p) const;

  StudioSplitterHandle *m_liveHandle = nullptr;
  bool m_dragging = false;
  int m_grabOffset = 0;
};

class StudioSplitterHandle : public QSplitterHandle {
public:
  StudioSplitterHandle(Qt::Orientation orientation, StudioSplitter *parent);
  void applyLivePos(int pos);

protected:
  void showEvent(QShowEvent *event) override;
  void changeEvent(QEvent *event) override;
  void mousePressEvent(QMouseEvent *event) override;
  void mouseMoveEvent(QMouseEvent *event) override;
  void mouseReleaseEvent(QMouseEvent *event) override;

private:
  void applyOpaqueHitTarget();
  int pick(const QPoint &p) const;

  StudioSplitter *m_owner = nullptr;
  bool m_dragging = false;
};
