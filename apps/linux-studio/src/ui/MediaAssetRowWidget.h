#pragma once

#include <QFrame>
#include <QString>

class QLabel;

class MediaAssetRowWidget : public QFrame {
  Q_OBJECT
public:
  explicit MediaAssetRowWidget(QWidget *parent = nullptr);

  void setAsset(const QString &name, const QString &kindLabel, const QString &metaLabel);
  void setThumbPath(const QString &path);
  void setSelected(bool on);
  void setHovered(bool on);
  void setMissing(bool on);

private:
  QLabel *m_thumb = nullptr;
  QLabel *m_name = nullptr;
  QLabel *m_meta = nullptr;
};
