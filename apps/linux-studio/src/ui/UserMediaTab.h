#pragma once

#include "ui/LibraryScanner.h"

#include <QWidget>

class QLabel;
class QScrollArea;
class QVBoxLayout;

class UserMediaTab : public QWidget {
  Q_OBJECT
public:
  explicit UserMediaTab(QWidget *parent = nullptr);
  void reload();

signals:
  void importRequested(const QString &absolutePath);

private:
  void rebuild();
  void applyScan(quint64 gen, const QVector<LibraryItem> &items, const QString &root);

  QLabel *m_source = nullptr;
  QLabel *m_tip = nullptr;
  QWidget *m_body = nullptr;
  QVBoxLayout *m_bodyLay = nullptr;
  quint64 m_scanGen = 0;
};
