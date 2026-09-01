#include "ui/MediaAssetRowWidget.h"
#include "ui/IconHelper.h"
#include "ui/Theme.h"

#include <QFileInfo>
#include <QLabel>
#include <QPixmap>
#include <QStyle>
#include <QVBoxLayout>

namespace {
constexpr int kThumbH = 68;
constexpr int kIconSz = 28;

QPixmap coverPixmap(const QPixmap &px, const QSize &sz) {
  if (px.isNull() || sz.isEmpty())
    return px;
  const QPixmap scaled = px.scaled(sz, Qt::KeepAspectRatioByExpanding, Qt::SmoothTransformation);
  const int x = qMax(0, (scaled.width() - sz.width()) / 2);
  const int y = qMax(0, (scaled.height() - sz.height()) / 2);
  return scaled.copy(x, y, sz.width(), sz.height());
}
} // namespace

MediaAssetRowWidget::MediaAssetRowWidget(QWidget *parent) : QFrame(parent) {
  setObjectName(QStringLiteral("MediaAssetRow"));
  setFixedSize(122, 110);
  // El QListWidget inicia el drag; si el marco come el ratón, no hay cursor ni arrastre.
  setAttribute(Qt::WA_TransparentForMouseEvents, true);

  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(6, 6, 6, 6);
  lay->setSpacing(4);

  m_thumb = new QLabel(this);
  m_thumb->setObjectName(QStringLiteral("MediaAssetThumb"));
  m_thumb->setFixedHeight(kThumbH);
  m_thumb->setAlignment(Qt::AlignCenter);
  m_thumb->setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Fixed);
  m_thumb->setPixmap(IconHelper::tintedPixmap(QStringLiteral(":/icons/clapperboard.svg"),
                                              vs::theme::accent(), kIconSz));

  m_name = new QLabel(this);
  m_name->setObjectName(QStringLiteral("EmptyTitle"));
  m_name->setAlignment(Qt::AlignHCenter | Qt::AlignTop);
  m_name->setWordWrap(false);

  m_meta = new QLabel(this);
  m_meta->setObjectName(QStringLiteral("MutedLabel"));
  m_meta->setAlignment(Qt::AlignHCenter);
  m_meta->setWordWrap(false);

  lay->addWidget(m_thumb);
  lay->addWidget(m_name);
  lay->addWidget(m_meta);
}

void MediaAssetRowWidget::setAsset(const QString &name, const QString &kindLabel,
                                   const QString &metaLabel) {
  m_name->setToolTip(name);
  setToolTip(name);
  m_name->setText(m_name->fontMetrics().elidedText(name, Qt::ElideMiddle, width() - 16));
  m_meta->setText(m_meta->fontMetrics().elidedText(
      QStringLiteral("%1 · %2").arg(kindLabel, metaLabel), Qt::ElideRight, width() - 16));

  QString icon = QStringLiteral(":/icons/clapperboard.svg");
  QColor iconColor = vs::theme::accent();
  if (kindLabel == QLatin1String("audio") || kindLabel == QLatin1String("Audio")) {
    icon = QStringLiteral(":/icons/music.svg");
    iconColor = vs::theme::audio();
  } else if (kindLabel.startsWith(QStringLiteral("imag"))) {
    icon = QStringLiteral(":/icons/image.svg");
    iconColor = vs::theme::muted();
  }
  m_thumb->setPixmap(IconHelper::tintedPixmap(icon, iconColor, kIconSz));
}

void MediaAssetRowWidget::setThumbPath(const QString &path) {
  if (path.isEmpty() || !QFileInfo::exists(path))
    return;
  QPixmap px(path);
  if (px.isNull())
    return;
  const QSize sz(qMax(1, width() - 12), kThumbH);
  m_thumb->setPixmap(coverPixmap(px, sz));
  m_thumb->setScaledContents(false);
}

void MediaAssetRowWidget::setSelected(bool on) {
  setProperty("selected", on);
  style()->unpolish(this);
  style()->polish(this);
}

void MediaAssetRowWidget::setHovered(bool on) {
  if (property("hovered").toBool() == on)
    return;
  setProperty("hovered", on);
  style()->unpolish(this);
  style()->polish(this);
}

void MediaAssetRowWidget::setMissing(bool on) {
  if (property("missing").toBool() == on)
    return;
  setProperty("missing", on);
  style()->unpolish(this);
  style()->polish(this);
}
