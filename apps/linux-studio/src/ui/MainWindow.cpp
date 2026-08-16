#include "ui/MainWindow.h"
#include "engine/EngineBridge.h"

#include <QLabel>
#include <QVBoxLayout>
#include <QWidget>
#include <QStatusBar>

MainWindow::MainWindow(QWidget *parent) : QMainWindow(parent) {
  setWindowTitle(QStringLiteral("Video Studio — Linux"));
  resize(1280, 720);

  auto *central = new QWidget(this);
  auto *layout = new QVBoxLayout(central);
  auto *title = new QLabel(QStringLiteral("Video Studio"), central);
  title->setAlignment(Qt::AlignCenter);
  QFont f = title->font();
  f.setPointSize(28);
  f.setBold(true);
  title->setFont(f);

  auto *hint = new QLabel(
      QStringLiteral("Motor Rust + Qt 6 — offline · proxy scrub · VAAPI/NVENC"),
      central);
  hint->setAlignment(Qt::AlignCenter);
  hint->setStyleSheet(QStringLiteral("color: #8a8a8a;"));

  layout->addStretch();
  layout->addWidget(title);
  layout->addWidget(hint);
  layout->addStretch();
  setCentralWidget(central);

  const QString enc = EngineBridge::hwEncoder();
  const QString root = EngineBridge::dataRoot();
  statusBar()->showMessage(
      QStringLiteral("engine %1 · encoder %2 · data %3")
          .arg(EngineBridge::version(), enc.isEmpty() ? QStringLiteral("?") : enc,
               root.isEmpty() ? QStringLiteral("?") : root));
}
