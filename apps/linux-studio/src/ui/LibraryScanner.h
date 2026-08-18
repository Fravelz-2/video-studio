#pragma once

#include <QString>
#include <QVector>

struct LibraryItem {
  QString relPath;
  QString absolutePath;
  QString name;
  QString category;
  QString subcategory;
  QString kind;
  qint64 bytes = 0;
};

struct LibrarySection {
  QString id;
  QString label;
  QString category;
};

struct LibraryScanResult {
  QString root;
  QVector<LibrarySection> sections;
  QVector<LibraryItem> items;
  QString tip;
};

class LibraryScanner {
public:
  static QString resourcesRoot();
  static QString userMediaRoot();
  static LibraryScanResult scan();
  static QVector<LibraryItem> scanUserMedia();
  static QString kindFromExtension(const QString &ext);
  static QString kindLabel(const QString &kind);
  static QString formatBytes(qint64 bytes);
};
