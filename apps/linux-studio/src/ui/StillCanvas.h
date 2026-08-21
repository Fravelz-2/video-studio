#pragma once

#include "ui/StillTypes.h"

#include <QWidget>

class StillCanvas : public QWidget {
  Q_OBJECT
public:
  explicit StillCanvas(QWidget *parent = nullptr);

  void setBaseImage(const QImage &img);
  QImage baseImage() const { return m_base; }

  void setCrop(const vs::StillCrop &crop);
  vs::StillCrop crop() const { return m_crop; }

  void setLook(const vs::StillLook &look);
  vs::StillLook look() const { return m_look; }

  void setOverlays(const QVector<vs::StillOverlay> &overlays);
  QVector<vs::StillOverlay> overlays() const { return m_overlays; }

  void setSelectedOverlay(const QString &id);
  QString selectedOverlay() const { return m_selected; }

  /// Full-resolution bake for export.
  QImage bake() const;

signals:
  void overlayMoved(const QString &id, const QRectF &rect);
  void selectionChanged(const QString &id);

protected:
  void paintEvent(QPaintEvent *event) override;
  void mousePressEvent(QMouseEvent *event) override;
  void mouseMoveEvent(QMouseEvent *event) override;
  void mouseReleaseEvent(QMouseEvent *event) override;
  void resizeEvent(QResizeEvent *event) override;

private:
  QRectF imageRect() const;
  QPointF toNorm(const QPoint &pos) const;
  QString hitTest(const QPoint &pos) const;
  void rebuildPreview();

  QImage m_base;
  QImage m_preview;
  vs::StillCrop m_crop;
  vs::StillLook m_look;
  QVector<vs::StillOverlay> m_overlays;
  QString m_selected;
  bool m_dragging = false;
  QPointF m_dragStartNorm;
  QRectF m_dragStartRect;
};
