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
