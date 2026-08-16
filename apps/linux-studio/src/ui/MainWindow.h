#pragma once

#include <QMainWindow>

class QLabel;
class QStatusBar;

class MainWindow : public QMainWindow {
  Q_OBJECT
public:
  explicit MainWindow(QWidget *parent = nullptr);
};
