#pragma once

#include "ui/TimelineTypes.h"

#include <QStringList>
#include <QWidget>

class QButtonGroup;
class QLabel;
class QPushButton;
class QDoubleSpinBox;
class PanelHeader;
class FilterStackWidget;

/// Transiciones por clip, pila de filtros y animación de títulos.
class MotionPanel : public QWidget {
  Q_OBJECT
public:
  explicit MotionPanel(QWidget *parent = nullptr);
  void setClipContext(bool hasClip, const TimelineClip &clip);
  void setTitleAnim(bool animIn, bool animOut);

signals:
  void transitionChosen(const QString &effect);
  void transitionDurationChanged(double seconds);
  void filtersChanged(const QVector<ClipFilter> &filters);
  void titleAnimToggled(bool animIn, bool animOut);

private:
  void applyEnabled(bool on);
  void emitTitleAnim();

  PanelHeader *m_header = nullptr;
  QLabel *m_hint = nullptr;
  QButtonGroup *m_group = nullptr;
  QDoubleSpinBox *m_duration = nullptr;
  FilterStackWidget *m_stack = nullptr;
  QPushButton *m_animIn = nullptr;
  QPushButton *m_animOut = nullptr;
  bool m_blockDur = false;
};
