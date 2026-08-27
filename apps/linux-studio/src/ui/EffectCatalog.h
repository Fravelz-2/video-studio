#pragma once

#include "ui/TimelineTypes.h"

#include <QString>
#include <QStringList>
#include <QVector>
#include <QtGlobal>

namespace vs {

inline constexpr double kTransitionDurMin = 0.15;
inline constexpr double kTransitionDurMax = 2.0;
inline constexpr double kDefaultTransitionDur = 0.5;

struct TransitionInfo {
  const char *id;
  const char *labelEs;
  const char *xfade;
  const char *badge;
};

struct FilterInfo {
  const char *id;
  const char *labelEs;
};

inline const TransitionInfo *transitionTable(int *count) {
  static const TransitionInfo kRows[] = {
      {"fade", "Fundido", "fade", "F"},
      {"fadeblack", "Fundido a negro", "fadeblack", "B"},
      {"fadewhite", "Fundido a blanco", "fadewhite", "Wht"},
      {"dissolve", "Disolver", "dissolve", "D"},
      {"slideleft", "Deslizar ←", "slideleft", "→"},
      {"slideright", "Deslizar →", "slideright", "←"},
      {"slideup", "Deslizar ↑", "slideup", "↑"},
      {"slidedown", "Deslizar ↓", "slidedown", "↓"},
      {"wipeleft", "Barrido ←", "wipeleft", "W"},
      {"wiperight", "Barrido →", "wiperight", "W"},
      {"wipeup", "Barrido ↑", "wipeup", "W"},
      {"wipedown", "Barrido ↓", "wipedown", "W"},
      {"circleopen", "Círculo abre", "circleopen", "O"},
      {"circleclose", "Círculo cierra", "circleclose", "C"},
      {"pixelize", "Pixelar", "pixelize", "P"},
      {"zoomin", "Zoom", "zoomin", "Z"},
      // Legacy ids stored in old projects / UI shortcuts.
      {"slide", "Deslizamiento", "slideleft", "→"},
      {"wipe", "Barrido", "wipeleft", "W"},
  };
  if (count)
    *count = int(sizeof(kRows) / sizeof(kRows[0]));
  return kRows;
}

inline const FilterInfo *filterTable(int *count) {
  static const FilterInfo kRows[] = {
      {"blur", "Desenfoque"},   {"sharpen", "Nitidez"},   {"vignette", "Viñeta"},
      {"grain", "Grano"},       {"bw", "Blanco y negro"}, {"contrast", "Contraste"},
      {"brightness", "Brillo"}, {"lut3d", "LUT 3D"},      {"chromakey", "Chromakey"},
  };
  if (count)
    *count = int(sizeof(kRows) / sizeof(kRows[0]));
  return kRows;
}

inline QString canonicalTransitionId(const QString &id) {
  if (id == QLatin1String("slide"))
    return QStringLiteral("slideleft");
  if (id == QLatin1String("wipe"))
    return QStringLiteral("wipeleft");
  return id;
}

inline bool isTransitionId(const QString &id) {
  if (id.isEmpty())
    return false;
  int n = 0;
  const TransitionInfo *rows = transitionTable(&n);
  for (int i = 0; i < n; ++i) {
    if (id == QLatin1String(rows[i].id))
      return true;
  }
  return false;
}

inline QString xfadeName(const QString &id) {
  int n = 0;
  const TransitionInfo *rows = transitionTable(&n);
  for (int i = 0; i < n; ++i) {
    if (id == QLatin1String(rows[i].id))
      return QString::fromLatin1(rows[i].xfade);
  }
  return {};
}

inline QString transitionBadge(const QString &id) {
  int n = 0;
  const TransitionInfo *rows = transitionTable(&n);
  for (int i = 0; i < n; ++i) {
    if (id == QLatin1String(rows[i].id))
      return QString::fromUtf8(rows[i].badge);
  }
  return {};
}

inline QString transitionLabel(const QString &id) {
  int n = 0;
  const TransitionInfo *rows = transitionTable(&n);
  for (int i = 0; i < n; ++i) {
    if (id == QLatin1String(rows[i].id))
      return QString::fromUtf8(rows[i].labelEs);
  }
  return {};
}

inline double clampTransitionDuration(double d) {
  if (!(d > 0.0))
    return kDefaultTransitionDur;
  if (d < kTransitionDurMin)
    return kTransitionDurMin;
  if (d > kTransitionDurMax)
    return kTransitionDurMax;
  return d;
}

inline bool lutPathSafe(const QString &path) {
  if (path.isEmpty())
    return false;
  if (!path.endsWith(QLatin1String(".cube"), Qt::CaseInsensitive))
    return false;
  if (path.contains(QLatin1Char(':')) || path.contains(QLatin1Char(',')) ||
      path.contains(QLatin1Char('\'')) || path.contains(QLatin1Char('[')) ||
      path.contains(QLatin1Char(';')))
    return false;
  return true;
}

inline QString sanitizeChromakeyColor(const QString &fill) {
  QString t = fill.trimmed();
  if (t.startsWith(QLatin1Char('#')))
    t = t.mid(1);
  if (t.size() == 6) {
    for (const QChar ch : t) {
      if (!ch.isDigit() && (ch.toLower() < QLatin1Char('a') || ch.toLower() > QLatin1Char('f')))
        return QStringLiteral("00ff00");
    }
    return t.toLower();
  }
  return QStringLiteral("00ff00");
}

inline QString filterVf(const ClipFilter &f) {
  if (!f.enabled || f.id.isEmpty())
    return {};
  const double amt = qBound(0.0, f.amount, 1.0);
  if (f.id == QLatin1String("blur")) {
    const int r = qMax(1, int(amt * 8.0 + 0.5));
    return QStringLiteral("boxblur=%1:1").arg(r);
  }
  if (f.id == QLatin1String("sharpen"))
    return QStringLiteral("unsharp=3:3:%1").arg(0.3 + amt * 1.2, 0, 'f', 2);
  if (f.id == QLatin1String("vignette"))
    return QStringLiteral("vignette=PI/4*%1").arg(0.35 + amt * 0.9, 0, 'f', 2);
  if (f.id == QLatin1String("grain"))
    return QStringLiteral("noise=alls=%1:allf=t").arg(int(4 + amt * 28));
  if (f.id == QLatin1String("bw"))
    return QStringLiteral("hue=s=0");
  if (f.id == QLatin1String("contrast"))
    return QStringLiteral("eq=contrast=%1").arg(0.8 + amt * 0.8, 0, 'f', 2);
  if (f.id == QLatin1String("brightness"))
    return QStringLiteral("eq=brightness=%1").arg((amt - 0.5) * 0.24, 0, 'f', 3);
  if (f.id == QLatin1String("lut3d")) {
    if (!lutPathSafe(f.path))
      return {};
    QString p = f.path;
    p.replace(QLatin1Char('\\'), QLatin1String("\\\\"));
    return QStringLiteral("lut3d=file=%1").arg(p);
  }
  if (f.id == QLatin1String("chromakey")) {
    const QString hex = sanitizeChromakeyColor(f.color);
    const double sim = qBound(0.02, f.similarity, 0.8);
    const double blend = qBound(0.0, f.blend, 0.5);
    return QStringLiteral("chromakey=0x%1:%2:%3,despill=type=%4:mix=0.5")
        .arg(hex)
        .arg(sim, 0, 'f', 3)
        .arg(blend, 0, 'f', 3)
        .arg(hex.mid(4, 2).toInt(nullptr, 16) > hex.mid(2, 2).toInt(nullptr, 16)
                 ? QStringLiteral("blue")
                 : QStringLiteral("green"));
  }
  return {};
}

inline QString filtersVf(const QVector<ClipFilter> &filters) {
  QStringList parts;
  for (const ClipFilter &f : filters) {
    const QString vf = filterVf(f);
    if (!vf.isEmpty())
      parts << vf;
  }
  return parts.join(QLatin1Char(','));
}

inline QString legacyFilterId(const QString &name) {
  if (name == QStringLiteral("Desenfoque"))
    return QStringLiteral("blur");
  if (name == QStringLiteral("Viñeta"))
    return QStringLiteral("vignette");
  if (name == QStringLiteral("Nitidez"))
    return QStringLiteral("sharpen");
  if (name == QStringLiteral("Contraste"))
    return QStringLiteral("contrast");
  if (name == QStringLiteral("Brillo"))
    return QStringLiteral("brightness");
  if (name.contains(QStringLiteral("B/N")) || name == QStringLiteral("bw"))
    return QStringLiteral("bw");
  return {};
}

inline void syncEffectsFromTransition(TimelineClip &c) {
  QStringList kept;
  for (const QString &e : c.effects) {
    if (isTransitionId(e))
      continue;
    if (!legacyFilterId(e).isEmpty())
      continue;
    kept << e;
  }
  if (!c.transition.id.isEmpty())
    kept.prepend(c.transition.id);
  for (const ClipFilter &f : c.filters) {
    if (f.id == QLatin1String("blur"))
      kept << QStringLiteral("Desenfoque");
    else if (f.id == QLatin1String("vignette"))
      kept << QStringLiteral("Viñeta");
  }
  c.effects = kept;
}

inline void migrateLegacyEffects(TimelineClip &c) {
  if (!c.transition.id.isEmpty() || !c.filters.isEmpty())
    return;
  QString trans;
  QVector<ClipFilter> fx;
  for (const QString &e : c.effects) {
    if (isTransitionId(e) && trans.isEmpty())
      trans = e;
    const QString fid = legacyFilterId(e);
    if (!fid.isEmpty()) {
      ClipFilter f;
      f.id = fid;
      fx.push_back(f);
    }
  }
  c.transition.id = trans;
  if (!trans.isEmpty())
    c.transition.duration = kDefaultTransitionDur;
  c.filters = fx;
}

inline bool clipTransformIdentity(const ClipTransform &t) {
  return qAbs(t.x) < 1e-4 && qAbs(t.y) < 1e-4 && qAbs(t.w - 1.0) < 1e-4 && qAbs(t.h - 1.0) < 1e-4 &&
         qAbs(t.rotation) < 1e-3 && qAbs(t.opacity - 1.0) < 1e-3 && qAbs(t.scale - 1.0) < 1e-3;
}

inline QString outgoingTransitionId(const TimelineClip &c) {
  if (!c.transition.id.isEmpty())
    return c.transition.id;
  for (const QString &e : c.effects) {
    if (isTransitionId(e))
      return e;
  }
  return {};
}

inline double outgoingTransitionDuration(const TimelineClip &c) {
  if (!c.transition.id.isEmpty() || !c.effects.isEmpty()) {
    if (c.transition.duration > 0.0)
      return clampTransitionDuration(c.transition.duration);
  }
  const QString id = outgoingTransitionId(c);
  if (id.isEmpty())
    return 0.0;
  return kDefaultTransitionDur;
}

} // namespace vs
