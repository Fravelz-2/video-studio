#pragma once

#include <QWidget>

class MpvWidget;
class CanvasOverlay;
class QLabel;

class PreviewHost : public QWidget {
  Q_OBJECT
public:
  explicit PreviewHost(QWidget *parent = nullptr);
  MpvWidget *player() const { return m_preview; }
  CanvasOverlay *overlay() const { return m_canvas; }
  void setEmptyVisible(bool on);
  void setEmptyText(const QString &title, const QString &hint);
  void setGapVisible(bool on);

protected:
  void resizeEvent(QResizeEvent *event) override;
  void showEvent(QShowEvent *event) override;

private:
  void syncOverlayGeometry();

  MpvWidget *m_preview = nullptr;
  CanvasOverlay *m_canvas = nullptr;
  QWidget *m_emptyWrap = nullptr;
  QLabel *m_emptyTitle = nullptr;
  QLabel *m_emptyHint = nullptr;
  QWidget *m_gapWrap = nullptr;
  QLabel *m_gapTitle = nullptr;
};
