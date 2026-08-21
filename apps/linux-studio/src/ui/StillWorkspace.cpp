#include "ui/StillWorkspace.h"
#include "ui/StillCanvas.h"

#include <QDoubleSpinBox>
#include <QHBoxLayout>
#include <QLabel>
#include <QPushButton>
#include <QSignalBlocker>
#include <QSlider>
#include <QVBoxLayout>
#include <algorithm>
#include <cmath>

StillWorkspace::StillWorkspace(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(0, 0, 0, 0);
  lay->setSpacing(0);

  m_canvas = new StillCanvas(this);
  lay->addWidget(m_canvas, 1);

  auto *bar = new QWidget(this);
  bar->setObjectName(QStringLiteral("StillToolbar"));
  auto *row = new QHBoxLayout(bar);
  row->setContentsMargins(10, 8, 10, 8);
  row->setSpacing(8);

  m_scrub = new QSlider(Qt::Horizontal, bar);
  m_scrub->setRange(0, 1000);
  m_scrub->setToolTip(QStringLiteral("Tiempo en la fuente"));
  m_time = new QDoubleSpinBox(bar);
  m_time->setRange(0.0, 7200.0);
  m_time->setDecimals(2);
  m_time->setSuffix(QStringLiteral(" s"));
  m_time->setFixedWidth(96);
  m_durLabel = new QLabel(QStringLiteral("/ —"), bar);
  m_durLabel->setObjectName(QStringLiteral("MutedLabel"));
  m_grab = new QPushButton(QStringLiteral("Capturar"), bar);
  m_grab->setCursor(Qt::PointingHandCursor);
  m_addMedia = new QPushButton(QStringLiteral("Agregar a Medios"), bar);
  m_addMedia->setObjectName(QStringLiteral("AccentButton"));
  m_addMedia->setCursor(Qt::PointingHandCursor);
  m_addMedia->setEnabled(false);
  m_download = new QPushButton(QStringLiteral("Descargar"), bar);
  m_download->setCursor(Qt::PointingHandCursor);
  m_download->setEnabled(false);

  row->addWidget(m_scrub, 1);
  row->addWidget(m_time);
  row->addWidget(m_durLabel);
  row->addWidget(m_grab);
  row->addStretch();
  row->addWidget(m_addMedia);
  row->addWidget(m_download);
  lay->addWidget(bar);

  auto syncFromSlider = [this] {
    if (m_blockScrub)
      return;
    const double maxT = m_time->maximum();
    const double t = maxT <= 0 ? 0.0 : (m_scrub->value() / 1000.0) * maxT;
    m_blockScrub = true;
    m_time->setValue(t);
    m_blockScrub = false;
    emit scrubChanged(t);
  };
  auto syncFromSpin = [this] {
    if (m_blockScrub)
      return;
    const double maxT = m_time->maximum();
    m_blockScrub = true;
    if (maxT > 0)
      m_scrub->setValue(int(std::round((m_time->value() / maxT) * 1000.0)));
    m_blockScrub = false;
    emit scrubChanged(m_time->value());
  };
  connect(m_scrub, &QSlider::valueChanged, this, syncFromSlider);
  connect(m_time, qOverload<double>(&QDoubleSpinBox::valueChanged), this, syncFromSpin);
  connect(m_grab, &QPushButton::clicked, this, &StillWorkspace::grabAtScrub);
  connect(m_addMedia, &QPushButton::clicked, this, &StillWorkspace::addToMediaRequested);
  connect(m_download, &QPushButton::clicked, this, &StillWorkspace::downloadRequested);
}

void StillWorkspace::setScrubRange(double durationSec) {
  const double d = durationSec > 0.05 ? durationSec : 60.0;
  QSignalBlocker b1(m_time);
  QSignalBlocker b2(m_scrub);
  m_time->setMaximum(d);
  m_durLabel->setText(QStringLiteral("/ %1 s").arg(d, 0, 'f', 1));
}

void StillWorkspace::setScrubTime(double sec) {
  m_blockScrub = true;
  m_time->setValue(std::clamp(sec, 0.0, m_time->maximum()));
  const double maxT = m_time->maximum();
  if (maxT > 0)
    m_scrub->setValue(int(std::round((m_time->value() / maxT) * 1000.0)));
  m_blockScrub = false;
}

double StillWorkspace::scrubTime() const { return m_time->value(); }

void StillWorkspace::setExportEnabled(bool on) {
  m_addMedia->setEnabled(on);
  m_download->setEnabled(on);
}
