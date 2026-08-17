#pragma once

#include <QColor>

namespace vs::theme {

inline QColor background() { return QColor("#050505"); }
inline QColor panel() { return QColor("#121214"); }
inline QColor panelElevated() { return QColor("#1a1a1e"); }
inline QColor foreground() { return QColor("#f2f2f5"); }
inline QColor muted() { return QColor("#8b8b96"); }
inline QColor border() { return QColor("#2a2a30"); }
inline QColor accent() { return QColor("#a855f7"); }
inline QColor accentHover() { return QColor("#9333ea"); }
inline QColor accentSoft() { return QColor("#3b1f5c"); }
inline QColor audio() { return QColor("#22c55e"); }
inline QColor audioSoft() { return QColor("#14532d"); }
inline QColor danger() { return QColor("#f07178"); }
inline QColor ok() { return QColor("#7fd962"); }
inline QColor disabledBg() { return QColor("#16161a"); }
inline QColor disabledText() { return QColor("#5c5c66"); }
inline QColor trackBg() { return QColor("#1a1a1e"); }
inline QColor rulerTick() { return QColor("#5a5a66"); }

constexpr int regionPad = 8;
constexpr int chromePadX = 20;
constexpr int chromePadY = 12;
constexpr int railWidth = 112;
constexpr int railItemH = 52;
constexpr int railIconSz = 20;
constexpr int railPad = 6;
constexpr int railLogoSz = 32;
constexpr int catalogDefault = 340;
constexpr int catalogMin = 260;
constexpr int catalogMax = 520;
constexpr int inspectorDefault = 300;
constexpr int inspectorMin = 240;
constexpr int inspectorMax = 480;
constexpr int timelineDefault = 360;
constexpr int timelineMin = 180;
constexpr int timelineMax = 640;
constexpr int trackRowH = 88;
constexpr int clipBodyH = 76;
constexpr int clipPadTop = 6;
constexpr int trackLabelW = 144;
constexpr int rulerH = 22;
constexpr int toolbarH = 36;
constexpr int statusBarH = 28;

} // namespace vs::theme
