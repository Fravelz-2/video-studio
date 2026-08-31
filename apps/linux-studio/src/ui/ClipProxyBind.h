#pragma once

#include "ui/EngineJson.h"
#include "ui/TimelineTypes.h"

#include <QVector>

namespace vs::timeline {

/// Asset whose master/path/proxy matches the clip. Null if the clip is not in the catalog.
inline const vs::engine::Asset *assetForClip(const TimelineClip &clip,
                                             const QVector<vs::engine::Asset> &assets) {
  if (const vs::engine::Asset *byMaster = vs::engine::findByPath(assets, clip.masterPath))
    return byMaster;
  return vs::engine::findByPath(assets, clip.path);
}

/// True if the clip plays this asset (master, proxy, catalog path, or original source).
inline bool clipUsesAsset(const TimelineClip &clip, const vs::engine::Asset &asset) {
  if (asset.matchesPath(clip.path) || asset.matchesPath(clip.masterPath))
    return true;
  if (asset.sourcePath.isEmpty())
    return false;
  return clip.path == asset.sourcePath || clip.masterPath == asset.sourcePath;
}

/// Clips that do not play any of `assets`. Used when a library asset is deleted.
inline QVector<TimelineClip> withoutClipsForAssets(const QVector<TimelineClip> &clips,
                                                   const QVector<vs::engine::Asset> &assets) {
  if (assets.isEmpty())
    return clips;
  QVector<TimelineClip> out;
  out.reserve(clips.size());
  for (const TimelineClip &clip : clips) {
    bool used = false;
    for (const vs::engine::Asset &asset : assets) {
      if (clipUsesAsset(clip, asset)) {
        used = true;
        break;
      }
    }
    if (!used)
      out.push_back(clip);
  }
  return out;
}

/// Point `clip.path` at the catalog proxy when one is recorded. Does not touch disk.
/// Empty `proxyPath` never binds (same rule as `Asset::matchesPath`).
inline bool bindClipToProxy(TimelineClip &clip, const QVector<vs::engine::Asset> &assets) {
  const vs::engine::Asset *asset = assetForClip(clip, assets);
  if (!asset || !asset->hasProxy())
    return false;
  if (clip.path == asset->proxyPath)
    return false;
  if (clip.masterPath.isEmpty())
    clip.masterPath = asset->masterPath;
  clip.path = asset->proxyPath;
  return true;
}

/// Returns how many clips had `path` rewritten to a proxy.
inline int bindClipsToProxies(QVector<TimelineClip> &clips,
                              const QVector<vs::engine::Asset> &assets) {
  int changed = 0;
  for (TimelineClip &clip : clips) {
    if (bindClipToProxy(clip, assets))
      ++changed;
  }
  return changed;
}

} // namespace vs::timeline
