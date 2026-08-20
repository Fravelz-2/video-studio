#pragma once

#include "ui/ProjectSession.h"

#include <QWidget>

class QComboBox;
class QDoubleSpinBox;
class QLabel;
class QLineEdit;
class QPushButton;
class PanelHeader;

/// Composition background for empty timeline gaps.
class BackgroundPanel : public QWidget {
  Q_OBJECT
public:
  explicit BackgroundPanel(QWidget *parent = nullptr);
  void setBackground(const ProjectBackground &bg);
  ProjectBackground background() const;

signals:
  void backgroundChanged(const ProjectBackground &bg);

private:
  void emitChanged();
  void syncVisibility();
  void pickColor(bool secondary);
  void pickMedia();

  PanelHeader *m_header = nullptr;
  QComboBox *m_type = nullptr;
  QPushButton *m_colorBtn = nullptr;
  QPushButton *m_color2Btn = nullptr;
  QDoubleSpinBox *m_angle = nullptr;
  QLineEdit *m_path = nullptr;
  QPushButton *m_browse = nullptr;
  QComboBox *m_fit = nullptr;
  QLabel *m_hint = nullptr;
  QString m_color = QStringLiteral("#000000");
  QString m_color2 = QStringLiteral("#1a1a2e");
  bool m_block = false;
};
