#include "ui/EngineJson.h"

#include <cstdio>

static int g_fails = 0;

static void expect(bool cond, const char *msg) {
  if (cond)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static const char *kAssets = R"([
  {"id":"a1","original_name":"clip.mp4","path":"/m/clip.mp4",
   "master_path":"/m/clip.mp4","proxy_path":"/p/a1.mp4","thumb_path":"/t/a1.jpg",
   "source_path":"/home/u/Videos/clip.mp4",
   "bytes":5368709120,"has_video":true,"has_audio":false,"missing":false},
  {"id":"a2","original_name":"foto.png","path":"/m/foto.png",
   "master_path":"/m/foto.png","proxy_path":"","thumb_path":"","missing":true},
  {"original_name":"sin-id.mp4"}
])";

static void testAssets() {
  const QVector<vs::engine::Asset> assets = vs::engine::parseAssets(QString::fromUtf8(kAssets));
  // El tercero no tiene id: sin id no se puede seleccionar ni exportar.
  expect(assets.size() == 2, "descarta assets sin id");
  expect(assets[0].originalName == QLatin1String("clip.mp4"), "lee original_name");
  expect(assets[0].thumbPath == QLatin1String("/t/a1.jpg"), "lee thumb_path");
  expect(assets[0].sourcePath == QLatin1String("/home/u/Videos/clip.mp4"), "lee source_path");
  expect(assets[0].hasProxy(), "detecta proxy");
  expect(!assets[1].hasProxy(), "proxy vacio no cuenta");
  expect(!assets[0].missing, "missing false explicito");
  expect(assets[1].missing, "lee missing");
  // 5 GiB no cabe en int: si se leyera como toInt() el tamaño saldría a 0.
  expect(assets[0].bytes == 5368709120LL, "bytes por encima de 2 GiB");

  expect(assets[0].streamsKnown && assets[0].hasVideo && !assets[0].hasAudio,
         "lee has_video/has_audio del probe");
  expect(!assets[1].streamsKnown, "sin claves de streams no inventa un probe");

  expect(assets[0].matchesPath(QStringLiteral("/p/a1.mp4")), "coincide por proxy");
  expect(assets[0].matchesPath(QStringLiteral("/m/clip.mp4")), "coincide por master");
  expect(!assets[0].matchesPath(QStringLiteral("/otro.mp4")), "no coincide con ruta ajena");
  // Ruta vacía no debe emparejar con el proxy vacío de a2.
  expect(!assets[1].matchesPath(QString()), "ruta vacia no empareja");

  expect(vs::engine::findById(assets, QStringLiteral("a2")) == &assets[1], "busca por id");
  expect(vs::engine::findById(assets, QStringLiteral("nope")) == nullptr, "id ausente da nullptr");
  expect(vs::engine::findByPath(assets, QStringLiteral("/p/a1.mp4")) == &assets[0],
         "busca por ruta de proxy");
  expect(vs::engine::findByPath(assets, QString()) == nullptr, "ruta vacia da nullptr");
}

static void testDisplayName() {
  const QVector<vs::engine::Asset> assets =
      vs::engine::parseAssets(QStringLiteral(R"([{"id":"solo-id"}])"));
  expect(assets.size() == 1, "asset sin nombre sigue siendo valido");
  expect(assets[0].displayName() == QLatin1String("solo-id"), "cae al id como nombre");
}

static void testImportedId() {
  expect(vs::engine::parseImportedId(QStringLiteral(R"({"id":"nuevo"})")) == QLatin1String("nuevo"),
         "id de import");
  // El engine devuelve cadena vacía cuando el import falla.
  expect(vs::engine::parseImportedId(QString()).isEmpty(), "import vacio da id vacio");
  expect(vs::engine::parseImportedId(QStringLiteral("no-json")).isEmpty(), "json roto da id vacio");
  expect(vs::engine::parseImportedId(QStringLiteral(R"({"error":"x"})")).isEmpty(),
         "respuesta de error da id vacio");
  expect(vs::engine::parseImportedMode(QStringLiteral(R"({"id":"n","mode":"copy"})")) ==
             QLatin1String("copy"),
         "mode copy");
  expect(vs::engine::importNeedsCopyConfirm(199LL * 1024 * 1024) == false, "just under 200 MiB");
  expect(vs::engine::importNeedsCopyConfirm(200LL * 1024 * 1024) == true, "200 MiB confirma");
}

static void testProxyPending() {
  const QStringList items =
      vs::engine::parseProxyPending(QStringLiteral(R"({"items":["a.mp4","","b.mp4"]})"));
  expect(items.size() == 2, "descarta entradas vacias");
  expect(items.at(1) == QLatin1String("b.mp4"), "conserva el orden");
  expect(vs::engine::parseProxyPending(QStringLiteral("{}")).isEmpty(), "sin items da lista vacia");
}

static void testMergeExportFields() {
  QJsonObject root;
  QJsonObject exp;
  exp.insert(QStringLiteral("rangeIn"), 1.5);
  exp.insert(QStringLiteral("rangeOut"), 8.0);
  exp.insert(QStringLiteral("height"), 720);
  root.insert(QStringLiteral("export"), exp);
  const QJsonObject merged =
      vs::engine::mergeExportFields(root, 1080, QStringLiteral("9:16"), true);
  const QJsonObject out = merged.value(QStringLiteral("export")).toObject();
  expect(out.value(QStringLiteral("height")).toInt() == 1080, "height del worker gana");
  expect(out.value(QStringLiteral("aspect")).toString() == QLatin1String("9:16"), "aspect");
  expect(out.value(QStringLiteral("burnCaptions")).toBool() == true, "burn");
  expect(out.value(QStringLiteral("rangeIn")).toDouble() == 1.5, "conserva rangeIn");
  expect(out.value(QStringLiteral("rangeOut")).toDouble() == 8.0, "conserva rangeOut");

  const QJsonObject extra = vs::engine::mergeExportFields(root, 720, QStringLiteral("16:9"), false,
                                                          QStringLiteral("quality"), true, true,
                                                          QStringLiteral("mi_corte"));
  const QJsonObject ex = extra.value(QStringLiteral("export")).toObject();
  expect(ex.value(QStringLiteral("quality")).toString() == QLatin1String("quality"), "quality");
  expect(ex.value(QStringLiteral("audioOnly")).toBool() == true, "audioOnly");
  expect(ex.value(QStringLiteral("writeSidecarSrt")).toBool() == true, "sidecar");
  expect(ex.value(QStringLiteral("fileStem")).toString() == QLatin1String("mi_corte"), "stem");
  expect(ex.value(QStringLiteral("rangeIn")).toDouble() == 1.5, "range sobrevive merge extra");
}

int main() {
  testAssets();
  testDisplayName();
  testImportedId();
  testProxyPending();
  testMergeExportFields();
  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok engine_json_test\n");
  return 0;
}
