#pragma once

#include <QWidget>
#include <QString>
#include <QRectF>

class QLineEdit;
class QDoubleSpinBox;
class QTabWidget;
class QPushButton;
class QLabel;
class PanelHeader;

class InspectorPanel : public QWidget {
  Q_OBJECT
public:
  explicit InspectorPanel(QWidget *parent = nullptr);
  void setTarget(const QString &id, const QString &kind, const QString &text = {},
                 const QRectF &rect = {});
  void setTimelineClip(const QString &id, bool linkedAv, double start = 0, double sourceIn = 0,
                       double duration = 0);
  void setLook(double brightness, double contrast, double saturation);
  void setContextTitle(const QString &title, const QString &subtitle);

signals:
  void transformChanged(const QString &id, double x, double y, double w, double h);
  void textChanged(const QString &id, const QString &text);
  void lookChanged(double brightness, double contrast, double saturation);
  void unlinkRequested();
  void linkRequested();

private:
  void syncEnabled();

  QString m_id;
  PanelHeader *m_header = nullptr;
  QTabWidget *m_tabs = nullptr;
  QWidget *m_textPage = nullptr;
  QWidget *m_xfPage = nullptr;
  QWidget *m_colorPage = nullptr;
  QWidget *m_clipPage = nullptr;
  QLineEdit *m_text = nullptr;
  QDoubleSpinBox *m_x = nullptr;
  QDoubleSpinBox *m_y = nullptr;
  QDoubleSpinBox *m_w = nullptr;
  QDoubleSpinBox *m_h = nullptr;
  QLabel *m_clipMeta = nullptr;
  QLabel *m_clipLink = nullptr;
  QPushButton *m_unlinkBtn = nullptr;
  QPushButton *m_linkBtn = nullptr;
  QDoubleSpinBox *m_brightness = nullptr;
  QDoubleSpinBox *m_contrast = nullptr;
  QDoubleSpinBox *m_saturation = nullptr;
  bool m_blockLook = false;
  bool m_blockXf = false;
};
