#include "ui/TransportBar.h"
#include "ui/IconButton.h"

#include <QComboBox>
#include <QHBoxLayout>
#include <QLabel>
#include <QSlider>
#include <QVBoxLayout>

TransportBar::TransportBar(QWidget *parent) : QWidget(parent) {
  setObjectName(QStringLiteral("TransportBar"));
  auto *root = new QVBoxLayout(this);
  root->setContentsMargins(8, 6, 8, 6);
  root->setSpacing(6);
  m_scrub = new QSlider(Qt::Horizontal, this);
  m_scrub->setRange(0, 1000);
  auto *row = new QHBoxLayout();
  row->setSpacing(6);
  m_play = new IconButton(QStringLiteral(":/icons/play.svg"), this);
  m_play->setVariant(IconButton::Accent);
  m_play->setCircular(true);
  m_play->setFixedSize(36, 36);
  m_play->setToolTip(QStringLiteral("Reproducir / Pausa (Espacio)"));
  auto *back = new IconButton(QStringLiteral(":/icons/skip-back.svg"), this);
  back->setVariant(IconButton::Muted);
  back->setToolTip(QStringLiteral("−5 s"));
  auto *fwd = new IconButton(QStringLiteral(":/icons/skip-forward.svg"), this);
  fwd->setVariant(IconButton::Muted);
  fwd->setToolTip(QStringLiteral("+5 s"));
  m_loop = new IconButton(QStringLiteral(":/icons/repeat.svg"), this);
  m_loop->setVariant(IconButton::Muted);
  m_loop->setCheckable(true);
  m_loop->setToolTip(QStringLiteral("Bucle"));
  m_timeLabel = new QLabel(QStringLiteral("0:00 / 0:00"), this);
  m_timeLabel->setObjectName(QStringLiteral("MonoLabel"));
  m_speed = new QComboBox(this);
  m_speed->addItem(QStringLiteral("0.5×"), 0.5);
  m_speed->addItem(QStringLiteral("1×"), 1.0);
  m_speed->addItem(QStringLiteral("1.5×"), 1.5);
  m_speed->addItem(QStringLiteral("2×"), 2.0);
  m_speed->setCurrentIndex(1);
  m_speed->setFixedWidth(64);
  row->addWidget(m_play);
  row->addWidget(back);
  row->addWidget(fwd);
  row->addWidget(m_loop);
  row->addWidget(m_timeLabel);
  row->addStretch();
  row->addWidget(m_speed);
  root->addWidget(m_scrub);
  root->addLayout(row);
  m_fileCaption = new QLabel(this);
  m_fileCaption->setObjectName(QStringLiteral("MutedLabel"));
  m_fileCaption->setWordWrap(true);
  root->addWidget(m_fileCaption);
  connect(m_play, &QToolButton::clicked, this, &TransportBar::playPauseClicked);
  connect(back, &QToolButton::clicked, this, &TransportBar::skipBackClicked);
  connect(fwd, &QToolButton::clicked, this, &TransportBar::skipForwardClicked);
  connect(m_loop, &QToolButton::toggled, this, &TransportBar::loopToggled);
}

void TransportBar::setFileCaption(const QString &name) {
  if (!m_fileCaption)
    return;
  if (name.isEmpty()) {
    m_fileCaption->clear();
    return;
  }
  m_fileCaption->setText(QStringLiteral("Viendo %1, no la secuencia").arg(name));
}
