#pragma once

#include <QWidget>

class MpvWidget;
class CanvasOverlay;
class AspectGuideOverlay;
class QLabel;
class QDragEnterEvent;
class QDropEvent;
class QDragMoveEvent;

class PreviewHost : public QWidget {
  Q_OBJECT
public:
  explicit PreviewHost(QWidget *parent = nullptr);
  MpvWidget *player() const { return m_preview; }
  CanvasOverlay *overlay() const { return m_canvas; }
  void setEmptyVisible(bool on);
  void setEmptyText(const QString &title, const QString &hint);
  void setGapVisible(bool on);
  void setPlayerVisible(bool on);
  void setAspect(const QString &aspect);

signals:
  void assetDropped(const QString &assetId);
  void textPresetDropped(const QPointF &normPos);

protected:
  void resizeEvent(QResizeEvent *event) override;
  void showEvent(QShowEvent *event) override;
  void dragEnterEvent(QDragEnterEvent *event) override;
  void dragMoveEvent(QDragMoveEvent *event) override;
  void dropEvent(QDropEvent *event) override;

private:
  void syncOverlayGeometry();
  void syncGapLayer();

  MpvWidget *m_preview = nullptr;
  AspectGuideOverlay *m_aspectGuide = nullptr;
  CanvasOverlay *m_canvas = nullptr;
  QWidget *m_emptyWrap = nullptr;
  QLabel *m_emptyTitle = nullptr;
  QLabel *m_emptyHint = nullptr;
  QWidget *m_gapWrap = nullptr;
  QLabel *m_gapTitle = nullptr;
  QLabel *m_gapHint = nullptr;
  bool m_playerVisible = true;
  bool m_gapMode = false;
};
