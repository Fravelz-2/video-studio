#include "ui/LibraryScanner.h"

#include <QDir>
#include <QDirIterator>
#include <QFileInfo>
#include <QFrame>
#include <QHBoxLayout>
#include <QLabel>
#include <QLayout>
#include <QLayoutItem>
#include <QObject>
#include <QPushButton>
#include <QSet>
#include <QSettings>
#include <QStandardPaths>
#include <QVBoxLayout>
#include <QWidget>

namespace {

const struct {
  const char *ext;
  const char *kind;
} kMediaExt[] = {
    {".wav", "audio"}, {".mp3", "audio"},  {".m4a", "audio"},  {".aac", "audio"},
    {".mp4", "video"}, {".mov", "video"},  {".webm", "video"}, {".png", "image"},
    {".jpg", "image"}, {".jpeg", "image"}, {".webp", "image"},
};

const struct {
  const char *id;
  const char *label;
  const char *category;
} kSections[] = {
    {"audio", "Audio", "Efectos de Sonidos"},
    {"fondos", "Fondos", "Fondos"},
    {"overlays", "Overlays en disco", "Plantillas"},
    {"overlays", "Overlays en disco", "Overlays"},
    {"overlays", "Overlays en disco", "Superposiciones"},
    {"green", "Pantalla verde", "Pantalla verde"},
};

LibrarySection sectionForCategory(const QString &category) {
  for (const auto &s : kSections) {
    if (category == QLatin1String(s.category))
      return {QString::fromUtf8(s.id), QString::fromUtf8(s.label), QString::fromUtf8(s.category)};
  }
  return {QStringLiteral("otros"), category, category};
}

} // namespace

QString LibraryScanner::resourcesRoot() {
  const QByteArray env = qgetenv("RESOURCES_ROOT");
  if (!env.isEmpty()) {
    const QString raw = QString::fromUtf8(env).trimmed();
    if (QDir(raw).isAbsolute())
      return QDir(raw).absolutePath();
  }
  return QDir(QStandardPaths::writableLocation(QStandardPaths::HomeLocation))
      .filePath(QStringLiteral("Videos/recursos"));
}

QString LibraryScanner::userMediaRoot() {
  QSettings s;
  const QString configured = s.value(QStringLiteral("library/scanRoot")).toString().trimmed();
  if (!configured.isEmpty() && QDir(configured).exists())
    return QDir(configured).absolutePath();
  const QString movies = QStandardPaths::writableLocation(QStandardPaths::MoviesLocation);
  if (!movies.isEmpty() && QDir(movies).exists())
    return QDir(movies).absolutePath();
  return QDir(QStandardPaths::writableLocation(QStandardPaths::HomeLocation))
      .filePath(QStringLiteral("Videos"));
}

QVector<LibraryItem> LibraryScanner::scanUserMedia() {
  QVector<LibraryItem> out;
  const QString root = userMediaRoot();
  const QDir rootDir(root);
  if (!rootDir.exists())
    return out;

  QDirIterator it(root, QDir::Files, QDirIterator::Subdirectories);
  while (it.hasNext()) {
    const QString abs = it.next();
    const QFileInfo fi(abs);
    const QString kind =
        kindFromExtension(fi.suffix().isEmpty() ? QString() : QLatin1Char('.') + fi.suffix());
    if (kind != QLatin1String("video") && kind != QLatin1String("audio"))
      continue;
    if (abs.contains(QStringLiteral("/recursos/"), Qt::CaseInsensitive))
      continue;

    LibraryItem item;
    item.absolutePath = abs;
    item.relPath = rootDir.relativeFilePath(abs);
    item.name = fi.fileName();
    item.category = QStringLiteral("Biblioteca");
    item.kind = kind;
    item.bytes = fi.size();
    out.push_back(item);
    if (out.size() >= 200)
      break;
  }
  return out;
}

QString LibraryScanner::kindFromExtension(const QString &ext) {
  const QString lower = ext.toLower();
  for (const auto &e : kMediaExt) {
    if (lower == QLatin1String(e.ext))
      return QString::fromUtf8(e.kind);
  }
  return {};
}

