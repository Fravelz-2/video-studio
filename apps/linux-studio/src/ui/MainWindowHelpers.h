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
  RailFoto = 6,
};

inline bool focusIsTextInput() {
  QWidget *w = QApplication::focusWidget();
  return qobject_cast<QLineEdit *>(w) || qobject_cast<QPlainTextEdit *>(w) ||
         qobject_cast<QTextEdit *>(w) || qobject_cast<QAbstractSpinBox *>(w);
}

/// QStackedLayout min/sizeHint is max of ALL pages. Fat pages (Foto) must not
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

/// Drop splitter blobs written while Foto hid timeline/inspector (size 0).
constexpr int kUiLayoutVersion = 2;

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
