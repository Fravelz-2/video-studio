#pragma once

#include <QDialog>

class QCheckBox;
class QComboBox;
class QLabel;
class QProgressBar;

class ExportDialog : public QDialog {
  Q_OBJECT
public:
  explicit ExportDialog(const QString &encoder, QWidget *parent = nullptr);
  int heightPx() const;
  QString aspect() const;
  bool burnCaptions() const;

signals:
  void exportRequested(int height, const QString &aspect, bool burnCaptions);

private:
  QComboBox *m_res = nullptr;
  QComboBox *m_aspect = nullptr;
  QCheckBox *m_burn = nullptr;
  QProgressBar *m_progress = nullptr;
};
