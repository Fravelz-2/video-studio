// Regresión de la Fase 1/2 del plan de mejoras: el autosave debe conservar
// exactamente los campos que la UI editaba sin marcar el proyecto como
// modificado (título en canvas, rango de exportación, SRT, volumen de voz) y
// el modo de preview, que antes no se serializaba.
#include "ui/ProjectSession.h"

#include <QDir>
#include <QFile>
#include <QJsonObject>
#include <QTemporaryDir>
#include <cmath>
#include <cstdio>

static int g_fails = 0;

static void expectTrue(bool v, const char *msg) {
  if (v)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static void expectNear(double got, double want, const char *msg) {
  if (std::fabs(got - want) < 1e-9)
    return;
  std::fprintf(stderr, "FAIL %s (got %.6f want %.6f)\n", msg, got, want);
  ++g_fails;
}

static void expectString(const QString &got, const QString &want, const char *msg) {
  if (got == want)
    return;
  std::fprintf(stderr, "FAIL %s (got \"%s\" want \"%s\")\n", msg, qUtf8Printable(got),
               qUtf8Printable(want));
  ++g_fails;
}

static ProjectDocument sampleDoc() {
  ProjectDocument doc;

  TimelineClip clip;
  clip.id = QStringLiteral("c1");
  clip.label = QStringLiteral("toma 1");
  clip.path = QStringLiteral("/tmp/uno.mp4");
  clip.masterPath = QStringLiteral("/tmp/uno-master.mp4");
  clip.track = 0;
  clip.start = 2.5;
  clip.sourceIn = 1.25;
  clip.duration = 8.0;
  clip.mediaDuration = 30.0;
  doc.clips.push_back(clip);

  doc.tracks.push_back({0, QStringLiteral("video"), false, false});
  doc.tracks.push_back({2, QStringLiteral("audio"), true, true});

  TimelineMarker marker;
  marker.time = 4.0;
  marker.label = QStringLiteral("intro");
  doc.markers.push_back(marker);

  CanvasElement title;
  title.id = QStringLiteral("el_0");
  title.kind = QStringLiteral("text");
  title.text = QStringLiteral("Título movido");
  title.rect = QRectF(0.42, 0.11, 0.33, 0.09);
  title.style = QStringLiteral("box");
  title.fill = QStringLiteral("#ff8800");
  doc.canvas.push_back(title);

  doc.captions = QStringLiteral("1\n00:00:00,000 --> 00:00:02,000\nhola\n");
  doc.voiceMix = 73.0;
  doc.musicMix = 40.0;
  doc.workIn = 1.5;
  doc.workOut = 9.5;
  doc.minSpanSeconds = 12.0;
  doc.aspect = QStringLiteral("9:16");
  doc.titleAnimIn = true;
  doc.titleAnimOut = false;

  QJsonObject ui;
  ui.insert(QStringLiteral("previewSequence"), false);
  ui.insert(QStringLiteral("pps"), 55.0);
  doc.ui = ui;

  vs::media::createFolder(doc.library, QStringLiteral("Entrevistas"), QString(),
                          QStringLiteral("f1"));
  vs::media::placeAsset(doc.library, QStringLiteral("a1"), QStringLiteral("f1"));
  vs::media::setCollapsed(doc.library, QStringLiteral("f1"), true);

  return doc;
}

int main() {
  QTemporaryDir tmp;
  expectTrue(tmp.isValid(), "temp dir");
  if (!tmp.isValid())
    return 1;

  const QString root = tmp.path();
  const QString projectId = QStringLiteral("proj-abc_123");

  // Sin autosave escrito, leer no debe inventar contenido.
  expectTrue(ProjectSession::readAutosave(root, projectId).isEmpty(), "autosave ausente lee vacio");

  const QString json = ProjectSession::encode(sampleDoc());
  expectTrue(!ProjectSession::isEmpty(json), "encode produce json");
  expectTrue(json.contains(QStringLiteral("\"schemaVersion\":1")), "schemaVersion 1");
  const ProjectDocument legacy =
      ProjectSession::decode(QStringLiteral("{\"clips\":[],\"captions\":\"x\"}"));
  expectString(legacy.captions, QStringLiteral("x"), "legacy sin schemaVersion decodifica");
  expectTrue(ProjectSession::writeAutosave(root, projectId, json), "writeAutosave ok");

  const QString path = ProjectSession::autosavePath(root, projectId);
  expectTrue(QFile::exists(path), "autosave existe en disco");
  expectTrue(path.startsWith(QDir(root).filePath(QStringLiteral("autosave/"))),
             "autosave vive bajo dataRoot/autosave");

  const ProjectDocument back =
      ProjectSession::decode(ProjectSession::readAutosave(root, projectId));

  // Los cuatro campos que el dirty tracking roto podía perder.
  expectTrue(back.canvas.size() == 1, "canvas round-trip");
  if (back.canvas.size() == 1) {
    expectNear(back.canvas[0].rect.x(), 0.42, "canvas rect x (arrastre de titulo)");
    expectNear(back.canvas[0].rect.y(), 0.11, "canvas rect y (arrastre de titulo)");
    expectNear(back.canvas[0].rect.width(), 0.33, "canvas rect w");
    expectNear(back.canvas[0].rect.height(), 0.09, "canvas rect h");
    expectString(back.canvas[0].text, QStringLiteral("Título movido"), "canvas text");
    expectString(back.canvas[0].style, QStringLiteral("box"), "canvas style");
    expectString(back.canvas[0].fill, QStringLiteral("#ff8800"), "canvas fill");
  }
  expectNear(back.workIn, 1.5, "workArea in (rango de exportacion)");
  expectNear(back.workOut, 9.5, "workArea out (rango de exportacion)");
  expectString(back.captions, QStringLiteral("1\n00:00:00,000 --> 00:00:02,000\nhola\n"),
               "captions SRT");
  expectNear(back.voiceMix, 73.0, "voiceMix (volumen de voz)");
  expectNear(back.musicMix, 40.0, "musicMix (volumen de musica)");

  // Modo de preview: antes se perdia al reabrir el proyecto.
  expectTrue(back.library.folders.size() == 1, "library folders round-trip");
  expectString(back.library.folders.isEmpty() ? QString() : back.library.folders[0].name,
               QStringLiteral("Entrevistas"), "library folder name");
  expectString(vs::media::folderOf(back.library, QStringLiteral("a1")), QStringLiteral("f1"),
               "library placement");
  expectTrue(back.library.collapsed.contains(QStringLiteral("f1")), "library collapsed");
  expectTrue(back.ui.contains(QStringLiteral("previewSequence")), "ui conserva previewSequence");
  expectTrue(back.ui.value(QStringLiteral("previewSequence")).toBool(true) == false,
             "previewSequence false sobrevive al round-trip");

  // Resto del documento, para que el autosave no sea una version degradada.
  expectTrue(back.clips.size() == 1, "clips round-trip");
  if (back.clips.size() == 1) {
    expectNear(back.clips[0].start, 2.5, "clip start");
    expectNear(back.clips[0].sourceIn, 1.25, "clip sourceIn");
    expectNear(back.clips[0].duration, 8.0, "clip duration");
    expectString(back.clips[0].masterPath, QStringLiteral("/tmp/uno-master.mp4"), "clip master");
  }
  expectTrue(back.tracks.size() == 2, "tracks round-trip");
  if (back.tracks.size() == 2) {
    expectTrue(back.tracks[1].muted, "track muted");
    expectTrue(back.tracks[1].locked, "track locked");
  }
  expectTrue(back.markers.size() == 1, "markers round-trip");
  expectString(back.aspect, QStringLiteral("9:16"), "aspect");
  expectNear(back.minSpanSeconds, 12.0, "minSpanSeconds");

  ProjectDocument fadeDoc = sampleDoc();
  fadeDoc.clips[0].effects = QStringList{QStringLiteral("fade")};
  const ProjectDocument fadeBack = ProjectSession::decode(ProjectSession::encode(fadeDoc));
  expectString(fadeBack.clips[0].transition.id, QStringLiteral("fade"),
               "legacy fade effects migra a transition.id");
  expectTrue(fadeBack.clips[0].filters.isEmpty(), "fade no crea filtros");

  ProjectDocument filtDoc = sampleDoc();
  ClipFilter blur;
  blur.id = QStringLiteral("blur");
  blur.amount = 0.6;
  filtDoc.clips[0].filters.push_back(blur);
  filtDoc.clips[0].transition.id = QStringLiteral("wipeleft");
  filtDoc.clips[0].transition.duration = 0.8;
  filtDoc.clips[0].transform.x = 0.2;
  filtDoc.clips[0].transform.w = 0.4;
  KeyframeTrack kt;
  kt.property = QStringLiteral("opacity");
  Keyframe k0;
  k0.t = 0;
  k0.value = 0;
  Keyframe k1;
  k1.t = 2;
  k1.value = 1;
  kt.keys << k0 << k1;
  filtDoc.clips[0].keyframes.push_back(kt);
  const ProjectDocument structured = ProjectSession::decode(ProjectSession::encode(filtDoc));
  expectString(structured.clips[0].transition.id, QStringLiteral("wipeleft"), "transition id");
  expectNear(structured.clips[0].transition.duration, 0.8, "transition duration");
  expectTrue(structured.clips[0].filters.size() == 1, "filters round-trip");
  expectNear(structured.clips[0].transform.x, 0.2, "transform x");
  expectTrue(structured.clips[0].keyframes.size() == 1, "keyframes round-trip");

  CanvasElement sticker;
  sticker.id = QStringLiteral("st_0");
  sticker.kind = QStringLiteral("image");
  sticker.path = QStringLiteral("/tmp/sticker.png");
  sticker.rect = QRectF(0.1, 0.1, 0.2, 0.2);
  ProjectDocument stickDoc = sampleDoc();
  stickDoc.canvas.push_back(sticker);
  const ProjectDocument stickBack = ProjectSession::decode(ProjectSession::encode(stickDoc));
  expectTrue(stickBack.canvas.size() == 2, "text + sticker");
  expectString(stickBack.canvas[1].kind, QStringLiteral("image"), "sticker kind");
  expectString(stickBack.canvas[1].path, QStringLiteral("/tmp/sticker.png"), "sticker path");

  // Proyectos anteriores la guardaban en clip.effects: debe migrarse sola.
  {
    ProjectDocument legacy = sampleDoc();
    legacy.titleAnimIn = false;
    legacy.titleAnimOut = false;
    legacy.clips[0].effects = QStringList{QStringLiteral("anim-out")};
    const ProjectDocument migrated = ProjectSession::decode(ProjectSession::encode(legacy));
    expectTrue(!migrated.titleAnimIn, "legacy sin anim-in sigue apagado");
    expectTrue(migrated.titleAnimOut, "legacy anim-out por clip migra a composicion");
  }

  // Guardado explicito / cierre limpio: el autosave desaparece, y con el la
  // oferta de recuperacion al arrancar.
  ProjectSession::clearAutosave(root, projectId);
  expectTrue(!QFile::exists(path), "clearAutosave borra el fichero");
  expectTrue(ProjectSession::readAutosave(root, projectId).isEmpty(), "tras clear lee vacio");

  // Un JSON vacio no debe pisar un autosave bueno.
  expectTrue(ProjectSession::writeAutosave(root, projectId, json), "reescribe autosave");
  expectTrue(!ProjectSession::writeAutosave(root, projectId, QStringLiteral("{}")),
             "writeAutosave rechaza json vacio");
  expectTrue(!ProjectSession::readAutosave(root, projectId).isEmpty(),
             "autosave bueno sobrevive a un intento vacio");

  // Rutas: nada de ids que se escapen del directorio de autosave.
  expectTrue(ProjectSession::autosavePath(root, QString()).isEmpty(), "id vacio sin ruta");
  expectTrue(ProjectSession::autosavePath(QString(), projectId).isEmpty(), "root vacio sin ruta");
  expectTrue(ProjectSession::autosavePath(root, QStringLiteral("../../etc/passwd"))
                 .endsWith(QStringLiteral("autosave/etcpasswd.json")),
             "id con traversal se sanea");
  expectTrue(ProjectSession::autosavePath(root, QStringLiteral("../..")).isEmpty(),
             "id solo con separadores no da ruta");

  const QString sidecar =
      ProjectSession::autosaveSidecarPath(QDir(root).filePath(QStringLiteral("Demo.vstudio")));
  expectTrue(sidecar.endsWith(QStringLiteral("Demo.vstudio.autosave")),
             "sidecar junto al proyecto");
  expectTrue(ProjectSession::writeAutosaveAt(sidecar, json), "escribe sidecar");
  expectTrue(ProjectSession::readAutosaveAt(sidecar).contains(QStringLiteral("c1")), "lee sidecar");
  ProjectSession::clearAutosaveAt(sidecar);
  expectTrue(ProjectSession::readAutosaveAt(sidecar).isEmpty(), "clear sidecar");
  const QString untitled = ProjectSession::untitledAutosavePath(root);
  expectTrue(untitled.endsWith(QStringLiteral("autosave/untitled.json")), "untitled json");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok project_autosave_test\n");
  return 0;
}
