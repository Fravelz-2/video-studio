#pragma once

#include <QWidget>
#include <QString>

class QLineEdit;
class QDoubleSpinBox;
class QListWidget;
class QTabWidget;
class QPushButton;

class InspectorPanel : public QWidget {
  Q_OBJECT
public:
  explicit InspectorPanel(QWidget *parent = nullptr);
  void setTarget(const QString &id, const QString &kind);
  void setTimelineClip(const QString &id, bool linkedAv);

signals:
  void transformChanged(const QString &id, double x, double y, double w, double h,
                        double rot);
  void textChanged(const QString &id, const QString &text);
  void gainChanged(double db);
  void effectToggled(const QString &effect, bool on);
  void unlinkAvRequested();

private:
  QString m_id;
  QTabWidget *m_tabs = nullptr;
  QLineEdit *m_text = nullptr;
  QDoubleSpinBox *m_x = nullptr;
  QDoubleSpinBox *m_y = nullptr;
  QDoubleSpinBox *m_w = nullptr;
  QDoubleSpinBox *m_h = nullptr;
  QDoubleSpinBox *m_rot = nullptr;
  QDoubleSpinBox *m_gain = nullptr;
  QListWidget *m_effects = nullptr;
  QPushButton *m_unlinkBtn = nullptr;
};
