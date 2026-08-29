#pragma once

#include "ui/ClipTransformGeom.h"
#include "ui/TimelineTypes.h"
#include "ui/EditHistory.h"

#include <QWidget>
#include <QVector>
#include <QRectF>
#include <QString>
#include <QEvent>

class CanvasOverlay : public QWidget {
  Q_OBJECT
public:
  explicit CanvasOverlay(QWidget *parent = nullptr);
  void setElements(const QVector<CanvasElement> &els);
  QVector<CanvasElement> elements() const { return m_elements; }
  void setSelected(const QString &id);
  QString selected() const { return m_selected; }
  void beginEdit();
  void undo();
  void redo();
  bool canUndo() const { return m_history.canUndo(); }
  bool canRedo() const { return m_history.canRedo(); }

  /// Optional clip mask editor (normalized rect); empty kind hides it.
  void setMaskEdit(const ClipMask &mask);
  ClipMask maskEdit() const { return m_mask; }

  /// Title fade-in/out opacity during preview (matches export XFADE_SECS).
  void setTitleAnim(double t, double totalDur, bool animIn, bool animOut);

  /// Optional 360 pan when no text/mask handle is under the pointer.
  void setSphericalEdit(bool on);
  bool sphericalEdit() const { return m_sphericalEdit; }

  /// Directional cue for slide/wipe in modo Medio (empty = none).
  void setTransitionHint(const QString &id);
  /// PiP recuadros de clips extra (preview honesty hasta el compositor).
  void setPipRects(const QVector<QRectF> &rects);
  /// Asas de escala/posición del clip de vídeo seleccionado (fracción de fotograma).
  void setClipTransformEdit(bool on, const ClipTransform &xf);
  ClipTransform clipTransformEdit() const { return m_clipXf; }

signals:
  void selectionChanged(const QString &id);
  void elementMoved(const QString &id, QRectF rect);
  void maskChanged(const ClipMask &mask);
  void sphericalDelta(double dYaw, double dPitch, double dFov);
  void clipTransformEditBegan();
  void clipTransformEdited(const ClipTransform &xf);

protected:
  void paintEvent(QPaintEvent *e) override;
  void mousePressEvent(QMouseEvent *e) override;
  void mouseMoveEvent(QMouseEvent *e) override;
  void mouseReleaseEvent(QMouseEvent *e) override;
  void leaveEvent(QEvent *e) override;
  void wheelEvent(QWheelEvent *e) override;

private:
  enum class HitTarget {
    None,
    Body,
    HandleNW,
    HandleNE,
    HandleSW,
    HandleSE,
    MaskBody,
    MaskNW,
    MaskNE,
    MaskSW,
    MaskSE,
    ClipBody,
    ClipNW,
    ClipNE,
    ClipSW,
    ClipSE,
    Spherical
  };

  QRect elementRect(const CanvasElement &el) const;
  QRect maskPixelRect() const;
  QRect handleRect(const QRect &r, HitTarget corner) const;
  HitTarget hitTest(const QPoint &pos) const;
  void updateCursorFromHit(HitTarget hit);
  void applyResize(QRectF &rect, HitTarget handle, const QPointF &n);
  bool acceptMouse() const;

  QVector<CanvasElement> m_elements;
  vs::EditHistory<QVector<CanvasElement>> m_history;
  QString m_selected;
  bool m_dragging = false;
  HitTarget m_dragTarget = HitTarget::None;
  QPointF m_last;
  ClipMask m_mask;
  bool m_sphericalEdit = false;
  double m_titleOpacity = 1.0;
  QString m_transitionHint;
  QVector<QRectF> m_pipRects;
  bool m_clipEdit = false;
  ClipTransform m_clipXf;
  bool m_clipUndoPending = false;
  static constexpr double kMinSize = 0.04;
  static constexpr int kHandle = 8;
};
