#pragma once

#include <QTabWidget>

class QPlainTextEdit;
class QListWidget;
class QSlider;

/// Subtítulos, títulos de canvas y volumen de preview.
class StudioSidePanels : public QTabWidget {
  Q_OBJECT
public:
  explicit StudioSidePanels(QWidget *parent = nullptr);
  void setCaptionsText(const QString &srt);
  QString captionsText() const;
  int voiceMix() const;

signals:
  void captionsChanged(const QString &srt);
  void elementAddRequested(const QString &kind);
  void mixChanged(double voicePct);

private:
  QPlainTextEdit *m_captions = nullptr;
  QListWidget *m_elements = nullptr;
  QSlider *m_voice = nullptr;
};
