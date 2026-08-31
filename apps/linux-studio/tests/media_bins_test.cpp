#include "ui/MediaBins.h"

#include <cstdio>

static int g_fails = 0;

static void expect(bool ok, const char *msg) {
  if (ok)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static void expectStr(const QString &got, const QString &want, const char *msg) {
  if (got == want)
    return;
  std::fprintf(stderr, "FAIL %s (got \"%s\" want \"%s\")\n", msg, qUtf8Printable(got),
               qUtf8Printable(want));
  ++g_fails;
}

static void expectInt(int got, int want, const char *msg) {
  if (got == want)
    return;
  std::fprintf(stderr, "FAIL %s (got %d want %d)\n", msg, got, want);
  ++g_fails;
}

int main() {
  using namespace vs::media;

  LibraryOrg org;
  const auto root =
      createFolder(org, QStringLiteral("Entrevistas"), QString(), QStringLiteral("f-root"));
  expect(root.ok, "create root folder");
  expectStr(root.folder.id, QStringLiteral("f-root"), "root id");
  expectStr(root.folder.name, QStringLiteral("Entrevistas"), "root name");
  expect(root.folder.parentId.isEmpty(), "root has empty parent");

  const auto nested = createFolder(org, QStringLiteral("  Día 1  "), QStringLiteral("f-root"),
                                   QStringLiteral("f-day"));
  expect(nested.ok, "create nested folder");
  expectStr(nested.folder.name, QStringLiteral("Día 1"), "trims folder name");
  expectStr(nested.folder.parentId, QStringLiteral("f-root"), "nested parent");

  expect(!createFolder(org, QStringLiteral("   "), QString(), QStringLiteral("f-empty")).ok,
         "rejects blank name");
  expect(!createFolder(org, QStringLiteral("Otra"), QStringLiteral("missing"),
                       QStringLiteral("f-orphan"))
              .ok,
         "rejects missing parent");
  expect(!createFolder(org, QStringLiteral("Dup"), QString(), QStringLiteral("f-root")).ok,
         "rejects duplicate id");

  expectInt(childFolders(org, QString()).size(), 1, "one root child");
  expectInt(childFolders(org, QStringLiteral("f-root")).size(), 1, "one nested child");
  expectStr(suggestedFolderName(org, QString()), QStringLiteral("Carpeta 1"),
            "first suggested name at root");

  expect(placeAsset(org, QStringLiteral("a1"), QStringLiteral("f-day")), "place a1 in day");
  expect(placeAsset(org, QStringLiteral("a2"), QStringLiteral("f-root")),
         "place a2 in root folder");
  expect(placeAsset(org, QStringLiteral("a3"), QString()), "ungroup a3");
  expectStr(folderOf(org, QStringLiteral("a1")), QStringLiteral("f-day"), "a1 folder");
  expect(folderOf(org, QStringLiteral("a3")).isEmpty(), "a3 ungrouped");

  const QStringList allIds{QStringLiteral("a1"), QStringLiteral("a2"), QStringLiteral("a3"),
                           QStringLiteral("a4")};
  expectInt(assetIdsInFolder(org, QStringLiteral("f-day"), allIds).size(), 1, "day has a1");
  expectInt(assetIdsInFolder(org, QString(), allIds).size(), 2, "root has a3 and a4");
  expect(assetIdsInFolder(org, QString(), allIds).contains(QStringLiteral("a4")),
         "unplaced asset sits at root");

  expect(wouldCycle(org, QStringLiteral("f-root"), QStringLiteral("f-day")),
         "cannot move parent into child");
  expect(wouldCycle(org, QStringLiteral("f-root"), QStringLiteral("f-root")),
         "cannot parent to self");
  expect(!moveFolder(org, QStringLiteral("f-root"), QStringLiteral("f-day")),
         "move into descendant rejected");
  expect(moveFolder(org, QStringLiteral("f-day"), QString()), "move nested to root");
  expect(folderById(org, QStringLiteral("f-day"))->parentId.isEmpty(), "day now at root");
  expect(moveFolder(org, QStringLiteral("f-day"), QStringLiteral("f-root")), "re-nest day");

  expect(renameFolder(org, QStringLiteral("f-day"), QStringLiteral("Martes")), "rename");
  expectStr(folderById(org, QStringLiteral("f-day"))->name, QStringLiteral("Martes"),
            "renamed name");
  expect(!renameFolder(org, QStringLiteral("f-day"), QStringLiteral("  ")),
         "rename blank rejected");

  expect(setCollapsed(org, QStringLiteral("f-root"), true), "collapse");
  expect(org.collapsed.contains(QStringLiteral("f-root")), "collapsed set");

  QHash<QString, QString> names;
  names.insert(QStringLiteral("a1"), QStringLiteral("clip-lunes.mp4"));
  names.insert(QStringLiteral("a2"), QStringLiteral("intro.mp4"));
  names.insert(QStringLiteral("a3"), QStringLiteral("bed.mp3"));
  expect(folderVisible(org, QStringLiteral("f-day"), QStringLiteral("lunes"), names),
         "folder visible when asset matches");
  expect(folderVisible(org, QStringLiteral("f-root"), QStringLiteral("lunes"), names),
         "ancestor visible when descendant asset matches");
  expect(!folderVisible(org, QStringLiteral("f-day"), QStringLiteral("xyz"), names),
         "folder hidden without match");
  expect(folderVisible(org, QStringLiteral("f-root"), QStringLiteral("entrev"), names),
         "folder visible when own name matches");
  expect(folderVisible(org, QStringLiteral("f-root"), QString(), names),
         "empty query shows all folders");

  LibraryOrg keep = org;
  const DeleteFolderResult dropped =
      deleteFolder(keep, QStringLiteral("f-root"), DeleteFolderMode::KeepMedia);
  expect(dropped.ok, "delete keep ok");
  expect(dropped.purgedAssetIds.isEmpty(), "keep does not purge assets");
  expect(folderById(keep, QStringLiteral("f-root")) == nullptr, "root folder gone");
  expect(folderById(keep, QStringLiteral("f-day")) != nullptr, "child folder kept");
  expect(folderById(keep, QStringLiteral("f-day"))->parentId.isEmpty(), "child promoted to root");
  expectStr(folderOf(keep, QStringLiteral("a2")), QString(), "a2 ungrouped after keep-delete");
  expectStr(folderOf(keep, QStringLiteral("a1")), QStringLiteral("f-day"),
            "a1 stays in promoted child");

  LibraryOrg purge = org;
  const DeleteFolderResult wiped =
      deleteFolder(purge, QStringLiteral("f-root"), DeleteFolderMode::PurgeMedia);
  expect(wiped.ok, "delete purge ok");
  expect(folderById(purge, QStringLiteral("f-root")) == nullptr, "purged root gone");
  expect(folderById(purge, QStringLiteral("f-day")) == nullptr, "purged child gone");
  expect(wiped.purgedAssetIds.contains(QStringLiteral("a1")), "purge lists nested asset");
  expect(wiped.purgedAssetIds.contains(QStringLiteral("a2")), "purge lists direct asset");
  expect(!wiped.purgedAssetIds.contains(QStringLiteral("a3")), "ungrouped asset not purged");

  org.placements.insert(QStringLiteral("gone"), QStringLiteral("f-day"));
  org.placements.insert(QStringLiteral("a1"), QStringLiteral("missing-folder"));
  Folder dangling;
  dangling.id = QStringLiteral("f-dangling");
  dangling.name = QStringLiteral("Huérfana");
  dangling.parentId = QStringLiteral("nope");
  org.folders.push_back(dangling);
  org.collapsed.insert(QStringLiteral("missing"));
  sanitize(org, allIds);
  expect(!org.placements.contains(QStringLiteral("gone")), "drops placement of unknown asset");
  expect(folderOf(org, QStringLiteral("a1")).isEmpty(), "missing folder placement ungrouped");
  expect(folderById(org, QStringLiteral("f-dangling"))->parentId.isEmpty(),
         "dangling parent promoted to root");
  expect(!org.collapsed.contains(QStringLiteral("missing")), "drops collapsed of missing folder");

  LibraryOrg pending;
  expect(createFolder(pending, QStringLiteral("Takes"), QString(), QStringLiteral("f-takes")).ok,
         "pending folder");
  expect(placeAsset(pending, QStringLiteral("clip-1"), QStringLiteral("f-takes")),
         "pending placement");
  sanitize(pending, QStringList(), false);
  expectStr(folderOf(pending, QStringLiteral("clip-1")), QStringLiteral("f-takes"),
            "unlisted catalog keeps placements");
  sanitize(pending, QStringList(), true);
  expect(folderOf(pending, QStringLiteral("clip-1")).isEmpty(),
         "listed empty catalog drops placements");

  const QJsonObject json = toJson(org);
  const LibraryOrg round = fromJson(json);
  expectInt(round.folders.size(), org.folders.size(), "json folder count");
  expectStr(folderById(round, QStringLiteral("f-day"))->name,
            folderById(org, QStringLiteral("f-day"))->name, "json name round-trip");
  expectStr(folderOf(round, QStringLiteral("a2")), folderOf(org, QStringLiteral("a2")),
            "json placement round-trip");

  const LibraryOrg legacy = fromJson(QJsonObject());
  expect(legacy.folders.isEmpty() && legacy.placements.isEmpty(), "legacy empty library");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok media_bins_test\n");
  return 0;
}
