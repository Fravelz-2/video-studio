#pragma once

#include <QPoint>
#include <QSplitter>
#include <QSplitterHandle>
#include <QWidget>

class QEvent;
class QMouseEvent;
class QResizeEvent;
class StudioSplitterHandle;
class StudioStackSash;

/// Opaque sash for Wayland hit-testing. Live-resizes from window scene
/// coordinates (never QCursor::pos / globalPosition / handle-local after the
/// sash has moved). An app event filter keeps tracking if the pointer leaves
/// the 12px sash; grabMouse is not used (no-op on Wayland and it steals the
/// implicit button grab from the handle).
class StudioSplitter : public QSplitter {
public:
  explicit StudioSplitter(Qt::Orientation orientation, QWidget *parent = nullptr);
  ~StudioSplitter() override;

  void beginLiveDrag(StudioSplitterHandle *handle, int grabOffset);
  void liveDragTo(const QPoint &splitterLocal);
  void endLiveDrag(const QPoint &splitterLocal);

  QPoint posFromMouseEvent(const QMouseEvent *event) const;

protected:
  QSplitterHandle *createHandle() override;
  void mouseMoveEvent(QMouseEvent *event) override;
  void mouseReleaseEvent(QMouseEvent *event) override;
  bool eventFilter(QObject *watched, QEvent *event) override;

private:
  int pick(const QPoint &p) const;
  void installDragFilter();
  void removeDragFilter();

  StudioSplitterHandle *m_liveHandle = nullptr;
  bool m_dragging = false;
  bool m_filterInstalled = false;
  bool m_haveLastPos = false;
  int m_grabOffset = 0;
  int m_lastPos = 0;
};

class StudioSplitterHandle : public QSplitterHandle {
public:
  StudioSplitterHandle(Qt::Orientation orientation, StudioSplitter *parent);
  void applyLivePos(int pos);
  void setLiveDragging(bool on);

protected:
  void showEvent(QShowEvent *event) override;
  void changeEvent(QEvent *event) override;
  void mousePressEvent(QMouseEvent *event) override;
  void mouseMoveEvent(QMouseEvent *event) override;
  void mouseReleaseEvent(QMouseEvent *event) override;
  /// QSplitterHandle sobrescribe paintEvent, así que la regla
  /// `QSplitterHandle:hover` del QSS nunca llega a dibujarse aquí.
  void paintEvent(QPaintEvent *event) override;
  void enterEvent(QEnterEvent *event) override;
  void leaveEvent(QEvent *event) override;

private:
  void applyOpaqueHitTarget();
  int pick(const QPoint &p) const;

  StudioSplitter *m_owner = nullptr;
  bool m_dragging = false;
  bool m_hover = false;
};

/// Two-pane vertical split that is not a QSplitter. The nested catalog/preview
/// splitter and libmpv made QSplitterHandle live-drag unusable on Wayland
/// (handle moves under the pointer, GL subsurface steals events, min-size of
/// the inner splitter pins the sash). Bottom height is explicit; the top pane
/// takes the rest. Tracking uses window scenePosition plus an app event filter.
class StudioStackSplit : public QWidget {
  Q_OBJECT
public:
  explicit StudioStackSplit(QWidget *parent = nullptr);
  ~StudioStackSplit() override;

  void setPanes(QWidget *top, QWidget *bottom);
  void setTopMin(int px);
  void setBottomMin(int px);
  void setBottomHeight(int px);
  int bottomHeight() const { return m_bottomHeight; }
  int topMin() const { return m_topMin; }
  int bottomMin() const { return m_bottomMin; }
  QWidget *sash() const;
  bool layoutSane() const;

  void beginLiveDrag(int grabOffset);
  void liveDragTo(const QPoint &local);
  void endLiveDrag(const QPoint &local);
  QPoint posFromMouseEvent(const QMouseEvent *event) const;

signals:
  void panesResized();

protected:
  void resizeEvent(QResizeEvent *event) override;
  bool eventFilter(QObject *watched, QEvent *event) override;

private:
  void installDragFilter();
  void removeDragFilter();
  int maxBottomHeight() const;
  void applyBottomHeight(int px, bool notify);

  QWidget *m_top = nullptr;
  QWidget *m_bottom = nullptr;
  StudioStackSash *m_sash = nullptr;
  int m_topMin = 160;
  int m_bottomMin = 260;
  int m_bottomHeight = 300;
  bool m_dragging = false;
  bool m_filterInstalled = false;
  bool m_haveLastY = false;
  int m_grabOffset = 0;
  int m_lastY = 0;

  friend class StudioStackSash;
};
