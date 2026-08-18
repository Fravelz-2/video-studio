#pragma once

#include <QWidget>

class QSlider;
class QLabel;
class QComboBox;
class IconButton;

class TransportBar : public QWidget {
  Q_OBJECT
public:
  explicit TransportBar(QWidget *parent = nullptr);
  QSlider *scrub() const { return m_scrub; }
  QLabel *timeLabel() const { return m_timeLabel; }
  IconButton *playButton() const { return m_play; }
  IconButton *loopButton() const { return m_loop; }
  QComboBox *speedCombo() const { return m_speed; }

  void setFileCaption(const QString &name);
  void setSourceClock(const QString &text);
  void setCutClock(const QString &text);
  void setProxyBadge(const QString &text);

signals:
  void playPauseClicked();
  void skipBackClicked();
  void skipForwardClicked();
  void loopToggled(bool on);

private:
  QSlider *m_scrub = nullptr;
  QLabel *m_timeLabel = nullptr;
  QLabel *m_cutLabel = nullptr;
  QLabel *m_badge = nullptr;
  IconButton *m_play = nullptr;
  IconButton *m_loop = nullptr;
  QComboBox *m_speed = nullptr;
  QLabel *m_fileCaption = nullptr;
};
