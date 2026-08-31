#pragma once

#include <QHash>
#include <QJsonArray>
#include <QJsonObject>
#include <QSet>
#include <QString>
#include <QStringList>
#include <QVector>

namespace vs::media {

struct Folder {
  QString id;
  QString name;
  QString parentId;
};

struct LibraryOrg {
  QVector<Folder> folders;
  QHash<QString, QString> placements;
  QSet<QString> collapsed;
};

struct CreateFolderResult {
  bool ok = false;
  Folder folder;
};

enum class DeleteFolderMode { KeepMedia, PurgeMedia };

struct DeleteFolderResult {
  bool ok = false;
  QStringList removedFolderIds;
  QStringList purgedAssetIds;
};

inline const Folder *folderById(const LibraryOrg &org, const QString &id) {
  if (id.isEmpty())
    return nullptr;
  for (const Folder &f : org.folders) {
    if (f.id == id)
      return &f;
  }
  return nullptr;
}

inline Folder *folderById(LibraryOrg &org, const QString &id) {
  if (id.isEmpty())
    return nullptr;
  for (Folder &f : org.folders) {
    if (f.id == id)
      return &f;
  }
  return nullptr;
}

inline QString folderOf(const LibraryOrg &org, const QString &assetId) {
  return org.placements.value(assetId);
}

inline QVector<Folder> childFolders(const LibraryOrg &org, const QString &parentId) {
  QVector<Folder> out;
  for (const Folder &f : org.folders) {
    if (f.parentId == parentId)
      out.push_back(f);
  }
  return out;
}

inline bool wouldCycle(const LibraryOrg &org, const QString &folderId, const QString &newParentId) {
  if (folderId.isEmpty())
    return true;
  if (newParentId.isEmpty())
    return false;
  if (newParentId == folderId)
    return true;
  QString walk = newParentId;
  QSet<QString> seen;
  while (!walk.isEmpty()) {
    if (walk == folderId)
      return true;
    if (seen.contains(walk))
      return true;
    seen.insert(walk);
    const Folder *f = folderById(org, walk);
    if (!f)
      return true;
    walk = f->parentId;
  }
  return false;
}

inline CreateFolderResult createFolder(LibraryOrg &org, const QString &name,
                                       const QString &parentId, const QString &id) {
  CreateFolderResult r;
  const QString trimmed = name.trimmed();
  if (trimmed.isEmpty() || id.isEmpty())
    return r;
  if (folderById(org, id))
    return r;
  if (!parentId.isEmpty() && !folderById(org, parentId))
    return r;
  Folder f;
  f.id = id;
  f.name = trimmed;
  f.parentId = parentId;
  org.folders.push_back(f);
  r.ok = true;
  r.folder = f;
  return r;
}

inline bool renameFolder(LibraryOrg &org, const QString &id, const QString &name) {
  Folder *f = folderById(org, id);
  if (!f)
    return false;
  const QString trimmed = name.trimmed();
  if (trimmed.isEmpty())
    return false;
  f->name = trimmed;
  return true;
}

inline bool moveFolder(LibraryOrg &org, const QString &id, const QString &newParentId) {
  if (wouldCycle(org, id, newParentId))
    return false;
  if (!newParentId.isEmpty() && !folderById(org, newParentId))
    return false;
  Folder *f = folderById(org, id);
  if (!f)
    return false;
  f->parentId = newParentId;
  return true;
}

inline bool setCollapsed(LibraryOrg &org, const QString &id, bool collapsed) {
  if (!folderById(org, id))
    return false;
  if (collapsed)
    org.collapsed.insert(id);
  else
    org.collapsed.remove(id);
  return true;
}

inline bool placeAsset(LibraryOrg &org, const QString &assetId, const QString &folderId) {
  if (assetId.isEmpty())
    return false;
  if (folderId.isEmpty()) {
    org.placements.remove(assetId);
    return true;
  }
  if (!folderById(org, folderId))
    return false;
  org.placements.insert(assetId, folderId);
  return true;
}

inline QStringList assetIdsInFolder(const LibraryOrg &org, const QString &folderId,
                                    const QStringList &allAssetIds) {
  QStringList out;
  for (const QString &id : allAssetIds) {
    const QString fid = folderOf(org, id);
    if (fid == folderId)
      out << id;
  }
  return out;
}

inline QStringList descendantFolderIds(const LibraryOrg &org, const QString &id, bool includeSelf) {
  QStringList out;
  if (includeSelf && folderById(org, id))
    out << id;
  QStringList stack = {id};
  QSet<QString> seen;
  seen.insert(id);
  while (!stack.isEmpty()) {
    const QString cur = stack.takeLast();
    for (const Folder &child : childFolders(org, cur)) {
      if (seen.contains(child.id))
        continue;
      seen.insert(child.id);
      out << child.id;
      stack << child.id;
    }
  }
  return out;
}

inline DeleteFolderResult deleteFolder(LibraryOrg &org, const QString &id, DeleteFolderMode mode) {
  DeleteFolderResult r;
  const Folder *target = folderById(org, id);
  if (!target)
    return r;
  const QString parentId = target->parentId;

  if (mode == DeleteFolderMode::KeepMedia) {
    for (Folder &f : org.folders) {
      if (f.parentId == id)
        f.parentId = parentId;
    }
    QHash<QString, QString> next;
    for (auto it = org.placements.begin(); it != org.placements.end(); ++it) {
      if (it.value() == id) {
        if (!parentId.isEmpty())
          next.insert(it.key(), parentId);
      } else {
        next.insert(it.key(), it.value());
      }
    }
    org.placements = next;
    r.removedFolderIds << id;
    QVector<Folder> kept;
    kept.reserve(org.folders.size());
    for (const Folder &f : org.folders) {
      if (f.id != id)
        kept.push_back(f);
    }
    org.folders = kept;
    org.collapsed.remove(id);
    r.ok = true;
    return r;
  }

  const QStringList gone = descendantFolderIds(org, id, true);
  const QSet<QString> goneSet(gone.begin(), gone.end());
  QStringList purged;
  QHash<QString, QString> next;
  for (auto it = org.placements.begin(); it != org.placements.end(); ++it) {
    if (goneSet.contains(it.value()))
      purged << it.key();
    else
      next.insert(it.key(), it.value());
  }
  org.placements = next;
  QVector<Folder> kept;
  for (const Folder &f : org.folders) {
    if (!goneSet.contains(f.id))
      kept.push_back(f);
    else
      org.collapsed.remove(f.id);
  }
  org.folders = kept;
  r.ok = true;
  r.removedFolderIds = gone;
  r.purgedAssetIds = purged;
  return r;
}

inline bool folderVisible(const LibraryOrg &org, const QString &folderId, const QString &query,
                          const QHash<QString, QString> &assetNames) {
  if (!folderById(org, folderId))
    return false;
  const QString q = query.trimmed().toLower();
  if (q.isEmpty())
    return true;
  const Folder *self = folderById(org, folderId);
  if (self && self->name.toLower().contains(q))
    return true;
  for (auto it = org.placements.begin(); it != org.placements.end(); ++it) {
    if (it.value() != folderId)
      continue;
    if (assetNames.value(it.key()).toLower().contains(q))
      return true;
  }
  for (const Folder &child : childFolders(org, folderId)) {
    if (folderVisible(org, child.id, query, assetNames))
      return true;
  }
  return false;
}

inline QString suggestedFolderName(const LibraryOrg &org, const QString &parentId) {
  int maxN = 0;
  bool any = false;
  const QString prefix = QStringLiteral("Carpeta ");
  for (const Folder &f : childFolders(org, parentId)) {
    if (!f.name.startsWith(prefix))
      continue;
    bool ok = false;
    const int n = f.name.mid(prefix.size()).toInt(&ok);
    if (!ok || n <= 0)
      continue;
    any = true;
    if (n > maxN)
      maxN = n;
  }
  return prefix + QString::number(any ? maxN + 1 : 1);
}

/// `dropUnknownAssets`: when false, keep placements for ids not in
/// `knownAssetIds` (catalog not listed yet). When true, drop them.
inline void sanitize(LibraryOrg &org, const QStringList &knownAssetIds,
                     bool dropUnknownAssets = true) {
  const QSet<QString> known(knownAssetIds.begin(), knownAssetIds.end());
  QSet<QString> folderIds;
  for (const Folder &f : org.folders) {
    if (!f.id.isEmpty())
      folderIds.insert(f.id);
  }
  QVector<Folder> folders;
  QSet<QString> seen;
  for (Folder f : org.folders) {
    if (f.id.isEmpty() || seen.contains(f.id))
      continue;
    seen.insert(f.id);
    if (!f.parentId.isEmpty() && !folderIds.contains(f.parentId))
      f.parentId.clear();
    folders.push_back(f);
  }
  org.folders = folders;
  folderIds.clear();
  for (const Folder &f : org.folders)
    folderIds.insert(f.id);

  QHash<QString, QString> next;
  for (auto it = org.placements.begin(); it != org.placements.end(); ++it) {
    if (dropUnknownAssets && !known.contains(it.key()))
      continue;
    if (it.value().isEmpty() || !folderIds.contains(it.value()))
      continue;
    next.insert(it.key(), it.value());
  }
  org.placements = next;

  QSet<QString> collapsed;
  for (const QString &id : org.collapsed) {
    if (folderIds.contains(id))
      collapsed.insert(id);
  }
  org.collapsed = collapsed;
}

inline QJsonObject toJson(const LibraryOrg &org) {
  QJsonObject o;
  QJsonArray folders;
  for (const Folder &f : org.folders) {
    QJsonObject fo;
    fo.insert(QStringLiteral("id"), f.id);
    fo.insert(QStringLiteral("name"), f.name);
    if (!f.parentId.isEmpty())
      fo.insert(QStringLiteral("parentId"), f.parentId);
    folders.append(fo);
  }
  o.insert(QStringLiteral("folders"), folders);
  QJsonObject placements;
  for (auto it = org.placements.begin(); it != org.placements.end(); ++it)
    placements.insert(it.key(), it.value());
  o.insert(QStringLiteral("placements"), placements);
  QJsonArray collapsed;
  for (const QString &id : org.collapsed)
    collapsed.append(id);
  o.insert(QStringLiteral("collapsed"), collapsed);
  return o;
}

inline LibraryOrg fromJson(const QJsonObject &o) {
  LibraryOrg org;
  if (o.isEmpty())
    return org;
  for (const QJsonValue &v : o.value(QStringLiteral("folders")).toArray()) {
    const QJsonObject fo = v.toObject();
    Folder f;
    f.id = fo.value(QStringLiteral("id")).toString();
    f.name = fo.value(QStringLiteral("name")).toString();
    f.parentId = fo.value(QStringLiteral("parentId")).toString();
    if (f.id.isEmpty() || f.name.trimmed().isEmpty())
      continue;
    f.name = f.name.trimmed();
    org.folders.push_back(f);
  }
  const QJsonObject placements = o.value(QStringLiteral("placements")).toObject();
  for (auto it = placements.begin(); it != placements.end(); ++it) {
    const QString fid = it.value().toString();
    if (it.key().isEmpty() || fid.isEmpty())
      continue;
    org.placements.insert(it.key(), fid);
  }
  for (const QJsonValue &v : o.value(QStringLiteral("collapsed")).toArray()) {
    const QString id = v.toString();
    if (!id.isEmpty())
      org.collapsed.insert(id);
  }
  return org;
}

inline bool isEmpty(const LibraryOrg &org) {
  return org.folders.isEmpty() && org.placements.isEmpty() && org.collapsed.isEmpty();
}

} // namespace vs::media
