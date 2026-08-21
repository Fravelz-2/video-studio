#pragma once

#include <QAbstractSpinBox>
#include <QApplication>
#include <QCoreApplication>
#include <QDir>
#include <QFileInfo>
#include <QLineEdit>
#include <QPlainTextEdit>
#include <QString>
#include <QStringList>
#include <QTextEdit>
#include <QWidget>

namespace mainwindow_detail {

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
