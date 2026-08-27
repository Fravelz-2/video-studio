#pragma once

#include "ui/TimelineTypes.h"

#include <QWidget>
#include <QVector>

class QVBoxLayout;

/// Pila de filtros por clip (on/off, intensidad, LUT, chromakey).
class FilterStackWidget : public QWidget {
  Q_OBJECT
public:
  explicit FilterStackWidget(QWidget *parent = nullptr);
  void setFilters(const QVector<ClipFilter> &filters);
  QVector<ClipFilter> filters() const { return m_filters; }
  void setEnabled(bool on);

signals:
  void filtersChanged(const QVector<ClipFilter> &filters);

private:
  void rebuild();
  void emitChanged();
  ClipFilter *findMut(const QString &id);

  QVector<ClipFilter> m_filters;
  QVBoxLayout *m_list = nullptr;
  bool m_block = false;
};
