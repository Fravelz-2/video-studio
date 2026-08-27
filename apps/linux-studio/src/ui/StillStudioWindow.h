#pragma once

#include <QMainWindow>
#include <QString>

class StillPanel;
class StillWorkspace;
class QSplitter;
class QCloseEvent;

/// Satellite photo editor: same process/project as the NLE, own window.
class StillStudioWindow : public QMainWindow {
  Q_OBJECT
public:
  explicit StillStudioWindow(QWidget *parent = nullptr);
  void refreshAssets();

signals:
  void mediaAdded();

protected:
  void closeEvent(QCloseEvent *event) override;

private:
  /// Probes `assetId` off the UI thread; ffprobe can stall for seconds.
  void loadAssetDuration(const QString &assetId);
  void applyAssetDuration(double durationSec);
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
  quint64 m_durationSeq = 0;
};
