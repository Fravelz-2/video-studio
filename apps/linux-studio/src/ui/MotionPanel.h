#pragma once

#include <QStringList>
#include <QWidget>

class QButtonGroup;
class QLabel;
class QPushButton;
class PanelHeader;

/// Transiciones por clip (fade/slide → xfade en export) y animación de títulos,
/// que es de composición: los títulos viven en el canvas del proyecto.
class MotionPanel : public QWidget {
  Q_OBJECT
public:
  explicit MotionPanel(QWidget *parent = nullptr);
  void setClipContext(bool hasClip, const QStringList &effects);
  /// Estado de la animación de títulos del proyecto (no depende del clip).
  void setTitleAnim(bool animIn, bool animOut);

signals:
  void transitionChosen(const QString &effect);
  void titleAnimToggled(bool animIn, bool animOut);

private:
  void applyEnabled(bool on);
  void emitTitleAnim();

  PanelHeader *m_header = nullptr;
  QLabel *m_hint = nullptr;
  QButtonGroup *m_group = nullptr;
  QPushButton *m_animIn = nullptr;
  QPushButton *m_animOut = nullptr;
};
