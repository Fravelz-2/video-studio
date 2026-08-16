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

signals:
  void openProjectRequested(const QString &name);
  void newFromTemplate(const QString &tmpl);

private:
  QLineEdit *m_name = nullptr;
  QListWidget *m_templates = nullptr;
};
