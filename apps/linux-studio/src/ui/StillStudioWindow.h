#pragma once

#include <QMainWindow>
#include <QString>

class StillPanel;
class StillWorkspace;
class QSplitter;

/// Satellite photo editor: same process/project as the NLE, own window.
class StillStudioWindow : public QMainWindow {
  Q_OBJECT
public:
  explicit StillStudioWindow(QWidget *parent = nullptr);
  void refreshAssets();

signals:
  void mediaAdded();

private:
  void grabAt(double atSec);
  void addOverlay(const QString &kind);
  void removeOverlay();
  void applyOverlayProps();
  void addToMedia();
  void download();
  void setNotice(const QString &text);

  StillPanel *m_panel = nullptr;
  StillWorkspace *m_workspace = nullptr;
  class QLabel *m_notice = nullptr;
  quint64 m_grabSeq = 0;
};
