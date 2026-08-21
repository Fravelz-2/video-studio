#pragma once

#include "ui/StillTypes.h"

#include <QWidget>
#include <QPair>

class QComboBox;
class QDoubleSpinBox;
class QListWidget;
class QLineEdit;
class QPushButton;
class PanelHeader;

class StillPanel : public QWidget {
  Q_OBJECT
public:
  explicit StillPanel(QWidget *parent = nullptr);

  void setAssets(const QVector<QPair<QString, QString>> &idName);
  void setSelectedAsset(const QString &assetId);
  QString selectedAsset() const;

  void setTime(double sec, double duration);
  double timeSec() const;

  void setLook(const vs::StillLook &look);
  vs::StillLook look() const;

  void setCropRatio(const QString &ratio);
  QString cropRatio() const;

  void setOverlayEditor(const vs::StillOverlay &o, bool enabled);
  vs::StillOverlay overlayFromEditor() const;

signals:
  void assetChosen(const QString &assetId);
  void grabRequested(double atSec);
  void cropRatioChanged(const QString &ratio);
  void lookChanged(const vs::StillLook &look);
  void addOverlayRequested(const QString &kind);
  void removeOverlayRequested();
  void overlayPropsChanged();

private:
  void emitLook();
  void applyPreset(const QString &id);

  PanelHeader *m_header = nullptr;
  QListWidget *m_assets = nullptr;
  QDoubleSpinBox *m_time = nullptr;
  QPushButton *m_grab = nullptr;
  QComboBox *m_crop = nullptr;
  QComboBox *m_preset = nullptr;
  QDoubleSpinBox *m_brightness = nullptr;
  QDoubleSpinBox *m_contrast = nullptr;
  QDoubleSpinBox *m_saturation = nullptr;
  QDoubleSpinBox *m_temperature = nullptr;
  QDoubleSpinBox *m_tint = nullptr;
  QPushButton *m_addText = nullptr;
  QPushButton *m_addRect = nullptr;
  QPushButton *m_addEllipse = nullptr;
  QPushButton *m_addMask = nullptr;
  QPushButton *m_removeOverlay = nullptr;
  QLineEdit *m_overlayText = nullptr;
  QLineEdit *m_overlayFill = nullptr;
  QComboBox *m_overlayStyle = nullptr;
  QDoubleSpinBox *m_overlayOpacity = nullptr;
  bool m_blockLook = false;
  bool m_blockOverlay = false;
};
