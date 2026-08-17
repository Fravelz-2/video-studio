#pragma once

#include <QWidget>
#include <QString>

class QLineEdit;
class QDoubleSpinBox;
class QListWidget;
class QTabWidget;

class InspectorPanel : public QWidget {
  Q_OBJECT
public:
  explicit InspectorPanel(QWidget *parent = nullptr);
  void setTarget(const QString &id, const QString &kind);

signals:
  void transformChanged(const QString &id, double x, double y, double w, double h,
                        double rot);
  void textChanged(const QString &id, const QString &text);
  void gainChanged(double db);
  void effectToggled(const QString &effect, bool on);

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
};
