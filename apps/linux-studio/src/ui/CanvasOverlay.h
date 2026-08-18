#pragma once

#include <QWidget>
#include <QVector>
#include <QRectF>
#include <QString>
#include <QEvent>

struct CanvasElement {
  QString id;
  QString kind;
  QRectF rect{0.2, 0.2, 0.3, 0.2};
  QString text;
  double rotation = 0;
  double opacity = 1;
};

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
  bool canUndo() const { return !m_undo.isEmpty(); }

signals:
  void selectionChanged(const QString &id);
  void elementMoved(const QString &id, QRectF rect);

protected:
  void paintEvent(QPaintEvent *e) override;
  void mousePressEvent(QMouseEvent *e) override;
  void mouseMoveEvent(QMouseEvent *e) override;
  void mouseReleaseEvent(QMouseEvent *e) override;
  void leaveEvent(QEvent *e) override;

private:
  enum class HitTarget { None, Body, HandleNW, HandleNE, HandleSW, HandleSE };

  QRect elementRect(const CanvasElement &el) const;
  HitTarget hitTest(const QPoint &pos) const;
  void updateCursorFromHit(HitTarget hit);

  QVector<CanvasElement> m_elements;
  QVector<QVector<CanvasElement>> m_undo;
  QString m_selected;
  bool m_dragging = false;
  QPointF m_last;
};
