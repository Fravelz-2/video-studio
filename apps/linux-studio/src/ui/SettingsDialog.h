#pragma once

#include <QDialog>

class QRadioButton;
class QDoubleSpinBox;

/// Preferencias de la app (Ayuda → Ajustes). Persiste en QSettings.
class SettingsDialog : public QDialog {
  Q_OBJECT
public:
  static const char kFilmstripRepeatKey[];
  static const char kMinSpanKey[];
  static bool filmstripRepeat();
  static double minSpanSeconds();

  explicit SettingsDialog(QWidget *parent = nullptr);

signals:
  void filmstripRepeatChanged(bool repeat);
  void minSpanChanged(double seconds);

private:
  void applyFilmstripRepeat(bool repeat);
  void applyMinSpan(double seconds);

  QRadioButton *m_strip = nullptr;
  QRadioButton *m_repeat = nullptr;
  QDoubleSpinBox *m_minSpan = nullptr;
};
