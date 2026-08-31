#pragma once

#include "ui/ExportQueueModel.h"

#include <QDialog>
#include <QStringList>

class QCheckBox;
class QComboBox;
class QLabel;
class QLineEdit;
class QListWidget;
class QProgressBar;
class QPushButton;

class ExportDialog : public QDialog {
  Q_OBJECT
public:
  explicit ExportDialog(const QString &encoder, QWidget *parent = nullptr);

  int heightPx() const;
  QString aspect() const;
  QString quality() const;
  QString fileStem() const;
  bool burnCaptions() const;
  bool writeSidecarSrt() const;

  void setCaptionsAvailable(bool on);
  void setOutputHint(const QString &path);
  void setDefaultAspect(const QString &aspect);
  void setDefaultStem(const QString &stem);
  void setClipCounts(int video, int looseAudio);
  void setQueue(const vs::ExportQueueModel &model, const QStringList &recent);

signals:
  void sequenceRequested();
  void clipsRequested();
  void audioOnlyRequested();
  void stillRequested();
  void cancelJobRequested(const QString &id);
  void cancelQueuedRequested();
  void openFolderRequested();
  void playPathRequested(const QString &path);

protected:
  void closeEvent(QCloseEvent *event) override;

private:
  void rebuildQueueList(const vs::ExportQueueModel &model);
  void rebuildRecent(const QStringList &recent);

  QComboBox *m_res = nullptr;
  QComboBox *m_aspect = nullptr;
  QComboBox *m_quality = nullptr;
  QCheckBox *m_burn = nullptr;
  QCheckBox *m_sidecar = nullptr;
  QLineEdit *m_stem = nullptr;
  QLabel *m_outHint = nullptr;
  QLabel *m_clipHint = nullptr;
  QProgressBar *m_progress = nullptr;
  QListWidget *m_queueList = nullptr;
  QListWidget *m_recentList = nullptr;
  QPushButton *m_seqBtn = nullptr;
  QPushButton *m_clipsBtn = nullptr;
  QPushButton *m_audioBtn = nullptr;
  QPushButton *m_stillBtn = nullptr;
  QPushButton *m_cancelQueuedBtn = nullptr;
};
