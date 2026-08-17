#pragma once

#include <QTabWidget>

class QPlainTextEdit;
class QListWidget;
class QSlider;

/// Captions / Elements / Backgrounds / Audio mix panels (Phase 6).
class StudioSidePanels : public QTabWidget {
  Q_OBJECT
public:
  explicit StudioSidePanels(QWidget *parent = nullptr);
  void setCaptionsText(const QString &srt);
  QString captionsText() const;
  int voiceMix() const;
  int musicMix() const;

signals:
  void captionsChanged(const QString &srt);
  void elementAddRequested(const QString &kind);
  void backgroundSelected(const QString &path);
  void mixChanged(double voiceDb, double musicDb);

private:
  QPlainTextEdit *m_captions = nullptr;
  QListWidget *m_elements = nullptr;
  QListWidget *m_backgrounds = nullptr;
  QSlider *m_voice = nullptr;
  QSlider *m_music = nullptr;
};
