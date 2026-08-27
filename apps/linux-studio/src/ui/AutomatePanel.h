#pragma once

#include <QWidget>
#include <QString>
#include <QJsonArray>
#include <QStringList>

class QComboBox;
class QListWidget;
class QLineEdit;
class QLabel;
class QPushButton;
class QCheckBox;
class QDoubleSpinBox;
class DropZoneWidget;
class JobCardWidget;
class SectionFrame;

class AutomatePanel : public QWidget {
  Q_OBJECT
public:
  explicit AutomatePanel(QWidget *parent = nullptr);
  void setSelectedAssetId(const QString &assetId, const QString &displayName = {});
  QString selectedAssetId() const { return m_assetId; }
  bool hasAwaitingReview() const;
  /// True if any listed job is queued/running/awaiting_review (keep polling).
  bool needsJobPolling() const;

public slots:
  void refreshJobs();

signals:
  void importRequested();
  void importPathsRequested(const QStringList &paths);
  void openExportFolder();
  void previewResult(const QString &path);
  void addResultToTimeline(const QString &path);
  void jobActivity(const QString &summary);
  void packReady(const QString &outputPath);
  void hydrateCaptions();
  void openInEditor(const QString &path, const QString &srtPath, const QString &jobId,
                    const QString &preset);
  void exportTimelineRequested();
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
  /// Copia el bed si toca y encola el preset. El chequeo de Whisper ya pasó.
  void enqueueSelectedPreset(const QString &preset);
  /// Bloquea el botón mientras el sondeo de sidecars viaja por el pool de I/O.
  void setProcessPending(bool pending);
  void updateEmptyState();
  QJsonArray selectedClipsJson() const;
  void applySpinToCurrent();
  void persistReview();
  void updateBedVisibility();

  QString activeJobId() const;

  bool m_processPending = false;
  QString m_assetId;
  QString m_activeJobId;
  QString m_reviewFingerprint;
  QString m_lastJobsJson;
  DropZoneWidget *m_dropZone = nullptr;
  QLabel *m_assetLabel = nullptr;
  QLabel *m_jobsEmpty = nullptr;
  QLabel *m_reviewEmpty = nullptr;
  QLabel *m_asrBanner = nullptr;
  QComboBox *m_preset = nullptr;
  QComboBox *m_language = nullptr;
  QCheckBox *m_useBed = nullptr;
  QLineEdit *m_bedMusic = nullptr;
  QWidget *m_bedBox = nullptr;
  SectionFrame *m_reviewSection = nullptr;
  QListWidget *m_jobs = nullptr;
  QListWidget *m_reviewClips = nullptr;
  JobCardWidget *m_jobCard = nullptr;
  QPushButton *m_processBtn = nullptr;
  QPushButton *m_cancelBtn = nullptr;
  QPushButton *m_retryBtn = nullptr;
  QPushButton *m_openEditorBtn = nullptr;
  QPushButton *m_exportCutBtn = nullptr;
  QPushButton *m_exportSelectedBtn = nullptr;
  QPushButton *m_keepBtn = nullptr;
  QPushButton *m_discardBtn = nullptr;
  QDoubleSpinBox *m_inSpin = nullptr;
  QDoubleSpinBox *m_outSpin = nullptr;
};
