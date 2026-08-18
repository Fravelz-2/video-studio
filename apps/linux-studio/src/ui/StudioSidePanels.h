#pragma once

#include <QTabWidget>

class QPlainTextEdit;
class QSlider;
class QLabel;

/// Títulos de canvas, subtítulos SRT y volumen de voz (preview y export).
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

signals:
  void captionsChanged(const QString &srt);
  void elementAddRequested(const QString &kind);
  void mixChanged(double voicePct);

private:
  QPlainTextEdit *m_captions = nullptr;
  QLabel *m_srtError = nullptr;
  QSlider *m_voice = nullptr;
  QLabel *m_voiceValue = nullptr;
};
