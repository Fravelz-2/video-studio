#pragma once

#include "ui/TimelineTypes.h"

#include <QWidget>
#include <QString>
#include <QRectF>

class QLineEdit;
class QDoubleSpinBox;
class QComboBox;
class QTabWidget;
class QPushButton;
class QLabel;
class QCheckBox;
class QGroupBox;
class QStackedWidget;
class PanelHeader;

class InspectorPanel : public QWidget {
  Q_OBJECT
public:
  explicit InspectorPanel(QWidget *parent = nullptr);
  void setTarget(const QString &id, const QString &kind, const QString &text = {},
                 const QRectF &rect = {}, const QString &fill = {});
  void setTimelineClip(const QString &id, bool linkedAv, double start = 0, double sourceIn = 0,
                       double duration = 0, double speed = 1.0, double volume = 1.0,
                       double fadeIn = 0.0, double fadeOut = 0.0, const ClipMask &mask = {},
                       const ClipSpherical &sph = {}, const ClipTransform &xf = {},
                       const QVector<KeyframeTrack> &keyframes = {});
  void setLook(double brightness, double contrast, double saturation, double temperature = 0.0,
               double tint = 0.0, const QString &preset = {});
  void setContextTitle(const QString &title, const QString &subtitle);

signals:
  void transformChanged(const QString &id, double x, double y, double w, double h);
  void clipTransformChanged(const ClipTransform &xf);
  void keyframeToggleRequested(const QString &property);
  void textChanged(const QString &id, const QString &text);
  void fillChanged(const QString &id, const QString &fill);
  void lookChanged(double brightness, double contrast, double saturation, double temperature,
                   double tint, const QString &preset);
  void unlinkRequested();
  void linkRequested();
  void clipSpeedChanged(double speed);
  void clipAudioChanged(double volume, double fadeIn, double fadeOut);
  void maskChanged(const ClipMask &mask);
  void sphericalChanged(const ClipSpherical &sph);

private:
  void syncEnabled();
  void emitLook();
  void emitMask();
  void emitSpherical();
  void applyPreset(const QString &id);
  void updateBodyVisibility();

  QString m_id;
  PanelHeader *m_header = nullptr;
  QStackedWidget *m_body = nullptr;
  QWidget *m_emptyPage = nullptr;
  QTabWidget *m_tabs = nullptr;
  QWidget *m_textPage = nullptr;
  QWidget *m_xfPage = nullptr;
  QWidget *m_colorPage = nullptr;
  QWidget *m_clipPage = nullptr;
  QLineEdit *m_text = nullptr;
  QLineEdit *m_fill = nullptr;
  QDoubleSpinBox *m_x = nullptr;
  QDoubleSpinBox *m_y = nullptr;
  QDoubleSpinBox *m_w = nullptr;
  QDoubleSpinBox *m_h = nullptr;
  QDoubleSpinBox *m_rot = nullptr;
  QDoubleSpinBox *m_opacity = nullptr;
  QDoubleSpinBox *m_scale = nullptr;
  QPushButton *m_kfOpacity = nullptr;
  QPushButton *m_kfX = nullptr;
  QPushButton *m_kfY = nullptr;
  QPushButton *m_kfScale = nullptr;
  QPushButton *m_kfRot = nullptr;
  bool m_xfIsClip = false;
  QLabel *m_clipMeta = nullptr;
  QLabel *m_clipLink = nullptr;
  QComboBox *m_clipSpeed = nullptr;
  QDoubleSpinBox *m_clipVolume = nullptr;
  QDoubleSpinBox *m_clipFadeIn = nullptr;
  QDoubleSpinBox *m_clipFadeOut = nullptr;
  QPushButton *m_unlinkBtn = nullptr;
  QPushButton *m_linkBtn = nullptr;
  QComboBox *m_lookPreset = nullptr;
  QDoubleSpinBox *m_brightness = nullptr;
  QDoubleSpinBox *m_contrast = nullptr;
  QDoubleSpinBox *m_saturation = nullptr;
  QDoubleSpinBox *m_temperature = nullptr;
  QDoubleSpinBox *m_tint = nullptr;
  QCheckBox *m_maskOn = nullptr;
  QComboBox *m_maskKind = nullptr;
  QDoubleSpinBox *m_maskFeather = nullptr;
  QCheckBox *m_maskInvert = nullptr;
  QGroupBox *m_moreBox = nullptr;
  QWidget *m_moreInner = nullptr;
  QCheckBox *m_sphOn = nullptr;
  QDoubleSpinBox *m_sphYaw = nullptr;
  QDoubleSpinBox *m_sphPitch = nullptr;
  QDoubleSpinBox *m_sphFov = nullptr;
  bool m_blockLook = false;
  bool m_blockXf = false;
  bool m_blockSpeed = false;
  bool m_blockAudio = false;
  bool m_blockMask = false;
  bool m_blockSph = false;
};