QString LibraryScanner::kindLabel(const QString &kind) {
  if (kind == QLatin1String("audio"))
    return QStringLiteral("audio");
  if (kind == QLatin1String("image"))
    return QStringLiteral("imagen");
  if (kind == QLatin1String("video"))
    return QStringLiteral("vídeo");
  return kind;
}

QString LibraryScanner::formatBytes(qint64 bytes) {
  if (bytes < 1024)
    return QStringLiteral("%1 B").arg(bytes);
  if (bytes < 1024 * 1024)
    return QStringLiteral("%1 KB").arg(bytes / 1024);
  return QStringLiteral("%1 MB").arg(bytes / (1024.0 * 1024), 0, 'f', 1);
}

LibraryScanResult LibraryScanner::scan() {
  LibraryScanResult result;
  result.root = resourcesRoot();

  const QDir rootDir(result.root);
  if (!rootDir.exists()) {
    result.tip = QStringLiteral("Coloca archivos en %1\n\nCategorías: Efectos de Sonidos, Fondos, "
                                "Superposiciones, Pantalla verde")
                     .arg(result.root);
    return result;
  }

  QDirIterator it(result.root, QDir::Files, QDirIterator::Subdirectories);
  while (it.hasNext()) {
    const QString abs = it.next();
    const QFileInfo fi(abs);
    const QString kind =
        kindFromExtension(fi.suffix().isEmpty() ? QString() : QLatin1Char('.') + fi.suffix());
    if (kind.isEmpty())
      continue;

    const QString rel = rootDir.relativeFilePath(abs);
    const QStringList parts = rel.split(QLatin1Char('/'), Qt::SkipEmptyParts);
    if (parts.isEmpty())
      continue;

    LibraryItem item;
    item.absolutePath = abs;
    item.relPath = rel;
    item.name = fi.fileName();
    item.category = parts.first();
    item.subcategory = parts.size() >= 3 ? parts.at(1) : QString();
    item.kind = kind;
    item.bytes = fi.size();
    result.items.push_back(item);
  }

  QSet<QString> seenCategories;
  for (const LibraryItem &item : result.items) {
    if (seenCategories.contains(item.category))
      continue;
    seenCategories.insert(item.category);
    result.sections.push_back(sectionForCategory(item.category));
  }

  if (result.items.isEmpty()) {
    result.tip =
        QStringLiteral(
            "No hay medios en %1\n\nAñade vídeos, audio o imágenes en las carpetas de categoría.")
            .arg(result.root);
  }

  return result;
}

void LibraryScanner::clearLayout(QLayout *lay) {
  if (!lay)
    return;
  while (QLayoutItem *item = lay->takeAt(0)) {
    if (item->widget())
      item->widget()->deleteLater();
    delete item;
  }
}

QWidget *LibraryScanner::makeImportRow(QWidget *parent, const LibraryItem &item,
                                       const std::function<void(const QString &)> &onImport) {
  auto *row = new QFrame(parent);
  row->setObjectName(QStringLiteral("MediaAssetRow"));
  auto *rowLay = new QHBoxLayout(row);
  rowLay->setContentsMargins(8, 6, 8, 6);
  rowLay->setSpacing(8);

  auto *info = new QVBoxLayout;
  info->setSpacing(2);
  auto *name = new QLabel(item.name, row);
  name->setObjectName(QStringLiteral("EmptyTitle"));
  auto *meta =
      new QLabel(QStringLiteral("%1 · %2").arg(kindLabel(item.kind), formatBytes(item.bytes)), row);
  meta->setObjectName(QStringLiteral("MutedLabel"));
  info->addWidget(name);
  info->addWidget(meta);

  auto *btn = new QPushButton(QStringLiteral("Importar"), row);
  btn->setObjectName(QStringLiteral("AccentButton"));
  const QString path = item.absolutePath;
  QObject::connect(btn, &QPushButton::clicked, parent, [onImport, path] { onImport(path); });

  rowLay->addLayout(info, 1);
  rowLay->addWidget(btn);
  return row;
}
