#pragma once

#include <QDialog>
#include <QString>

class QLineEdit;
class QListWidget;
class QTabWidget;
class QDialogButtonBox;

class ProjectsDialog : public QDialog {
  Q_OBJECT
public:
  explicit ProjectsDialog(QWidget *parent = nullptr);
  QString selectedTemplate() const;
  QString openedProjectId() const;
  bool isOpenExisting() const;
  void setInitialTab(int index);

private:
  void acceptOpen();
  void acceptNew();
  void syncOkLabel();

  QLineEdit *m_name = nullptr;
  QListWidget *m_existing = nullptr;
  QTabWidget *m_tabs = nullptr;
  QDialogButtonBox *m_box = nullptr;
  QString m_openExistingId;
  QString m_openExistingName;
};
