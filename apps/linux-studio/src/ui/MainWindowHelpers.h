#pragma once

#include "ui/Theme.h"

#include <QAbstractSpinBox>
#include <QApplication>
#include <QCoreApplication>
#include <QDir>
#include <QFileInfo>
#include <QLineEdit>
#include <QPlainTextEdit>
#include <QSizePolicy>
#include <QSplitter>
#include <QStackedWidget>
#include <QString>
#include <QStringList>
#include <QTextEdit>
#include <QtMath>
#include <QWidget>

namespace mainwindow_detail {

/// Ritmo del timer de proxies/jobs: rápido cuando hay algo en vuelo, lento en
/// reposo. Cada tick cuesta una consulta FFI+SQLite.
constexpr int kProxyPollBusyMs = 1200;
constexpr int kProxyPollIdleMs = 5000;

enum RailPage : int {
  RailMedios = 0,
  RailFondo = 1,
  RailTextos = 2,
  RailEfectos = 3,
  RailGrabar = 4,
  RailAuto = 5,
};

inline bool focusIsTextInput() {
  QWidget *w = QApplication::focusWidget();
  return qobject_cast<QLineEdit *>(w) || qobject_cast<QPlainTextEdit *>(w) ||
         qobject_cast<QTextEdit *>(w) || qobject_cast<QAbstractSpinBox *>(w);
}

/// QStackedLayout min/sizeHint is max of ALL pages. Fat catalog pages must not
/// pin the splitter pane after the user leaves that rail.
inline void ignoreStackedSizeHints(QStackedWidget *stack) {
  if (!stack)
    return;
  for (int i = 0; i < stack->count(); ++i) {
    if (QWidget *w = stack->widget(i))
      w->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Ignored);
  }
}

inline bool visibleSplitterSizesSane(const QSplitter *sp, const QList<int> &mins) {
  if (!sp || mins.size() != sp->count())
    return false;
  const QList<int> sizes = sp->sizes();
  if (sizes.size() != mins.size())
    return false;
  for (int i = 0; i < sizes.size(); ++i) {
    QWidget *w = sp->widget(i);
    if (!w || w->isHidden())
      continue;
    if (sizes[i] < mins[i])
      return false;
  }
  return true;
}

inline bool nleCenterLayoutSane(const QSplitter *sp) {
  return visibleSplitterSizesSane(
      sp, {vs::theme::catalogMin, 200, vs::theme::inspectorMin});
}

inline bool nleVerticalLayoutSane(const QSplitter *sp) {
  return visibleSplitterSizesSane(sp, {200, vs::theme::timelineMin});
}

/// Scale `wanted` to the splitter's current extent. Hidden panes stay 0.
/// Visible panes keep `mins` when budget allows; the splitter widget is not grown.
inline QList<int> fitSplitterSizes(const QSplitter *sp, const QList<int> &wanted,
                                   const QList<int> &mins) {
  if (!sp || wanted.size() != sp->count() || mins.size() != wanted.size())
    return wanted;
  const bool vert = sp->orientation() == Qt::Vertical;
  const int extent = vert ? sp->height() : sp->width();
  int visible = 0;
  for (int i = 0; i < sp->count(); ++i) {
    QWidget *w = sp->widget(i);
    if (w && !w->isHidden())
      ++visible;
  }
  const int handles = visible > 1 ? (visible - 1) * sp->handleWidth() : 0;
  const int budget = qMax(0, extent - handles);

  QList<int> out(wanted.size(), 0);
  int wantSum = 0;
  for (int i = 0; i < wanted.size(); ++i) {
    QWidget *w = sp->widget(i);
    if (!w || w->isHidden())
      continue;
    out[i] = qMax(1, wanted[i]);
    wantSum += out[i];
  }
  if (budget <= 0 || wantSum <= 0)
    return out;

  int assigned = 0;
  int lastVis = -1;
  for (int i = 0; i < out.size(); ++i) {
    QWidget *w = sp->widget(i);
    if (!w || w->isHidden())
      continue;
    lastVis = i;
    out[i] = qMax(1, int(qRound(double(out[i]) * budget / double(wantSum))));
    assigned += out[i];
  }
  if (lastVis >= 0)
    out[lastVis] += budget - assigned;

  for (int i = 0; i < out.size(); ++i) {
    QWidget *w = sp->widget(i);
    if (!w || w->isHidden())
      continue;
    if (out[i] < mins[i])
      out[i] = mins[i];
  }
  int sum = 0;
  for (int v : out)
    sum += v;
  int extra = sum - budget;
  for (int i = 0; extra > 0 && i < out.size(); ++i) {
    QWidget *w = sp->widget(i);
    if (!w || w->isHidden())
      continue;
    const int room = out[i] - mins[i];
    if (room <= 0)
      continue;
    const int take = qMin(room, extra);
    out[i] -= take;
    extra -= take;
  }
  if (extra > 0 && lastVis >= 0) {
    out[lastVis] = qMax(mins[lastVis], out[lastVis] - extra);
  }
  return out;
}

inline void applyFittedSizes(QSplitter *sp, const QList<int> &wanted, const QList<int> &mins) {
  if (!sp)
    return;
  sp->setSizes(fitSplitterSizes(sp, wanted, mins));
}

/// Drop splitter blobs from Foto hide() of NLE children (size 0) and from
/// layoutVersion 2 restores that could not recover after a Wayland/mpv resize.
constexpr int kUiLayoutVersion = 3;

inline QString findSetupSidecarsScript() {
  const QString appDir = QCoreApplication::applicationDirPath();
  const QStringList candidates = {
      QDir(appDir).absoluteFilePath(QStringLiteral("../scripts/setup-sidecars.sh")),
      QDir(appDir).absoluteFilePath(QStringLiteral("../../scripts/setup-sidecars.sh")),
      QDir(appDir).absoluteFilePath(QStringLiteral("../../../scripts/setup-sidecars.sh")),
      QStringLiteral("apps/linux-studio/scripts/setup-sidecars.sh"),
  };
  for (const QString &c : candidates) {
    if (QFileInfo::exists(c))
      return QFileInfo(c).absoluteFilePath();
  }
  return {};
}

} // namespace mainwindow_detail
