#include "ui/MainWindow.h"
#include "engine/EngineBridge.h"
#include "ui/Theme.h"

#include <QApplication>
#include <QCoreApplication>
#include <QFile>
#include <QFileInfo>
#include <QFont>
#include <QFontDatabase>
#include <QLocale>
#include <QMessageBox>
#include <clocale>

static void loadFonts(QApplication &app) {
  const QStringList embedded = {
      QStringLiteral(":/fonts/Inter-Regular.ttf"),
      QStringLiteral(":/fonts/Inter-Medium.ttf"),
      QStringLiteral(":/fonts/Inter-SemiBold.ttf"),
  };
  for (const QString &p : embedded)
    QFontDatabase::addApplicationFont(p);

  QFont f(QStringLiteral("Inter"));
  if (!QFontDatabase().hasFamily(QStringLiteral("Inter")))
    f = QFont(QStringLiteral("Noto Sans"));
  if (!QFontDatabase().hasFamily(f.family()))
    f = QFont(QStringLiteral("sans-serif"));
  f.setPixelSize(13);
  app.setFont(f);
}

static QByteArray readThemeBytes() {
  QFile f(QStringLiteral(":/theme.qss"));
  if (f.open(QIODevice::ReadOnly | QIODevice::Text))
    return f.readAll();
  const QStringList candidates = {
      QStringLiteral("resources/theme.qss"),
      QCoreApplication::applicationDirPath() + QStringLiteral("/../resources/theme.qss"),
  };
  for (const QString &p : candidates) {
    QFile disk(p);
    if (disk.open(QIODevice::ReadOnly | QIODevice::Text))
      return disk.readAll();
  }
  return {};
}

static void loadTheme(QApplication &app) {
  const QByteArray raw = readThemeBytes();
  if (raw.isEmpty())
    return;
  app.setStyleSheet(vs::theme::applyTokens(QString::fromUtf8(raw)));
}

int main(int argc, char *argv[]) {
  setlocale(LC_NUMERIC, "C");
  qputenv("LC_NUMERIC", QByteArrayLiteral("C"));

  QApplication app(argc, argv);
  vs::theme::installClickableCursors(app);
  QLocale::setDefault(QLocale(QLocale::Spanish, QLocale::Spain));
  QApplication::setApplicationName(QStringLiteral("Video Studio"));
  QApplication::setOrganizationName(QStringLiteral("VideoStudio"));
  QApplication::setApplicationVersion(QStringLiteral("0.2.0"));
  loadFonts(app);
  loadTheme(app);

  if (!EngineBridge::init()) {
    QMessageBox::critical(
        nullptr, QStringLiteral("Video Studio"),
        QStringLiteral("No se pudo inicializar el motor:\n%1").arg(EngineBridge::lastError()));
    return 1;
  }

  const QStringList args = QCoreApplication::arguments();
  for (int i = 1; i < args.size(); ++i) {
    const QString a = args.at(i);
    if (a.startsWith(QLatin1Char('-')))
      continue;
    if (!a.endsWith(QStringLiteral(".vstudio"), Qt::CaseInsensitive))
      continue;
    const QString abs = QFileInfo(a).absoluteFilePath();
    if (!QFileInfo::exists(abs)) {
      QMessageBox::warning(nullptr, QStringLiteral("Video Studio"),
                           QStringLiteral("No se encuentra el proyecto:\n%1").arg(abs));
      break;
    }
    if (!EngineBridge::openProjectPath(abs)) {
      QMessageBox::warning(
          nullptr, QStringLiteral("Video Studio"),
          QStringLiteral("No se pudo abrir el proyecto:\n%1").arg(EngineBridge::lastError()));
    }
    break;
  }

  MainWindow w;
  w.show();
  return app.exec();
}
