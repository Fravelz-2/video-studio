#include "ui/ProjectSession.h"
#include "ui/EffectCatalog.h"
#include "ui/KeyframeMath.h"

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QRectF>
#include <QSaveFile>
#include <cmath>

namespace ProjectSession {

bool isEmpty(const QString &json) {
  const QString t = json.trimmed();
  return t.isEmpty() || t == QLatin1String("{}");
}

QString autosavePath(const QString &dataRoot, const QString &projectId) {
  if (dataRoot.isEmpty() || projectId.isEmpty())
    return {};
  // El id de proyecto es un UUID del engine, pero no confiamos en ello para
  // construir rutas: sólo se admiten caracteres seguros para nombre de fichero.
  QString safe;
  safe.reserve(projectId.size());
  for (const QChar ch : projectId) {
    if (ch.isLetterOrNumber() || ch == QLatin1Char('-') || ch == QLatin1Char('_'))
      safe.append(ch);
  }
  if (safe.isEmpty())
    return {};
  return QDir(dataRoot).filePath(QStringLiteral("autosave/%1.json").arg(safe));
}

QString autosaveSidecarPath(const QString &vstudioPath) {
  if (vstudioPath.isEmpty())
    return {};
  return vstudioPath + QStringLiteral(".autosave");
}

QString untitledAutosavePath(const QString &dataRoot) {
  if (dataRoot.isEmpty())
    return {};
  return QDir(dataRoot).filePath(QStringLiteral("autosave/untitled.json"));
}

bool writeAutosaveAt(const QString &path, const QString &json) {
  if (path.isEmpty() || isEmpty(json))
    return false;
  if (!QDir().mkpath(QFileInfo(path).absolutePath()))
    return false;
  // QSaveFile escribe a temporal y renombra al hacer commit: un corte de luz a
  // mitad deja el autosave anterior intacto en vez de un fichero truncado.
  QSaveFile f(path);
  if (!f.open(QIODevice::WriteOnly | QIODevice::Truncate))
    return false;
  const QByteArray payload = json.toUtf8();
  if (f.write(payload) != payload.size())
    return false;
  return f.commit();
}

bool writeAutosave(const QString &dataRoot, const QString &projectId, const QString &json) {
  return writeAutosaveAt(autosavePath(dataRoot, projectId), json);
}

QString readAutosaveAt(const QString &path) {
  if (path.isEmpty())
    return {};
  QFile f(path);
  if (!f.open(QIODevice::ReadOnly))
    return {};
  return QString::fromUtf8(f.readAll());
}

QString readAutosave(const QString &dataRoot, const QString &projectId) {
  return readAutosaveAt(autosavePath(dataRoot, projectId));
}

void clearAutosaveAt(const QString &path) {
  if (!path.isEmpty())
    QFile::remove(path);
}

void clearAutosave(const QString &dataRoot, const QString &projectId) {
  clearAutosaveAt(autosavePath(dataRoot, projectId));
}

QString encode(const ProjectDocument &doc) {
  QJsonArray clips;
  for (const TimelineClip &c : doc.clips) {
    QJsonObject o;
    o.insert(QStringLiteral("id"), c.id);
    o.insert(QStringLiteral("label"), c.label);
    o.insert(QStringLiteral("path"), c.path);
    o.insert(QStringLiteral("masterPath"), c.masterPath.isEmpty() ? c.path : c.masterPath);
    o.insert(QStringLiteral("timelineStart"), c.start);
    o.insert(QStringLiteral("sourceIn"), c.sourceIn);
    o.insert(QStringLiteral("track"), c.track);
    o.insert(QStringLiteral("start"), c.start);
    o.insert(QStringLiteral("duration"), c.duration);
    if (c.mediaDuration > 0.05)
      o.insert(QStringLiteral("mediaDuration"), c.mediaDuration);
    if (!c.linkedId.isEmpty())
      o.insert(QStringLiteral("linkedId"), c.linkedId);
    TimelineClip encoded = c;
    vs::migrateLegacyEffects(encoded);
    vs::syncEffectsFromTransition(encoded);
    if (!encoded.effects.isEmpty()) {
      QJsonArray fx;
      for (const QString &e : encoded.effects)
        fx.append(e);
      o.insert(QStringLiteral("effects"), fx);
    }
    if (!encoded.transition.id.isEmpty()) {
      QJsonObject tr;
      tr.insert(QStringLiteral("id"), encoded.transition.id);
      tr.insert(QStringLiteral("duration"),
                vs::clampTransitionDuration(encoded.transition.duration));
      o.insert(QStringLiteral("transition"), tr);
    }
    if (!encoded.filters.isEmpty()) {
      QJsonArray fa;
      for (const ClipFilter &f : encoded.filters) {
        QJsonObject fo;
        fo.insert(QStringLiteral("id"), f.id);
        fo.insert(QStringLiteral("enabled"), f.enabled);
        fo.insert(QStringLiteral("amount"), f.amount);
        if (!f.path.isEmpty())
          fo.insert(QStringLiteral("path"), f.path);
        if (!f.color.isEmpty())
          fo.insert(QStringLiteral("color"), f.color);
        if (f.id == QLatin1String("chromakey")) {
          fo.insert(QStringLiteral("similarity"), f.similarity);
          fo.insert(QStringLiteral("blend"), f.blend);
        }
        fa.append(fo);
      }
      o.insert(QStringLiteral("filters"), fa);
    }
    if (!vs::clipTransformIdentity(encoded.transform)) {
      QJsonObject xf;
      xf.insert(QStringLiteral("x"), encoded.transform.x);
      xf.insert(QStringLiteral("y"), encoded.transform.y);
      xf.insert(QStringLiteral("w"), encoded.transform.w);
      xf.insert(QStringLiteral("h"), encoded.transform.h);
      xf.insert(QStringLiteral("rotation"), encoded.transform.rotation);
      xf.insert(QStringLiteral("opacity"), encoded.transform.opacity);
      xf.insert(QStringLiteral("scale"), encoded.transform.scale);
      o.insert(QStringLiteral("transform"), xf);
    }
    if (!encoded.keyframes.isEmpty()) {
      QJsonArray ka;
      for (const KeyframeTrack &tr : encoded.keyframes) {
        if (tr.keys.isEmpty())
          continue;
        QJsonObject to;
        to.insert(QStringLiteral("property"), tr.property);
        QJsonArray keys;
        for (const Keyframe &k : tr.keys) {
          QJsonObject ko;
          ko.insert(QStringLiteral("t"), k.t);
          ko.insert(QStringLiteral("value"), k.value);
          if (k.easing != QLatin1String("linear"))
            ko.insert(QStringLiteral("easing"), k.easing);
          keys.append(ko);
        }
        to.insert(QStringLiteral("keys"), keys);
        ka.append(to);
      }
      if (!ka.isEmpty())
        o.insert(QStringLiteral("keyframes"), ka);
    }
    if (c.speed > 0.01 && qAbs(c.speed - 1.0) > 1e-3)
      o.insert(QStringLiteral("speed"), c.speed);
    if (c.volume > 0.0 && qAbs(c.volume - 1.0) > 1e-3)
      o.insert(QStringLiteral("volume"), c.volume);
    if (c.fadeIn > 1e-3)
      o.insert(QStringLiteral("fadeIn"), c.fadeIn);
    if (c.fadeOut > 1e-3)
      o.insert(QStringLiteral("fadeOut"), c.fadeOut);
    if (c.mask.enabled) {
      QJsonObject m;
      m.insert(QStringLiteral("kind"), c.mask.kind);
      m.insert(QStringLiteral("x"), c.mask.rect.x());
      m.insert(QStringLiteral("y"), c.mask.rect.y());
      m.insert(QStringLiteral("w"), c.mask.rect.width());
      m.insert(QStringLiteral("h"), c.mask.rect.height());
      m.insert(QStringLiteral("feather"), c.mask.feather);
      m.insert(QStringLiteral("invert"), c.mask.invert);
      o.insert(QStringLiteral("mask"), m);
    }
    if (c.spherical.enabled) {
      QJsonObject s;
      s.insert(QStringLiteral("enabled"), true);
      s.insert(QStringLiteral("yaw"), c.spherical.yaw);
      s.insert(QStringLiteral("pitch"), c.spherical.pitch);
      s.insert(QStringLiteral("fov"), c.spherical.fov);
      o.insert(QStringLiteral("spherical"), s);
    }
    clips.append(o);
  }
  QJsonArray trackArr;
  for (const TimelineTrack &tr : doc.tracks) {
    QJsonObject o;
    o.insert(QStringLiteral("id"), tr.id);
    o.insert(QStringLiteral("type"), tr.type);
    o.insert(QStringLiteral("muted"), tr.muted);
    o.insert(QStringLiteral("locked"), tr.locked);
    trackArr.append(o);
  }
  QJsonArray els;
  for (const CanvasElement &el : doc.canvas) {
    QJsonObject o;
    o.insert(QStringLiteral("id"), el.id);
    o.insert(QStringLiteral("kind"), el.kind);
    o.insert(QStringLiteral("text"), el.text);
    o.insert(QStringLiteral("x"), el.rect.x());
    o.insert(QStringLiteral("y"), el.rect.y());
    o.insert(QStringLiteral("w"), el.rect.width());
    o.insert(QStringLiteral("h"), el.rect.height());
    if (!el.style.isEmpty() && el.style != QLatin1String("plain"))
      o.insert(QStringLiteral("style"), el.style);
    if (!el.fill.isEmpty() && el.fill != QLatin1String("white") &&
        el.fill != QLatin1String("#ffffff") && el.fill != QLatin1String("#FFFFFF"))
      o.insert(QStringLiteral("fill"), el.fill);
    if (el.kind == QLatin1String("image") && !el.path.isEmpty())
      o.insert(QStringLiteral("path"), el.path);
    els.append(o);
  }
  QJsonArray markerArr;
  for (const TimelineMarker &m : doc.markers) {
    QJsonObject o;
    o.insert(QStringLiteral("time"), m.time);
    o.insert(QStringLiteral("label"), m.label);
    markerArr.append(o);
  }
  QJsonObject mix;
  mix.insert(QStringLiteral("voice"), doc.voiceMix);
  mix.insert(QStringLiteral("music"), doc.musicMix);
  QJsonObject look;
  look.insert(QStringLiteral("brightness"), doc.look.brightness);
  look.insert(QStringLiteral("contrast"), doc.look.contrast);
  look.insert(QStringLiteral("saturation"), doc.look.saturation);
  if (!doc.look.preset.isEmpty())
    look.insert(QStringLiteral("preset"), doc.look.preset);
  if (qAbs(doc.look.temperature) > 1e-3)
    look.insert(QStringLiteral("temperature"), doc.look.temperature);
  if (qAbs(doc.look.tint) > 1e-3)
    look.insert(QStringLiteral("tint"), doc.look.tint);
  QJsonObject background;
  background.insert(QStringLiteral("type"), doc.background.type);
  background.insert(QStringLiteral("color"), doc.background.color);
  if (doc.background.type == QLatin1String("gradient")) {
    background.insert(QStringLiteral("color2"), doc.background.color2);
    background.insert(QStringLiteral("angle"), doc.background.angle);
  }
  if (doc.background.type == QLatin1String("image") ||
      doc.background.type == QLatin1String("video")) {
    if (!doc.background.path.isEmpty())
      background.insert(QStringLiteral("path"), doc.background.path);
    if (!doc.background.fit.isEmpty() && doc.background.fit != QLatin1String("cover"))
      background.insert(QStringLiteral("fit"), doc.background.fit);
  }
  QJsonObject composition;
  composition.insert(QStringLiteral("look"), look);
  composition.insert(QStringLiteral("background"), background);
  if (doc.titleAnimIn || doc.titleAnimOut) {
    QJsonObject titleAnim;
    titleAnim.insert(QStringLiteral("in"), doc.titleAnimIn);
    titleAnim.insert(QStringLiteral("out"), doc.titleAnimOut);
    composition.insert(QStringLiteral("titleAnim"), titleAnim);
  }
  if (!doc.aspect.isEmpty() && doc.aspect != QLatin1String("16:9"))
    composition.insert(QStringLiteral("aspect"), doc.aspect);
  QJsonObject root;
  root.insert(QStringLiteral("schemaVersion"), 1);
  root.insert(QStringLiteral("clips"), clips);
  root.insert(QStringLiteral("tracks"), trackArr);
  root.insert(QStringLiteral("markers"), markerArr);
  root.insert(QStringLiteral("canvas"), els);
  root.insert(QStringLiteral("captions"), doc.captions);
  root.insert(QStringLiteral("mix"), mix);
  root.insert(QStringLiteral("composition"), composition);
  root.insert(QStringLiteral("ui"), doc.ui);
  if (!vs::media::isEmpty(doc.library))
    root.insert(QStringLiteral("library"), vs::media::toJson(doc.library));
  {
    QJsonObject ts;
    ts.insert(QStringLiteral("minSpanSeconds"), doc.minSpanSeconds);
    root.insert(QStringLiteral("timelineSettings"), ts);
  }
  if (doc.workOut > doc.workIn) {
    QJsonObject wa;
    wa.insert(QStringLiteral("in"), doc.workIn);
    wa.insert(QStringLiteral("out"), doc.workOut);
    root.insert(QStringLiteral("workArea"), wa);
  }
  return QString::fromUtf8(QJsonDocument(root).toJson(QJsonDocument::Compact));
}

ProjectDocument decode(const QString &json) {
  ProjectDocument doc;
  if (isEmpty(json))
    return doc;
  const QJsonObject root = QJsonDocument::fromJson(json.toUtf8()).object();
  const int schemaVersion = root.value(QStringLiteral("schemaVersion")).toInt(1);
  Q_UNUSED(schemaVersion);
  for (const QJsonValue &v : root.value(QStringLiteral("tracks")).toArray()) {
    const QJsonObject o = v.toObject();
    TimelineTrack tr;
    tr.id = o.value(QStringLiteral("id")).toInt(doc.tracks.size());
    tr.type = o.value(QStringLiteral("type")).toString(QStringLiteral("video"));
    tr.muted = o.value(QStringLiteral("muted")).toBool(false);
    tr.locked = o.value(QStringLiteral("locked")).toBool(false);
    doc.tracks.push_back(tr);
  }
  for (const QJsonValue &v : root.value(QStringLiteral("markers")).toArray()) {
    const QJsonObject o = v.toObject();
    TimelineMarker m;
    m.time = o.value(QStringLiteral("time")).toDouble();
    m.label = o.value(QStringLiteral("label")).toString(QStringLiteral("M"));
    doc.markers.push_back(m);
  }
  for (const QJsonValue &v : root.value(QStringLiteral("clips")).toArray()) {
    const QJsonObject o = v.toObject();
    TimelineClip c;
    c.id = o.value(QStringLiteral("id")).toString();
    c.label = o.value(QStringLiteral("label")).toString();
    c.path = o.value(QStringLiteral("path")).toString();
    c.masterPath = o.value(QStringLiteral("masterPath")).toString();
    if (c.masterPath.isEmpty())
      c.masterPath = c.path;
    c.track = o.value(QStringLiteral("track")).toInt();
    if (o.contains(QStringLiteral("timelineStart"))) {
      c.start = o.value(QStringLiteral("timelineStart")).toDouble();
      c.sourceIn = o.value(QStringLiteral("sourceIn")).toDouble();
    } else if (o.contains(QStringLiteral("sourceIn"))) {
      c.start = o.value(QStringLiteral("start")).toDouble();
      c.sourceIn = o.value(QStringLiteral("sourceIn")).toDouble();
    } else {
      c.sourceIn = o.value(QStringLiteral("start")).toDouble();
      c.start = 0;
    }
    c.duration = o.value(QStringLiteral("duration")).toDouble();
    c.mediaDuration = o.value(QStringLiteral("mediaDuration")).toDouble();
    c.linkedId = o.value(QStringLiteral("linkedId")).toString();
    for (const QJsonValue &ev : o.value(QStringLiteral("effects")).toArray())
      c.effects.append(ev.toString());
    const QJsonObject trans = o.value(QStringLiteral("transition")).toObject();
    if (!trans.isEmpty()) {
      c.transition.id = trans.value(QStringLiteral("id")).toString();
      c.transition.duration =
          vs::clampTransitionDuration(trans.value(QStringLiteral("duration")).toDouble(0.5));
    }
    for (const QJsonValue &fv : o.value(QStringLiteral("filters")).toArray()) {
      const QJsonObject fo = fv.toObject();
      ClipFilter f;
      f.id = fo.value(QStringLiteral("id")).toString();
      f.enabled = fo.value(QStringLiteral("enabled")).toBool(true);
      f.amount = fo.value(QStringLiteral("amount")).toDouble(0.4);
      f.path = fo.value(QStringLiteral("path")).toString();
      f.color = fo.value(QStringLiteral("color")).toString();
      f.similarity = fo.value(QStringLiteral("similarity")).toDouble(0.3);
      f.blend = fo.value(QStringLiteral("blend")).toDouble(0.1);
      if (!f.id.isEmpty())
        c.filters.push_back(f);
    }
    const QJsonObject xf = o.value(QStringLiteral("transform")).toObject();
    if (!xf.isEmpty()) {
      c.transform.x = xf.value(QStringLiteral("x")).toDouble(0.0);
      c.transform.y = xf.value(QStringLiteral("y")).toDouble(0.0);
      c.transform.w = xf.value(QStringLiteral("w")).toDouble(1.0);
      c.transform.h = xf.value(QStringLiteral("h")).toDouble(1.0);
      c.transform.rotation = xf.value(QStringLiteral("rotation")).toDouble(0.0);
      c.transform.opacity = xf.value(QStringLiteral("opacity")).toDouble(1.0);
      c.transform.scale = xf.value(QStringLiteral("scale")).toDouble(1.0);
    }
    for (const QJsonValue &kv : o.value(QStringLiteral("keyframes")).toArray()) {
      const QJsonObject to = kv.toObject();
      KeyframeTrack tr;
      tr.property = to.value(QStringLiteral("property")).toString();
      for (const QJsonValue &kk : to.value(QStringLiteral("keys")).toArray()) {
        const QJsonObject ko = kk.toObject();
        Keyframe k;
        k.t = ko.value(QStringLiteral("t")).toDouble();
        k.value = ko.value(QStringLiteral("value")).toDouble();
        k.easing = vs::easingId(ko.value(QStringLiteral("easing")).toString());
        tr.keys.push_back(k);
      }
      if (!tr.property.isEmpty() && !tr.keys.isEmpty())
        c.keyframes.push_back(tr);
    }
    vs::migrateLegacyEffects(c);
    c.speed = o.value(QStringLiteral("speed")).toDouble(1.0);
    if (c.speed < 0.25)
      c.speed = 1.0;
    c.volume = o.value(QStringLiteral("volume")).toDouble(1.0);
    if (!std::isfinite(c.volume) || c.volume < 0.0)
      c.volume = 1.0;
    c.volume = qBound(0.0, c.volume, 1.5);
    c.fadeIn = qMax(0.0, o.value(QStringLiteral("fadeIn")).toDouble(0.0));
    c.fadeOut = qMax(0.0, o.value(QStringLiteral("fadeOut")).toDouble(0.0));
    const QJsonObject mask = o.value(QStringLiteral("mask")).toObject();
    if (!mask.isEmpty()) {
      c.mask.enabled = true;
      c.mask.kind = mask.value(QStringLiteral("kind")).toString(QStringLiteral("ellipse"));
      c.mask.rect = QRectF(mask.value(QStringLiteral("x")).toDouble(0.15),
                           mask.value(QStringLiteral("y")).toDouble(0.15),
                           mask.value(QStringLiteral("w")).toDouble(0.7),
                           mask.value(QStringLiteral("h")).toDouble(0.7));
      c.mask.feather = mask.value(QStringLiteral("feather")).toDouble(0.0);
      c.mask.invert = mask.value(QStringLiteral("invert")).toBool(false);
    }
    const QJsonObject sph = o.value(QStringLiteral("spherical")).toObject();
    if (!sph.isEmpty() && sph.value(QStringLiteral("enabled")).toBool(false)) {
      c.spherical.enabled = true;
      c.spherical.yaw = sph.value(QStringLiteral("yaw")).toDouble(0.0);
      c.spherical.pitch = sph.value(QStringLiteral("pitch")).toDouble(0.0);
      c.spherical.fov = sph.value(QStringLiteral("fov")).toDouble(90.0);
    }
    doc.clips.push_back(c);
  }
  const QJsonObject composition = root.value(QStringLiteral("composition")).toObject();
  const QJsonObject look = composition.value(QStringLiteral("look")).toObject();
  if (!look.isEmpty()) {
    doc.hasLook = true;
    doc.look.brightness = look.value(QStringLiteral("brightness")).toDouble(0.0);
    doc.look.contrast = look.value(QStringLiteral("contrast")).toDouble(1.0);
    doc.look.saturation = look.value(QStringLiteral("saturation")).toDouble(1.0);
    doc.look.preset = look.value(QStringLiteral("preset")).toString();
    doc.look.temperature = look.value(QStringLiteral("temperature")).toDouble(0.0);
    doc.look.tint = look.value(QStringLiteral("tint")).toDouble(0.0);
  }
  if (composition.contains(QStringLiteral("titleAnim"))) {
    const QJsonObject ta = composition.value(QStringLiteral("titleAnim")).toObject();
    doc.titleAnimIn = ta.value(QStringLiteral("in")).toBool(false);
    doc.titleAnimOut = ta.value(QStringLiteral("out")).toBool(false);
  } else {
    // Proyectos anteriores guardaban anim-in/anim-out por clip aunque el efecto
    // fuese global: se migra con un OR, igual que hacían preview y export.
    for (const TimelineClip &c : doc.clips) {
      if (c.effects.contains(QLatin1String("anim-in")))
        doc.titleAnimIn = true;
      if (c.effects.contains(QLatin1String("anim-out")))
        doc.titleAnimOut = true;
    }
  }
  doc.aspect = composition.value(QStringLiteral("aspect")).toString(QStringLiteral("16:9"));
  const QJsonObject bg = composition.value(QStringLiteral("background")).toObject();
  if (!bg.isEmpty()) {
    doc.background.type = bg.value(QStringLiteral("type")).toString(QStringLiteral("color"));
    doc.background.color =
        bg.value(QStringLiteral("color")).toString(vs::background::defaultColor());
    doc.background.color2 =
        bg.value(QStringLiteral("color2")).toString(vs::background::defaultColor2());
    doc.background.angle = bg.value(QStringLiteral("angle")).toDouble(180.0);
    doc.background.path = bg.value(QStringLiteral("path")).toString();
    doc.background.fit = bg.value(QStringLiteral("fit")).toString(QStringLiteral("cover"));
  }
  for (const QJsonValue &v : root.value(QStringLiteral("canvas")).toArray()) {
    const QJsonObject o = v.toObject();
    CanvasElement el;
    el.id = o.value(QStringLiteral("id")).toString();
    el.kind = o.value(QStringLiteral("kind")).toString();
    if (el.kind != QLatin1String("text") && el.kind != QLatin1String("title") &&
        el.kind != QLatin1String("image"))
      continue;
    el.text = o.value(QStringLiteral("text")).toString();
    el.path = o.value(QStringLiteral("path")).toString();
    el.style = o.value(QStringLiteral("style")).toString(QStringLiteral("plain"));
    el.fill = o.value(QStringLiteral("fill")).toString();
    el.rect =
        QRectF(o.value(QStringLiteral("x")).toDouble(), o.value(QStringLiteral("y")).toDouble(),
               o.value(QStringLiteral("w")).toDouble(), o.value(QStringLiteral("h")).toDouble());
    doc.canvas.push_back(el);
  }
  doc.captions = root.value(QStringLiteral("captions")).toString();
  const QJsonObject mixObj = root.value(QStringLiteral("mix")).toObject();
  doc.voiceMix = mixObj.value(QStringLiteral("voice")).toDouble(100.0);
  doc.musicMix = mixObj.contains(QStringLiteral("music"))
                     ? mixObj.value(QStringLiteral("music")).toDouble(100.0)
                     : 100.0;
  const QJsonObject wa = root.value(QStringLiteral("workArea")).toObject();
  if (!wa.isEmpty()) {
    doc.workIn = wa.value(QStringLiteral("in")).toDouble();
    doc.workOut = wa.value(QStringLiteral("out")).toDouble(-1.0);
  }
  doc.ui = root.value(QStringLiteral("ui")).toObject();
  doc.library = vs::media::fromJson(root.value(QStringLiteral("library")).toObject());
  const QJsonObject ts = root.value(QStringLiteral("timelineSettings")).toObject();
  if (!ts.isEmpty())
    doc.minSpanSeconds = ts.value(QStringLiteral("minSpanSeconds")).toDouble(10.0);
  return doc;
}

} // namespace ProjectSession
