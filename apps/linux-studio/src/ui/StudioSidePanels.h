#pragma once

#include <QTabWidget>

class QPlainTextEdit;
class QSlider;
class QLabel;
class QComboBox;

/// Títulos de canvas, subtítulos SRT y volúmenes de voz/música (preview y export).
class StudioSidePanels : public QTabWidget {
  Q_OBJECT
public:
  explicit StudioSidePanels(QWidget *parent = nullptr);
  void setCaptionsText(const QString &srt);
  void setCaptionsError(const QString &err);
  void showCaptionsTab();
  QString captionsText() const;
  int voiceMix() const;
  void setVoiceMix(int pct);
  int musicMix() const;
  void setMusicMix(int pct);
  QString titleStyle() const;

signals:
  void captionsChanged(const QString &srt);
  void captionsLoadRequested();
  void elementAddRequested(const QString &kind);
  void mixChanged();

private:
  QPlainTextEdit *m_captions = nullptr;
  QLabel *m_srtError = nullptr;
  QSlider *m_voice = nullptr;
  QLabel *m_voiceValue = nullptr;
  QSlider *m_music = nullptr;
  QLabel *m_musicValue = nullptr;
  QComboBox *m_titleStyle = nullptr;
};
