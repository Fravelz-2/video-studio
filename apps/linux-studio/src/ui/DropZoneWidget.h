#pragma once

#include <QFrame>

class QLabel;
class QVBoxLayout;

class DropZoneWidget : public QFrame {
  Q_OBJECT
public:
  enum class Mode { EmptyProminent, CompactFooter };

  explicit DropZoneWidget(QWidget *parent = nullptr);
  void setHint(const QString &text);
  void setSubtitle(const QString &text);
  void setMode(Mode mode);
  void setAssetName(const QString &name);
  void clearAsset();

signals:
  void filesDropped(const QStringList &paths);
  void importClicked();

protected:
  void dragEnterEvent(QDragEnterEvent *event) override;
  void dragLeaveEvent(QDragLeaveEvent *event) override;
  void dropEvent(QDropEvent *event) override;
  void mousePressEvent(QMouseEvent *event) override;
  void keyPressEvent(QKeyEvent *event) override;

private:
  void applyMode();
  void setHover(bool on);

  QVBoxLayout *m_layout = nullptr;
  QLabel *m_icon = nullptr;
  QLabel *m_hint = nullptr;
  QLabel *m_subtitle = nullptr;
  QLabel *m_asset = nullptr;
  Mode m_mode = Mode::EmptyProminent;
  bool m_hasAsset = false;
};
