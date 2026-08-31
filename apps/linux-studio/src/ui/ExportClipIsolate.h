#pragma once

#include <QFileInfo>
#include <QJsonArray>
#include <QJsonObject>
#include <QSet>
#include <QString>
#include <QVector>

/// Isolate one timeline clip (plus linked audio) into a snapshot the engine
/// can export as its own file. Pure JSON; no widgets.
namespace vs {

struct ClipExportSpec {
  QString clipId;
  QString title;
  QJsonObject json;
  bool audioOnly = false;
};

struct ClipExportCounts {
  int video = 0;
  int looseAudio = 0;
};

inline QString clipMediaPath(const QJsonObject &c) {
  const QString master = c.value(QStringLiteral("masterPath")).toString();
  if (!master.isEmpty())
    return master;
  return c.value(QStringLiteral("path")).toString();
}

inline double clipTimelineStart(const QJsonObject &c) {
  if (c.contains(QStringLiteral("timelineStart")))
    return c.value(QStringLiteral("timelineStart")).toDouble();
  return c.value(QStringLiteral("start")).toDouble();
}

inline QString clipLabel(const QJsonObject &c) {
  const QString label = c.value(QStringLiteral("label")).toString();
  if (!label.isEmpty())
    return label;
  const QString path = clipMediaPath(c);
  if (path.isEmpty())
    return c.value(QStringLiteral("id")).toString();
  return QFileInfo(path).fileName();
}

inline bool trackIsAudio(const QJsonArray &tracks, int trackId) {
  for (const QJsonValue &v : tracks) {
    const QJsonObject t = v.toObject();
    if (t.value(QStringLiteral("id")).toInt() != trackId)
      continue;
    const QString ty = t.value(QStringLiteral("type")).toString();
    if (ty == QLatin1String("audio"))
      return true;
    if (ty.isEmpty() && (trackId == 2 || trackId == 3))
      return true;
    return false;
  }
  return trackId == 2 || trackId == 3;
}

inline bool clipIsAudio(const QJsonObject &c, const QJsonArray &tracks) {
  const int track = c.value(QStringLiteral("track")).toInt(0);
  return trackIsAudio(tracks, track);
}

inline bool clipIsLinkedAudioPartner(const QJsonObject &c, const QJsonArray &clips,
                                     const QJsonArray &tracks) {
  if (!clipIsAudio(c, tracks))
    return false;
  const QString id = c.value(QStringLiteral("id")).toString();
  const QString linked = c.value(QStringLiteral("linkedId")).toString();
  for (const QJsonValue &v : clips) {
    const QJsonObject o = v.toObject();
    const QString oid = o.value(QStringLiteral("id")).toString();
    if (oid == id)
      continue;
    if (clipIsAudio(o, tracks))
      continue;
    if (clipMediaPath(o).isEmpty())
      continue;
    if ((!linked.isEmpty() && oid == linked) ||
        o.value(QStringLiteral("linkedId")).toString() == id)
      return true;
  }
  return false;
}

inline QJsonObject shiftClipToZero(QJsonObject c, double t0) {
  const double start = clipTimelineStart(c) - t0;
  c.insert(QStringLiteral("start"), start);
  c.insert(QStringLiteral("timelineStart"), start);
  c.remove(QStringLiteral("transition"));
  c.remove(QStringLiteral("transform"));
  return c;
}

inline QJsonArray isolateTracks(bool withAudio) {
  QJsonArray tracks;
  QJsonObject v;
  v.insert(QStringLiteral("id"), 0);
  v.insert(QStringLiteral("type"), QStringLiteral("video"));
  v.insert(QStringLiteral("muted"), false);
  v.insert(QStringLiteral("locked"), false);
  tracks.append(v);
  if (withAudio) {
    QJsonObject a;
    a.insert(QStringLiteral("id"), 2);
    a.insert(QStringLiteral("type"), QStringLiteral("audio"));
    a.insert(QStringLiteral("muted"), false);
    a.insert(QStringLiteral("locked"), false);
    tracks.append(a);
  }
  return tracks;
}

/// Snapshot with only `clipId` (and linked audio). Empty object if the clip
/// should not become its own file (no path, or audio already muxed with video).
inline QJsonObject isolateClipTimeline(QJsonObject root, const QString &clipId) {
  const QJsonArray clips = root.value(QStringLiteral("clips")).toArray();
  const QJsonArray tracks = root.value(QStringLiteral("tracks")).toArray();
  QJsonObject target;
  for (const QJsonValue &v : clips) {
    const QJsonObject c = v.toObject();
    if (c.value(QStringLiteral("id")).toString() == clipId) {
      target = c;
      break;
    }
  }
  if (target.isEmpty() || clipMediaPath(target).isEmpty())
    return {};
  if (clipIsLinkedAudioPartner(target, clips, tracks))
    return {};

  const double t0 = clipTimelineStart(target);
  QJsonArray outClips;
  const bool audioOnly = clipIsAudio(target, tracks);

  if (audioOnly) {
    QJsonObject a = shiftClipToZero(target, t0);
    a.insert(QStringLiteral("track"), 2);
    outClips.append(a);
  } else {
    QJsonObject video = shiftClipToZero(target, t0);
    video.insert(QStringLiteral("track"), 0);
    outClips.append(video);
    const QString linked = target.value(QStringLiteral("linkedId")).toString();
    QSet<QString> added;
    added.insert(clipId);
    auto maybeAddAudio = [&](const QJsonObject &c) {
      const QString id = c.value(QStringLiteral("id")).toString();
      if (added.contains(id) || clipMediaPath(c).isEmpty())
        return;
      if (!clipIsAudio(c, tracks))
        return;
      QJsonObject a = shiftClipToZero(c, t0);
      a.insert(QStringLiteral("track"), 2);
      outClips.append(a);
      added.insert(id);
    };
    for (const QJsonValue &v : clips) {
      const QJsonObject c = v.toObject();
      const QString id = c.value(QStringLiteral("id")).toString();
      if (!linked.isEmpty() && id == linked)
        maybeAddAudio(c);
      if (c.value(QStringLiteral("linkedId")).toString() == clipId)
        maybeAddAudio(c);
    }
  }

  root.insert(QStringLiteral("clips"), outClips);
  root.insert(QStringLiteral("canvas"), QJsonArray());
  root.insert(QStringLiteral("tracks"), isolateTracks(!audioOnly || outClips.size() > 1));
  if (audioOnly) {
    QJsonArray audioTracks;
    QJsonObject a;
    a.insert(QStringLiteral("id"), 2);
    a.insert(QStringLiteral("type"), QStringLiteral("audio"));
    a.insert(QStringLiteral("muted"), false);
    a.insert(QStringLiteral("locked"), false);
    audioTracks.append(a);
    root.insert(QStringLiteral("tracks"), audioTracks);
    QJsonObject exp = root.value(QStringLiteral("export")).toObject();
    exp.insert(QStringLiteral("audioOnly"), true);
    root.insert(QStringLiteral("export"), exp);
  }
  return root;
}

inline QVector<ClipExportSpec> clipExportJobs(const QJsonObject &root) {
  QVector<ClipExportSpec> out;
  const QJsonArray clips = root.value(QStringLiteral("clips")).toArray();
  for (const QJsonValue &v : clips) {
    const QJsonObject c = v.toObject();
    const QString id = c.value(QStringLiteral("id")).toString();
    if (id.isEmpty())
      continue;
    const QJsonObject isolated = isolateClipTimeline(root, id);
    if (isolated.isEmpty())
      continue;
    ClipExportSpec spec;
    spec.clipId = id;
    spec.title = clipLabel(c);
    spec.json = isolated;
    spec.audioOnly = isolated.value(QStringLiteral("export"))
                         .toObject()
                         .value(QStringLiteral("audioOnly"))
                         .toBool();
    out.push_back(spec);
  }
  return out;
}

inline ClipExportCounts clipExportCounts(const QJsonObject &root) {
  ClipExportCounts n;
  for (const ClipExportSpec &s : clipExportJobs(root)) {
    if (s.audioOnly)
      ++n.looseAudio;
    else
      ++n.video;
  }
  return n;
}

} // namespace vs
