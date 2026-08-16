#pragma once

#include <QWidget>
#include <QString>

class QComboBox;
class QListWidget;
class QLineEdit;
class QLabel;
class QPushButton;
class QProgressBar;

class AutomatePanel : public QWidget {
  Q_OBJECT
public:
  explicit AutomatePanel(QWidget *parent = nullptr);
  void setSelectedAssetId(const QString &assetId);
  QString selectedAssetId() const { return m_assetId; }

public slots:
  void refreshJobs();

signals:
  void importRequested();
  void openExportFolder();
  void previewResult(const QString &path);
  void addResultToTimeline(const QString &path);
  void jobActivity(const QString &summary);

private slots:
  void onProcess();
  void onCancel();
  void onOpenExports();
  void onJobActivated();
  void onApproveReview();

private:
  void updateEmptyState();

  QString m_assetId;
  QLabel *m_assetLabel = nullptr;
  QLabel *m_empty = nullptr;
  QComboBox *m_preset = nullptr;
  QLineEdit *m_language = nullptr;
  QLineEdit *m_bedMusic = nullptr;
  QListWidget *m_jobs = nullptr;
  QListWidget *m_reviewClips = nullptr;
  QProgressBar *m_activeProgress = nullptr;
  QLabel *m_activeLabel = nullptr;
  QPushButton *m_processBtn = nullptr;
};
