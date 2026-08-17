#pragma once

#include <QDialog>
#include <QString>

class QLineEdit;
class QListWidget;

class ProjectsDialog : public QDialog {
  Q_OBJECT
public:
  explicit ProjectsDialog(QWidget *parent = nullptr);
  QString selectedTemplate() const;
  QString openedProjectId() const;
  bool isOpenExisting() const;

signals:
  void openProjectRequested(const QString &name);
  void newFromTemplate(const QString &tmpl);

private:
  QLineEdit *m_name = nullptr;
  QListWidget *m_templates = nullptr;
  QListWidget *m_existing = nullptr;
  QString m_openExistingId;
  QString m_openExistingName;
};
