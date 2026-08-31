#include "ui/ExportClipIsolate.h"

#include <QJsonArray>
#include <QJsonObject>
#include <cstdio>

static int g_fails = 0;

static void expect(bool cond, const char *msg) {
  if (cond)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static QJsonObject clip(const char *id, const char *label, int track, double start,
                        const char *path, const char *linked = "") {
  QJsonObject o;
  o.insert(QStringLiteral("id"), QString::fromUtf8(id));
  o.insert(QStringLiteral("label"), QString::fromUtf8(label));
  o.insert(QStringLiteral("track"), track);
  o.insert(QStringLiteral("start"), start);
  o.insert(QStringLiteral("timelineStart"), start);
  o.insert(QStringLiteral("duration"), 4.0);
  o.insert(QStringLiteral("path"), QString::fromUtf8(path));
  o.insert(QStringLiteral("masterPath"), QString::fromUtf8(path));
  if (linked && linked[0])
    o.insert(QStringLiteral("linkedId"), QString::fromUtf8(linked));
  return o;
}

static QJsonArray avTracks() {
  QJsonArray t;
  QJsonObject v;
  v.insert(QStringLiteral("id"), 0);
  v.insert(QStringLiteral("type"), QStringLiteral("video"));
  t.append(v);
  QJsonObject v2;
  v2.insert(QStringLiteral("id"), 3);
  v2.insert(QStringLiteral("type"), QStringLiteral("video"));
  t.append(v2);
  QJsonObject a;
  a.insert(QStringLiteral("id"), 2);
  a.insert(QStringLiteral("type"), QStringLiteral("audio"));
  t.append(a);
  QJsonObject a2;
  a2.insert(QStringLiteral("id"), 4);
  a2.insert(QStringLiteral("type"), QStringLiteral("audio"));
  t.append(a2);
  return t;
}

static QJsonObject sampleRoot() {
  QJsonObject root;
  QJsonArray clips;
  QJsonObject video = clip("v1", "video3.mp4", 0, 5.0, "/m/video3.mp4", "a1");
  QJsonObject xf;
  xf.insert(QStringLiteral("x"), 0.2);
  xf.insert(QStringLiteral("y"), 0.2);
  xf.insert(QStringLiteral("w"), 0.4);
  xf.insert(QStringLiteral("h"), 0.4);
  video.insert(QStringLiteral("transform"), xf);
  QJsonObject tr;
  tr.insert(QStringLiteral("id"), QStringLiteral("fade"));
  tr.insert(QStringLiteral("duration"), 0.4);
  video.insert(QStringLiteral("transition"), tr);
  clips.append(video);
  clips.append(clip("a1", "video3.mp4 (audio)", 2, 5.0, "/m/video3.mp4", "v1"));
  clips.append(clip("a2", "bed.mp3", 4, 1.0, "/m/bed.mp3"));
  QJsonObject pip = clip("v2", "overlay.mp4", 3, 8.0, "/m/overlay.mp4");
  QJsonObject pipXf;
  pipXf.insert(QStringLiteral("x"), 0.6);
  pipXf.insert(QStringLiteral("w"), 0.3);
  pip.insert(QStringLiteral("transform"), pipXf);
  clips.append(pip);
  root.insert(QStringLiteral("clips"), clips);
  root.insert(QStringLiteral("tracks"), avTracks());
  QJsonArray canvas;
  QJsonObject title;
  title.insert(QStringLiteral("kind"), QStringLiteral("text"));
  title.insert(QStringLiteral("text"), QStringLiteral("Hola"));
  canvas.append(title);
  root.insert(QStringLiteral("canvas"), canvas);
  return root;
}

static void testAvPairOneJob() {
  const QVector<vs::ClipExportSpec> jobs = vs::clipExportJobs(sampleRoot());
  expect(jobs.size() == 3, "par A/V + audio suelto + overlay");
  expect(jobs[0].clipId == QLatin1String("v1"), "primero el video");
  expect(!jobs[0].audioOnly, "video no es audioOnly");
  const QJsonArray clips = jobs[0].json.value(QStringLiteral("clips")).toArray();
  expect(clips.size() == 2, "video + audio vinculado en el snapshot");
  expect(clips[0].toObject().value(QStringLiteral("track")).toInt() == 0, "video en pista 0");
  expect(clips[1].toObject().value(QStringLiteral("track")).toInt() == 2, "audio en pista 2");
  expect(clips[0].toObject().value(QStringLiteral("start")).toDouble() == 0.0,
         "start normalizado a 0");
  expect(clips[1].toObject().value(QStringLiteral("timelineStart")).toDouble() == 0.0,
         "audio tambien a 0");
  expect(!clips[0].toObject().contains(QStringLiteral("transform")), "transform identidad");
  expect(!clips[0].toObject().contains(QStringLiteral("transition")), "sin xfade a vecinos");
  expect(jobs[0].json.value(QStringLiteral("canvas")).toArray().isEmpty(), "canvas vacio");
}

static void testLinkedAudioSkipped() {
  const QVector<vs::ClipExportSpec> jobs = vs::clipExportJobs(sampleRoot());
  for (const vs::ClipExportSpec &s : jobs)
    expect(s.clipId != QLatin1String("a1"), "audio vinculado no es un job");
  expect(vs::isolateClipTimeline(sampleRoot(), QStringLiteral("a1")).isEmpty(),
         "isolate del partner vinculado da vacio");
}

static void testLooseAudioM4a() {
  const QVector<vs::ClipExportSpec> jobs = vs::clipExportJobs(sampleRoot());
  bool found = false;
  for (const vs::ClipExportSpec &s : jobs) {
    if (s.clipId != QLatin1String("a2"))
      continue;
    found = true;
    expect(s.audioOnly, "audio suelto es audioOnly");
    expect(s.title == QLatin1String("bed.mp3"), "titulo del audio suelto");
    const QJsonArray clips = s.json.value(QStringLiteral("clips")).toArray();
    expect(clips.size() == 1, "solo el clip de audio");
    expect(clips[0].toObject().value(QStringLiteral("start")).toDouble() == 0.0,
           "audio suelto start 0");
    expect(s.json.value(QStringLiteral("export"))
               .toObject()
               .value(QStringLiteral("audioOnly"))
               .toBool(),
           "flag audioOnly en export");
  }
  expect(found, "hay job para el audio suelto");
}

static void testOverlayFullFrame() {
  const QVector<vs::ClipExportSpec> jobs = vs::clipExportJobs(sampleRoot());
  bool found = false;
  for (const vs::ClipExportSpec &s : jobs) {
    if (s.clipId != QLatin1String("v2"))
      continue;
    found = true;
    const QJsonObject c = s.json.value(QStringLiteral("clips")).toArray()[0].toObject();
    expect(c.value(QStringLiteral("track")).toInt() == 0, "+V pasa a pista 0");
    expect(!c.contains(QStringLiteral("transform")), "+V sin PiP");
    expect(c.value(QStringLiteral("start")).toDouble() == 0.0, "overlay start 0");
  }
  expect(found, "hay job para overlay");
}

static void testCounts() {
  const vs::ClipExportCounts n = vs::clipExportCounts(sampleRoot());
  expect(n.video == 2, "dos videos exportables");
  expect(n.looseAudio == 1, "un audio suelto");
}

static void testNoPathSkipped() {
  QJsonObject root = sampleRoot();
  QJsonArray clips = root.value(QStringLiteral("clips")).toArray();
  QJsonObject ghost;
  ghost.insert(QStringLiteral("id"), QStringLiteral("ghost"));
  ghost.insert(QStringLiteral("track"), 0);
  ghost.insert(QStringLiteral("start"), 0.0);
  clips.append(ghost);
  root.insert(QStringLiteral("clips"), clips);
  const QVector<vs::ClipExportSpec> jobs = vs::clipExportJobs(root);
  for (const vs::ClipExportSpec &s : jobs)
    expect(s.clipId != QLatin1String("ghost"), "sin path no hay job");
}

int main() {
  testAvPairOneJob();
  testLinkedAudioSkipped();
  testLooseAudioM4a();
  testOverlayFullFrame();
  testCounts();
  testNoPathSkipped();
  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok export_clip_isolate_test\n");
  return 0;
}
