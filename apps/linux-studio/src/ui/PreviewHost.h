#pragma once

#include <QColor>
#include <QPixmap>
#include <QString>
#include <QWidget>

class MpvWidget;
class CanvasOverlay;
class AspectGuideOverlay;
class SequenceCompositor;
class TimelineMediaCache;
class QLabel;
class QDragEnterEvent;
class QDropEvent;
class QDragMoveEvent;

class GapBackgroundLayer : public QWidget {
  Q_OBJECT
public:
  explicit GapBackgroundLayer(QWidget *parent = nullptr);
  void setBackground(const QString &type, const QColor &c1, const QColor &c2, double angle,
                     const QPixmap &image, const QString &fit);

protected:
  void paintEvent(QPaintEvent *event) override;

private:
  QString m_type = QStringLiteral("color");
  QColor m_c1 = Qt::black;
  QColor m_c2 = QColor(0x1a, 0x1a, 0x2e);
  double m_angle = 180.0;
  QPixmap m_image;
  QString m_fit = QStringLiteral("cover");
};

class PreviewHost : public QWidget {
  Q_OBJECT
public:
  explicit PreviewHost(QWidget *parent = nullptr);
  MpvWidget *player() const { return m_preview; }
  CanvasOverlay *overlay() const { return m_canvas; }
  SequenceCompositor *compositor() const { return m_compositor; }
  void setCompositorCache(TimelineMediaCache *cache);
  void setEmptyVisible(bool on);
  void setEmptyText(const QString &title, const QString &hint);
  void setGapVisible(bool on);
  void setPlayerVisible(bool on);
  void setAspect(const QString &aspect);
  void setProgramOverlaysVisible(bool canvasOn, bool aspectGuideOn);
  void setGapBackground(const QString &type, const QString &color, const QString &color2,
                        double angle, const QString &imagePath, const QString &fit);
  /// Re-apply mpv/overlay geometry after a splitter restore.
  void relayoutOverlays() { syncOverlayGeometry(); }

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
  SequenceCompositor *m_compositor = nullptr;
  QWidget *m_emptyWrap = nullptr;
  QLabel *m_emptyTitle = nullptr;
  QLabel *m_emptyHint = nullptr;
  GapBackgroundLayer *m_gapWrap = nullptr;
  bool m_playerVisible = true;
  bool m_gapMode = false;
  // Signature of last applied gap background (skip reload/update when unchanged).
  QString m_gapType;
  QString m_gapColor;
  QString m_gapColor2;
  double m_gapAngle = 180.0;
  QString m_gapImagePath;
  QString m_gapFit;
  QPixmap m_gapImage;
};
