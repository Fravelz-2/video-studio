#pragma once

#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QString>
#include <QStringList>
#include <QVector>

/// Parseo del JSON que devuelve el engine.
///
/// Existe porque cuatro paneles repetían el mismo bucle sobre
/// `list_assets_json` con las claves escritas a mano, y un cambio de nombre en
/// `ffi.rs` fallaba en silencio: `QJsonObject::value` de una clave inexistente
/// devuelve un string vacío, no un error. Aquí las claves están una sola vez.
///
/// Las funciones reciben el JSON ya obtenido, no llaman a `EngineBridge`. Así
/// se pueden probar sin engine y no invitan a llamar al FFI desde un widget.
namespace vs::engine {

struct Asset {
  QString id;
  QString originalName;
  QString path;
  QString masterPath;
  QString proxyPath;
  QString thumbPath;
  QString sourcePath;
  qint64 bytes = 0;
  bool streamsKnown = false;
  bool hasVideo = true;
  bool hasAudio = true;
  bool missing = false;

  bool hasProxy() const { return !proxyPath.isEmpty(); }

  /// Nombre para mostrar: cae al id antes que dejar la fila en blanco.
  QString displayName() const { return originalName.isEmpty() ? id : originalName; }

  /// True si `mediaPath` apunta a este asset por cualquiera de sus tres rutas.
  /// El preview recibe la ruta que esté cargada en mpv, que puede ser el proxy.
  ///
  /// Una ruta vacía nunca empareja: un asset sin proxy tiene `proxyPath` vacío
  /// y compararlo a pelo haría coincidir cualquier consulta sin ruta.
  bool matchesPath(const QString &mediaPath) const {
    if (mediaPath.isEmpty())
      return false;
    return mediaPath == masterPath || mediaPath == proxyPath || mediaPath == path;
  }
};

inline Asset assetFromObject(const QJsonObject &o) {
  Asset a;
  a.id = o.value(QStringLiteral("id")).toString();
  a.originalName = o.value(QStringLiteral("original_name")).toString();
  a.path = o.value(QStringLiteral("path")).toString();
  a.masterPath = o.value(QStringLiteral("master_path")).toString();
  a.proxyPath = o.value(QStringLiteral("proxy_path")).toString();
  a.thumbPath = o.value(QStringLiteral("thumb_path")).toString();
  a.sourcePath = o.value(QStringLiteral("source_path")).toString();
  // El engine serializa el tamaño como número JSON, que puede no caber en int.
  a.bytes = static_cast<qint64>(o.value(QStringLiteral("bytes")).toDouble());
  if (o.contains(QStringLiteral("has_video")) || o.contains(QStringLiteral("has_audio"))) {
    a.streamsKnown = true;
    a.hasVideo = o.value(QStringLiteral("has_video")).toBool(true);
    a.hasAudio = o.value(QStringLiteral("has_audio")).toBool(true);
  }
  a.missing = o.value(QStringLiteral("missing")).toBool(false);
  return a;
}

/// Assets de `EngineBridge::listAssetsJson()`. Los que no traen id se descartan:
/// sin id no se puede seleccionar ni exportar nada.
inline QVector<Asset> parseAssets(const QString &json) {
  QVector<Asset> out;
  const QJsonArray arr = QJsonDocument::fromJson(json.toUtf8()).array();
  out.reserve(arr.size());
  for (const QJsonValue &v : arr) {
    const Asset a = assetFromObject(v.toObject());
    if (!a.id.isEmpty())
      out.push_back(a);
  }
  return out;
}

inline const Asset *findById(const QVector<Asset> &assets, const QString &id) {
  for (const Asset &a : assets)
    if (a.id == id)
      return &a;
  return nullptr;
}

inline const Asset *findByPath(const QVector<Asset> &assets, const QString &mediaPath) {
  if (mediaPath.isEmpty())
    return nullptr;
  for (const Asset &a : assets)
    if (a.matchesPath(mediaPath))
      return &a;
  return nullptr;
}

/// Id del asset de la respuesta de `EngineBridge::importFile()`. Vacío si el
/// import falló, que es lo que el llamante debe comprobar antes de seleccionar.
inline QString parseImportedId(const QString &json) {
  return QJsonDocument::fromJson(json.toUtf8()).object().value(QStringLiteral("id")).toString();
}

inline QString parseImportedMode(const QString &json) {
  return QJsonDocument::fromJson(json.toUtf8()).object().value(QStringLiteral("mode")).toString();
}

/// Masters ≥ 200 MiB may fall through to a full copy (hardlink/symlink failed).
inline constexpr qint64 kLargeImportBytes = 200LL * 1024 * 1024;

inline bool importNeedsCopyConfirm(qint64 bytes) { return bytes >= kLargeImportBytes; }

/// Worker overlay: height/aspect/burn without dropping rangeIn/rangeOut already in `export`.
inline QJsonObject mergeExportFields(QJsonObject root, int height, const QString &aspect,
                                     bool burnCaptions, const QString &quality = {},
                                     bool audioOnly = false, bool writeSidecarSrt = false,
                                     const QString &fileStem = {}) {
  QJsonObject exp = root.value(QStringLiteral("export")).toObject();
  exp.insert(QStringLiteral("height"), height);
  exp.insert(QStringLiteral("aspect"), aspect);
  exp.insert(QStringLiteral("burnCaptions"), burnCaptions);
  if (!quality.isEmpty())
    exp.insert(QStringLiteral("quality"), quality);
  if (audioOnly)
    exp.insert(QStringLiteral("audioOnly"), true);
  if (writeSidecarSrt)
    exp.insert(QStringLiteral("writeSidecarSrt"), true);
  if (!fileStem.isEmpty())
    exp.insert(QStringLiteral("fileStem"), fileStem);
  root.insert(QStringLiteral("export"), exp);
  return root;
}

/// Nombres de los proxies en cola, de `EngineBridge::proxyPendingJson()`.
inline QStringList parseProxyPending(const QString &json) {
  QStringList out;
  const QJsonArray items =
      QJsonDocument::fromJson(json.toUtf8()).object().value(QStringLiteral("items")).toArray();
  for (const QJsonValue &v : items) {
    const QString s = v.toString();
    if (!s.isEmpty())
      out.append(s);
  }
  return out;
}

} // namespace vs::engine
