#pragma once

#include "ui/LibraryScanner.h"

#include <QWidget>

class QLineEdit;
class QLabel;
class QScrollArea;
class QVBoxLayout;

class ResourcesTab : public QWidget {
  Q_OBJECT
public:
  explicit ResourcesTab(QWidget *parent = nullptr);
  void setSearchQuery(const QString &query);
  void reload();

signals:
  void importRequested(const QString &absolutePath);

private:
  void rebuild();
  void applyScan(quint64 gen, const LibraryScanResult &scan);

  QLineEdit *m_search = nullptr;
  QLabel *m_source = nullptr;
  QLabel *m_tip = nullptr;
  QWidget *m_body = nullptr;
  QVBoxLayout *m_bodyLay = nullptr;
  QString m_query;
  quint64 m_scanGen = 0;
};
