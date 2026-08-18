#pragma once

#include <QWidget>
#include <QString>
#include <QRectF>

class QLineEdit;
class QDoubleSpinBox;
class QTabWidget;
class QPushButton;

class InspectorPanel : public QWidget {
  Q_OBJECT
public:
  explicit InspectorPanel(QWidget *parent = nullptr);
  void setTarget(const QString &id, const QString &kind, const QString &text = {},
                 const QRectF &rect = {});
  void setTimelineClip(const QString &id, bool linkedAv);
  void setLook(double brightness, double contrast, double saturation);

signals:
  void transformChanged(const QString &id, double x, double y, double w, double h);
  void textChanged(const QString &id, const QString &text);
  void unlinkAvRequested();
  void lookChanged(double brightness, double contrast, double saturation);

private:
  QString m_id;
  QTabWidget *m_tabs = nullptr;
  QLineEdit *m_text = nullptr;
  QDoubleSpinBox *m_x = nullptr;
  QDoubleSpinBox *m_y = nullptr;
  QDoubleSpinBox *m_w = nullptr;
  QDoubleSpinBox *m_h = nullptr;
  QPushButton *m_unlinkBtn = nullptr;
  QDoubleSpinBox *m_brightness = nullptr;
  QDoubleSpinBox *m_contrast = nullptr;
  QDoubleSpinBox *m_saturation = nullptr;
  bool m_blockLook = false;
  bool m_blockXf = false;
};
