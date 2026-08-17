#pragma once

#include <QDialog>

class QComboBox;
class QLabel;
class QProgressBar;

class ExportDialog : public QDialog {
  Q_OBJECT
public:
  explicit ExportDialog(const QString &encoder, QWidget *parent = nullptr);
  int heightPx() const; // 1080 / 720 / 480

signals:
  void exportRequested(int height);

private:
  QComboBox *m_res = nullptr;
  QProgressBar *m_progress = nullptr;
};
