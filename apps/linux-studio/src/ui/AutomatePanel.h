#pragma once

#include <QWidget>
#include <QString>

class QComboBox;
class QListWidget;
class QLineEdit;
class QPushButton;

class AutomatePanel : public QWidget {
  Q_OBJECT
public:
  explicit AutomatePanel(QWidget *parent = nullptr);
  void setSelectedAssetId(const QString &assetId);

public slots:
  void refreshJobs();

private slots:
  void onEnqueue();
  void onCancel();

private:
  QString m_assetId;
  QComboBox *m_preset = nullptr;
  QLineEdit *m_language = nullptr;
  QListWidget *m_jobs = nullptr;
};
