#include "ui/MainWindow.h"
#include "engine/EngineBridge.h"

#include <QApplication>
#include <QCoreApplication>
#include <QFile>
#include <QFont>
#include <QFontDatabase>
#include <QMessageBox>
#include <clocale>

static void loadFonts(QApplication &app) {
  QFont f(QStringLiteral("Inter"));
  if (!QFontDatabase().hasFamily(QStringLiteral("Inter")))
    f = QFont(QStringLiteral("Segoe UI"));
  f.setPointSize(10);
  app.setFont(f);
}

static void loadTheme(QApplication &app) {
  QFile f(QStringLiteral(":/theme.qss"));
  if (f.open(QIODevice::ReadOnly | QIODevice::Text)) {
    app.setStyleSheet(QString::fromUtf8(f.readAll()));
    return;
  }
  // Fallback: path next to binary / source tree
  const QStringList candidates = {
      QStringLiteral("resources/theme.qss"),
      QCoreApplication::applicationDirPath() + QStringLiteral("/../resources/theme.qss"),
  };
  for (const QString &p : candidates) {
    QFile disk(p);
    if (disk.open(QIODevice::ReadOnly | QIODevice::Text)) {
      app.setStyleSheet(QString::fromUtf8(disk.readAll()));
      return;
    }
  }
}

int main(int argc, char *argv[]) {
  setlocale(LC_NUMERIC, "C");
  qputenv("LC_NUMERIC", QByteArrayLiteral("C"));

  QApplication app(argc, argv);
  QApplication::setApplicationName(QStringLiteral("Video Studio"));
  QApplication::setOrganizationName(QStringLiteral("VideoStudio"));
  QApplication::setApplicationVersion(QStringLiteral("0.2.0"));
  loadFonts(app);
  loadTheme(app);

  if (!EngineBridge::init()) {
    QMessageBox::critical(
        nullptr, QStringLiteral("Video Studio"),
        QStringLiteral("No se pudo inicializar el motor:\n%1")
            .arg(EngineBridge::lastError()));
    return 1;
  }

  MainWindow w;
  w.show();
  return app.exec();
}
