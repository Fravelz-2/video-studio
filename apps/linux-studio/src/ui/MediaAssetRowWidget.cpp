#include "ui/MediaAssetRowWidget.h"
#include "ui/IconHelper.h"
#include "ui/Theme.h"

#include <QFileInfo>
#include <QLabel>
#include <QPixmap>
#include <QStyle>
#include <QHBoxLayout>
#include <QVBoxLayout>

MediaAssetRowWidget::MediaAssetRowWidget(QWidget *parent) : QFrame(parent) {
  setObjectName(QStringLiteral("MediaAssetRow"));
  auto *lay = new QHBoxLayout(this);
  lay->setContentsMargins(8, 6, 8, 6);
  lay->setSpacing(8);

  m_thumb = new QLabel(this);
  m_thumb->setObjectName(QStringLiteral("MediaAssetThumb"));
  m_thumb->setFixedSize(80, 45);
  m_thumb->setAlignment(Qt::AlignCenter);
  m_thumb->setPixmap(
      IconHelper::tintedPixmap(QStringLiteral(":/icons/clapperboard.svg"), vs::theme::accent(), 18));

  auto *textCol = new QVBoxLayout;
  textCol->setSpacing(2);
  m_name = new QLabel(this);
  m_name->setObjectName(QStringLiteral("EmptyTitle"));
  m_meta = new QLabel(this);
  m_meta->setObjectName(QStringLiteral("MutedLabel"));
  textCol->addWidget(m_name);
  textCol->addWidget(m_meta);

  lay->addWidget(m_thumb);
  lay->addLayout(textCol, 1);
}

void MediaAssetRowWidget::setAsset(const QString &name, const QString &kindLabel,
                                   const QString &metaLabel) {
  m_name->setText(name);
  m_meta->setText(QStringLiteral("%1 · %2").arg(kindLabel, metaLabel));

  QString icon = QStringLiteral(":/icons/clapperboard.svg");
  QColor iconColor = vs::theme::accent();
  if (kindLabel == QLatin1String("audio") || kindLabel == QLatin1String("Audio")) {
    icon = QStringLiteral(":/icons/music.svg");
    iconColor = vs::theme::audio();
  } else if (kindLabel.startsWith(QStringLiteral("imag"))) {
    icon = QStringLiteral(":/icons/image.svg");
    iconColor = vs::theme::muted();
  }
  m_thumb->setPixmap(IconHelper::tintedPixmap(icon, iconColor, 18));
}

void MediaAssetRowWidget::setThumbPath(const QString &path) {
  if (path.isEmpty() || !QFileInfo::exists(path))
    return;
  QPixmap px(path);
  if (px.isNull())
    return;
  m_thumb->setPixmap(px.scaled(80, 45, Qt::KeepAspectRatioByExpanding, Qt::SmoothTransformation));
  m_thumb->setScaledContents(false);
}

void MediaAssetRowWidget::setSelected(bool on) {
  setProperty("selected", on);
  style()->unpolish(this);
  style()->polish(this);
}
