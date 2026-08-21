#pragma once

#include <QSplitter>
#include <QSplitterHandle>

/// QSplitter whose sash is opaque, 12px, and shows a resize cursor.
/// App-wide `QWidget { background: transparent }` makes the stock handle
/// pass-through on Wayland, so the gutter looks draggable but isn't.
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

private:
  void applyOpaqueHitTarget();
};
