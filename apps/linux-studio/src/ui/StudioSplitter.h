#pragma once

#include <QSplitter>
#include <QSplitterHandle>

class QMouseEvent;

/// QSplitter whose sash is opaque, 12px, and shows a resize cursor.
/// Stock QSplitterHandle drags via mapFromGlobal(globalPosition()), which
/// does not track the pointer on Wayland. Drag uses local pos instead.
class StudioSplitter : public QSplitter {
public:
  explicit StudioSplitter(Qt::Orientation orientation, QWidget *parent = nullptr);

protected:
  QSplitterHandle *createHandle() override;
};

class StudioSplitterHandle : public QSplitterHandle {
public:
  StudioSplitterHandle(Qt::Orientation orientation, QSplitter *parent);

  QSize sizeHint() const override;

protected:
  void paintEvent(QPaintEvent *event) override;
  void showEvent(QShowEvent *event) override;
  void changeEvent(QEvent *event) override;
  void enterEvent(QEnterEvent *event) override;
  void leaveEvent(QEvent *event) override;
  void mousePressEvent(QMouseEvent *event) override;
  void mouseMoveEvent(QMouseEvent *event) override;
  void mouseReleaseEvent(QMouseEvent *event) override;

private:
  void applyOpaqueHitTarget();
  int pick(const QPoint &p) const;

  bool m_dragging = false;
  int m_mouseOffset = 0;
};
