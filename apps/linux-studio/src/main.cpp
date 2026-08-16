#include "ui/MainWindow.h"
#include "engine/EngineBridge.h"

#include <QApplication>
#include <QMessageBox>
#include <clocale>

int main(int argc, char *argv[]) {
  // libmpv requires C numeric locale.
  setlocale(LC_NUMERIC, "C");
  qputenv("LC_NUMERIC", QByteArrayLiteral("C"));

  QApplication app(argc, argv);
  QApplication::setApplicationName(QStringLiteral("Video Studio"));
  QApplication::setOrganizationName(QStringLiteral("VideoStudio"));
  QApplication::setApplicationVersion(QStringLiteral("0.1.0"));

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
