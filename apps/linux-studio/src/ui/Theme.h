#pragma once

#include <QApplication>
#include <QAbstractButton>
#include <QCheckBox>
#include <QColor>
#include <QComboBox>
#include <QHash>
#include <QProxyStyle>
#include <QPushButton>
#include <QSplitterHandle>
#include <QString>
#include <QStyle>
#include <QVariant>
#include <QTabBar>
#include <QTabWidget>
#include <QToolButton>
#include <QWidget>

namespace vs::theme {

inline QColor background() { return QColor("#000000"); }
inline QColor panel() { return QColor("#141418"); }
inline QColor panelElevated() { return QColor("#1c1c22"); }
inline QColor foreground() { return QColor("#f4f4f7"); }
inline QColor muted() { return QColor("#9a9aa6"); }
inline QColor border() { return QColor("#2a2a32"); }
/// Borde en hover: un paso más claro que `border`.
inline QColor borderStrong() { return QColor("#3a3a42"); }
inline QColor accent() { return QColor("#a855f7"); }
inline QColor accentHover() { return QColor("#9333ea"); }
inline QColor accentSoft() { return QColor("#2a1840"); }
inline QColor videoClip() { return QColor("#3d4a7a"); }
inline QColor videoClipBorder() { return QColor("#8b9cff"); }
inline QColor audio() { return QColor("#2dd4a0"); }
inline QColor audioSoft() { return QColor("#0f3d32"); }
inline QColor danger() { return QColor("#f07178"); }
inline QColor dangerHover() { return QColor("#ff8a90"); }
/// Texto sobre relleno accent / danger: fijo, no sigue al resto de la paleta.
inline QColor onAccent() { return QColor("#ffffff"); }
inline QColor onDanger() { return QColor("#14080a"); }
inline QColor ok() { return QColor("#7fd962"); }
inline QColor disabledBg() { return QColor("#16161a"); }
inline QColor disabledText() { return QColor("#5c5c66"); }
inline QColor trackBg() { return QColor("#1c1c22"); }
inline QColor rulerTick() { return QColor("#5a5a66"); }
inline QColor gapHatch() { return QColor("#2a2a32"); }
inline QColor marker() { return QColor(220, 180, 60); }
inline QColor canvasVoid() { return QColor("#0a0a0c"); }
inline QColor toggleTrackOff() { return QColor("#3a3a42"); }
inline QColor scrim() { return QColor(0, 0, 0, 140); }
/// Scrim del letterbox: más opaco que el genérico para que el marco de export
/// destaque sobre el vídeo.
inline QColor scrimStrong() { return QColor(0, 0, 0, 175); }
inline QColor shadowInk() { return QColor(0, 0, 0, 180); }
inline QColor hover() { return QColor("#222228"); }
inline QColor pressed() { return QColor("#18181c"); }
inline QColor previewVoid() { return QColor("#16161b"); }
inline QColor wellBg() { return QColor("#25252b"); }

constexpr int regionPad = 0;
constexpr int regionGap = 8;
constexpr int regionRadius = 8;
constexpr int chromePadX = 16;
constexpr int chromePadY = 10;
constexpr int railWidth = 72;
constexpr int railItemH = 56;
constexpr int railIconSz = 20;
constexpr int railPad = 6;
constexpr int railLogoSz = 28;
constexpr int catalogDefault = 280;
constexpr int catalogMin = 240;
constexpr int catalogMax = 480;
constexpr int inspectorDefault = 320;
constexpr int inspectorMin = 240;
constexpr int inspectorMax = 480;
constexpr int timelineDefault = 300;
constexpr int timelineMin = 260;
constexpr int timelineMax = 640;
constexpr int trackRowH = 72;
constexpr int clipBodyH = 60;
constexpr int clipPadTop = 6;
constexpr int filmstripTileW = 80;
constexpr int trackLabelW = 108;
constexpr int trackHeaderBtn = 18;
constexpr int rulerH = 24;
constexpr int toolbarH = 36;
constexpr int statusBarH = 32;
/// Zona de import en Medios: vacía vs pie compacto (icono + «Importar»).
constexpr int dropZoneEmptyMinH = 140;
constexpr int dropZoneCompactMinH = 72;
constexpr int trimHandlePx = 6;
constexpr int playheadHitPx = 6;
constexpr int snapPx = 8;

inline QString applyTokens(QString qss) {
  const QHash<QString, QString> tokens = {
      {QStringLiteral("{{bg}}"), background().name()},
      {QStringLiteral("{{panel}}"), panel().name()},
      {QStringLiteral("{{elevated}}"), panelElevated().name()},
      {QStringLiteral("{{fg}}"), foreground().name()},
      {QStringLiteral("{{muted}}"), muted().name()},
      {QStringLiteral("{{border}}"), border().name()},
      {QStringLiteral("{{accent}}"), accent().name()},
      {QStringLiteral("{{accentHover}}"), accentHover().name()},
      {QStringLiteral("{{accentSoft}}"), accentSoft().name()},
      {QStringLiteral("{{danger}}"), danger().name()},
      {QStringLiteral("{{ok}}"), ok().name()},
      {QStringLiteral("{{disabledBg}}"), disabledBg().name()},
      {QStringLiteral("{{disabledText}}"), disabledText().name()},
      {QStringLiteral("{{hover}}"), hover().name()},
      {QStringLiteral("{{pressed}}"), pressed().name()},
      {QStringLiteral("{{borderStrong}}"), borderStrong().name()},
      {QStringLiteral("{{previewVoid}}"), previewVoid().name()},
      {QStringLiteral("{{wellBg}}"), wellBg().name()},
      {QStringLiteral("{{canvasVoid}}"), canvasVoid().name()},
      {QStringLiteral("{{dangerHover}}"), dangerHover().name()},
      {QStringLiteral("{{onAccent}}"), onAccent().name()},
      {QStringLiteral("{{onDanger}}"), onDanger().name()},
      {QStringLiteral("{{regionGap}}"), QString::number(regionGap)},
      {QStringLiteral("{{regionRadius}}"), QString::number(regionRadius)},
      {QStringLiteral("{{dropZoneEmptyMinH}}"), QString::number(dropZoneEmptyMinH)},
      {QStringLiteral("{{dropZoneCompactMinH}}"), QString::number(dropZoneCompactMinH)},
  };
  for (auto it = tokens.cbegin(); it != tokens.cend(); ++it)
    qss.replace(it.key(), it.value());
  return qss;
}

/// Tono semántico de una etiqueta vía QSS (`QLabel[tone="…"]`).
/// Preferir esto a `setStyleSheet` inline: el estilo inline gana siempre y deja
/// al widget fuera del tema.
inline void setTone(QWidget *w, const char *tone) {
  if (!w)
    return;
  const QVariant next = tone ? QVariant(QLatin1String(tone)) : QVariant();
  if (w->property("tone") == next)
    return;
  w->setProperty("tone", next);
  w->style()->unpolish(w);
  w->style()->polish(w);
}

inline void polishTabWidget(QTabWidget *tabs) {
  if (!tabs)
    return;
  tabs->setDocumentMode(true);
  QTabBar *bar = tabs->tabBar();
  bar->setDrawBase(false);
  bar->setExpanding(false);
  bar->setCursor(Qt::PointingHandCursor);
}

/// Qt Style Sheets no aplican cursor; polish en creación de widget.
class ClickableCursorStyle : public QProxyStyle {
public:
  explicit ClickableCursorStyle(QStyle *base = nullptr) : QProxyStyle(base) {}

  void polish(QWidget *widget) override {
    QProxyStyle::polish(widget);
    if (!widget)
      return;
    if (auto *handle = qobject_cast<QSplitterHandle *>(widget)) {
      handle->setCursor(handle->orientation() == Qt::Horizontal ? Qt::SplitHCursor
                                                                : Qt::SplitVCursor);
      return;
    }
    const bool clickable =
        qobject_cast<QPushButton *>(widget) || qobject_cast<QToolButton *>(widget) ||
        qobject_cast<QCheckBox *>(widget) || qobject_cast<QAbstractButton *>(widget) ||
        qobject_cast<QComboBox *>(widget) || qobject_cast<QTabBar *>(widget);
    if (!clickable)
      return;
    widget->setCursor(widget->isEnabled() ? Qt::PointingHandCursor : Qt::ForbiddenCursor);
  }
};

inline void installClickableCursors(QApplication &app) {
  app.setStyle(new ClickableCursorStyle(app.style()));
}

} // namespace vs::theme
