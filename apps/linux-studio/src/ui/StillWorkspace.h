#pragma once

#include <QWidget>

class StillCanvas;
class QSlider;
class QLabel;
class QPushButton;
class QDoubleSpinBox;

/// Center still mode: canvas + scrub + export actions.
class StillWorkspace : public QWidget {
  Q_OBJECT
public:
  explicit StillWorkspace(QWidget *parent = nullptr);

  StillCanvas *canvas() const { return m_canvas; }

  void setScrubRange(double durationSec);
  void setScrubTime(double sec);
  double scrubTime() const;
  void setExportEnabled(bool on);

signals:
  void scrubChanged(double atSec);
  void grabAtScrub();
  void addToMediaRequested();
  void downloadRequested();

private:
  StillCanvas *m_canvas = nullptr;
  QSlider *m_scrub = nullptr;
  QDoubleSpinBox *m_time = nullptr;
  QLabel *m_durLabel = nullptr;
  QPushButton *m_grab = nullptr;
  QPushButton *m_addMedia = nullptr;
  QPushButton *m_download = nullptr;
  bool m_blockScrub = false;
};
