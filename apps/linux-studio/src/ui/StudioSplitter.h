#pragma once

#include <QSplitter>
#include <QSplitterHandle>

class QMouseEvent;

/// Opaque sash for Wayland hit-testing. Drag = start size + screen-axis delta
/// (no mapFromGlobal on a moving handle).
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
  /// Pixel position of this handle inside the splitter (= sum of pane sizes before it).
  int handleSplitPos() const;
  int dragDeltaFromPress(const QMouseEvent *event) const;

  bool m_dragging = false;
  int m_startSplitPos = 0;
  int m_pressScreenAxis = 0;
  int m_pressEventAxis = 0;
  int m_pressLocalPick = 0;
};
