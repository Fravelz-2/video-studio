#pragma once

#include <QStringList>
#include <QWidget>

class QButtonGroup;
class QLabel;
class QPushButton;
class PanelHeader;

/// Transiciones del clip seleccionado (fade/slide). El export concat aún no aplica xfade.
class MotionPanel : public QWidget {
  Q_OBJECT
public:
  explicit MotionPanel(QWidget *parent = nullptr);
  void setClipContext(bool hasClip, const QStringList &effects);

signals:
  void transitionChosen(const QString &effect);
  void animationToggled(const QString &effect, bool on);

private:
  void applyEnabled(bool on);

  PanelHeader *m_header = nullptr;
  QLabel *m_hint = nullptr;
  QButtonGroup *m_group = nullptr;
  QPushButton *m_animIn = nullptr;
  QPushButton *m_animOut = nullptr;
};
