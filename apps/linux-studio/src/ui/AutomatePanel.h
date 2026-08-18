#pragma once

#include <QWidget>
#include <QString>
#include <QJsonArray>

class QComboBox;
class QListWidget;
class QLineEdit;
class QLabel;
class QPushButton;
class QProgressBar;
class QDoubleSpinBox;
class DropZoneWidget;
class JobCardWidget;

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
  void packReady(const QString &outputPath);
  void hydrateCaptions();
  void openInEditor(const QString &path, const QString &srtPath, const QString &jobId,
                    const QString &preset);
  void ttfpsUpdated(double seconds);

private slots:
  void onProcess();
  void onCancel();
  void onRetry();
  void onOpenExports();
  void onJobActivated();
  void onOpenInEditor();
  void onExportSelected();
  void onKeepToggle();
  void onDiscard();

private:
  void updateEmptyState();
  QJsonArray selectedClipsJson() const;
  void applySpinToCurrent();
  void persistReview();

  QString m_assetId;
  DropZoneWidget *m_dropZone = nullptr;
  QLabel *m_assetLabel = nullptr;
  QLabel *m_empty = nullptr;
  QLabel *m_jobsEmpty = nullptr;
  QLabel *m_reviewEmpty = nullptr;
  QComboBox *m_preset = nullptr;
  QLineEdit *m_language = nullptr;
  QLineEdit *m_bedMusic = nullptr;
  QListWidget *m_jobs = nullptr;
  QListWidget *m_reviewClips = nullptr;
  QProgressBar *m_activeProgress = nullptr;
  JobCardWidget *m_jobCard = nullptr;
  QLabel *m_activeLabel = nullptr;
  QLabel *m_stepLabel = nullptr;
  QPushButton *m_processBtn = nullptr;
  QPushButton *m_retryBtn = nullptr;
  QPushButton *m_openEditorBtn = nullptr;
  QPushButton *m_exportSelectedBtn = nullptr;
  QPushButton *m_keepBtn = nullptr;
  QPushButton *m_discardBtn = nullptr;
  QDoubleSpinBox *m_inSpin = nullptr;
  QDoubleSpinBox *m_outSpin = nullptr;
};
