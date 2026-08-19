#pragma once

#include <QDialog>

class QCheckBox;
class QComboBox;
class QLabel;
class QProgressBar;
class QDialogButtonBox;

class ExportDialog : public QDialog {
  Q_OBJECT
public:
  explicit ExportDialog(const QString &encoder, QWidget *parent = nullptr);
  int heightPx() const;
  QString aspect() const;
  bool burnCaptions() const;
  void setCaptionsAvailable(bool on);
  void setBusy(bool on);
  void setOutputHint(const QString &path);
  void setDefaultAspect(const QString &aspect);

signals:
  void exportRequested(int height, const QString &aspect, bool burnCaptions);
  void cancelExportRequested();

private:
  QComboBox *m_res = nullptr;
  QComboBox *m_aspect = nullptr;
  QCheckBox *m_burn = nullptr;
  QProgressBar *m_progress = nullptr;
  QLabel *m_outHint = nullptr;
  QDialogButtonBox *m_box = nullptr;
  bool m_busy = false;
};
