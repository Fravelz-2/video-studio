#include "ui/TransportBar.h"
#include "ui/IconButton.h"

#include <QComboBox>
#include <QHBoxLayout>
#include <QLabel>
#include <QMouseEvent>
#include <QSlider>
#include <QSignalBlocker>
#include <QStyle>
#include <QStyleOptionSlider>
#include <QToolButton>
#include <QVBoxLayout>

namespace {
/// QSlider + QSS pages the groove instead of jumping. Media bars need click-to-seek.
class ScrubSlider final : public QSlider {
public:
  explicit ScrubSlider(QWidget *parent = nullptr) : QSlider(Qt::Horizontal, parent) {
    setMinimumHeight(20);
  }

protected:
  void mousePressEvent(QMouseEvent *event) override {
    if (event->button() != Qt::LeftButton) {
      QSlider::mousePressEvent(event);
      return;
    }
    QStyleOptionSlider opt;
    initStyleOption(&opt);
    const QRect handle = style()->subControlRect(QStyle::CC_Slider, &opt,
                                                 QStyle::SC_SliderHandle, this);
    const QPoint pt = event->position().toPoint();
    if (handle.contains(pt)) {
      QSlider::mousePressEvent(event);
      return;
    }
    const int jumped = valueAt(pt, opt, handle);
    // Press the handle first so sliderPressed/isSliderDown are set, then jump.
    QMouseEvent pressHandle(event->type(), QPointF(handle.center()), event->globalPosition(),
                            event->button(), event->buttons(), event->modifiers());
    QSlider::mousePressEvent(&pressHandle);
    setValue(jumped);
    event->accept();
  }

private:
  int valueAt(const QPoint &pt, const QStyleOptionSlider &opt, const QRect &handle) const {
    const QRect groove = style()->subControlRect(QStyle::CC_Slider, &opt,
                                                 QStyle::SC_SliderGroove, this);
    const int sliderLen = handle.width();
    const int sliderMin = groove.x();
    const int sliderMax = groove.right() - sliderLen + 1;
    const int span = sliderMax - sliderMin;
    if (span <= 0)
      return QStyle::sliderValueFromPosition(minimum(), maximum(), pt.x(), qMax(1, width()),
                                             invertedAppearance());
    return QStyle::sliderValueFromPosition(minimum(), maximum(),
                                           pt.x() - sliderMin - sliderLen / 2, span,
                                           invertedAppearance());
  }
};
} // namespace

TransportBar::TransportBar(QWidget *parent) : QWidget(parent) {
  setObjectName(QStringLiteral("TransportBar"));
  auto *root = new QVBoxLayout(this);
  root->setContentsMargins(8, 6, 8, 6);
  root->setSpacing(6);
  m_scrub = new ScrubSlider(this);
  m_scrub->setRange(0, 1000);
  setScrubRepresentsSequence(true);
  auto *row = new QHBoxLayout();
  row->setSpacing(6);
  m_play = new IconButton(QStringLiteral(":/icons/play.svg"), this);
  m_play->setVariant(IconButton::Accent);
  m_play->setCircular(true);
  m_play->setFixedSize(40, 40);
  m_play->setToolTip(QStringLiteral("Reproducir / Pausa (Espacio)"));
  m_play->setAccessibleName(QStringLiteral("Reproducir o pausar"));
  auto *back = new IconButton(QStringLiteral(":/icons/skip-back.svg"), this);
  back->setVariant(IconButton::Muted);
  back->setToolTip(QStringLiteral("−5 s (J = −1 s)"));
  back->setAccessibleName(QStringLiteral("Retroceder 5 segundos"));
  auto *fwd = new IconButton(QStringLiteral(":/icons/skip-forward.svg"), this);
  fwd->setVariant(IconButton::Muted);
  fwd->setToolTip(QStringLiteral("+5 s (L no avanza; J = −1 s)"));
  fwd->setAccessibleName(QStringLiteral("Avanzar 5 segundos"));
  m_loop = new IconButton(QStringLiteral(":/icons/repeat.svg"), this);
  m_loop->setVariant(IconButton::Muted);
  m_loop->setCheckable(true);
  m_loop->setToolTip(QStringLiteral("Bucle del archivo"));
  m_loop->setAccessibleName(QStringLiteral("Bucle"));
  m_timeLabel = new QLabel(QStringLiteral("0:00 / 0:00"), this);
  m_timeLabel->setObjectName(QStringLiteral("MonoLabel"));
  m_timeLabel->setToolTip(QStringLiteral("Reloj de la fuente (archivo en mpv)"));
  m_cutLabel = new QLabel(QStringLiteral("Corte 0:00 / 0:00"), this);
  m_cutLabel->setObjectName(QStringLiteral("MonoLabel"));
  m_cutLabel->setToolTip(QStringLiteral("Duración concatenada de pista 0"));
  m_badge = new QLabel(this);
  m_badge->setObjectName(QStringLiteral("MutedLabel"));
  m_speed = new QComboBox(this);
  m_speed->addItem(QStringLiteral("0.5×"), 0.5);
  m_speed->addItem(QStringLiteral("1×"), 1.0);
  m_speed->addItem(QStringLiteral("1.5×"), 1.5);
  m_speed->addItem(QStringLiteral("2×"), 2.0);
  m_speed->setCurrentIndex(1);
  m_speed->setFixedWidth(72);
  m_speed->setAccessibleName(QStringLiteral("Velocidad"));
  m_speed->setCursor(Qt::PointingHandCursor);
  m_aspect = new QComboBox(this);
  m_aspect->addItem(QStringLiteral("16:9"), QStringLiteral("16:9"));
  m_aspect->addItem(QStringLiteral("9:16"), QStringLiteral("9:16"));
  m_aspect->addItem(QStringLiteral("1:1"), QStringLiteral("1:1"));
  m_aspect->setFixedWidth(68);
  m_aspect->setToolTip(QStringLiteral("Proporción del vídeo (marco de exportación)"));
  m_aspect->setAccessibleName(QStringLiteral("Proporción del vídeo"));
  m_aspect->setCursor(Qt::PointingHandCursor);
  m_modeSequence = new QToolButton(this);
  m_modeSequence->setObjectName(QStringLiteral("PreviewModeButton"));
  m_modeSequence->setProperty("segment", QStringLiteral("left"));
  m_modeSequence->setText(QStringLiteral("Secuencia"));
  m_modeSequence->setCheckable(true);
  m_modeSequence->setChecked(true);
  m_modeSequence->setCursor(Qt::PointingHandCursor);
  m_modeSequence->setToolTip(
      QStringLiteral("Reproducir la secuencia de pista 0 (clip bajo el cabezal)"));
  m_modeSequence->setAccessibleName(QStringLiteral("Vista previa: secuencia"));
  m_modeMedia = new QToolButton(this);
  m_modeMedia->setObjectName(QStringLiteral("PreviewModeButton"));
  m_modeMedia->setProperty("segment", QStringLiteral("right"));
  m_modeMedia->setText(QStringLiteral("Medio"));
  m_modeMedia->setCheckable(true);
  m_modeMedia->setCursor(Qt::PointingHandCursor);
  m_modeMedia->setToolTip(QStringLiteral("Ver el medio seleccionado en biblioteca"));
  m_modeMedia->setAccessibleName(QStringLiteral("Vista previa: medio"));
  m_modeSequence->setAutoExclusive(true);
  m_modeMedia->setAutoExclusive(true);
  row->addWidget(m_play);
  row->addWidget(back);
  row->addWidget(fwd);
  row->addWidget(m_loop);
  row->addWidget(m_timeLabel);
  row->addWidget(m_cutLabel);
  row->addWidget(m_badge);
  row->addStretch();
  auto *modeWrap = new QWidget(this);
  modeWrap->setObjectName(QStringLiteral("PreviewModeSwitch"));
  auto *modeLay = new QHBoxLayout(modeWrap);
  modeLay->setContentsMargins(0, 0, 0, 0);
  modeLay->setSpacing(0);
  modeLay->addWidget(m_modeSequence);
  modeLay->addWidget(m_modeMedia);
  row->addWidget(modeWrap);
  row->addWidget(m_aspect);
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
  connect(m_modeSequence, &QToolButton::toggled, this, [this](bool on) {
    if (on)
      emit previewModeSequenceToggled(true);
  });
  connect(m_modeMedia, &QToolButton::toggled, this, [this](bool on) {
    if (on)
      emit previewModeSequenceToggled(false);
  });
  connect(m_aspect, &QComboBox::currentIndexChanged, this, [this](int idx) {
    if (idx < 0)
      return;
    emit aspectChanged(m_aspect->currentData().toString());
  });
}

void TransportBar::setFileCaption(const QString &name) {
  if (!m_fileCaption)
    return;
  if (name.isEmpty()) {
    m_fileCaption->clear();
    return;
  }
  if (name == QLatin1String("__sequence__")) {
    m_fileCaption->setText(
        QStringLiteral("Secuencia · recorre pista 0"));
    return;
  }
  if (name.startsWith(QLatin1String("Secuencia")) || name.startsWith(QLatin1String("Hueco"))) {
    m_fileCaption->setText(name);
    return;
  }
  m_fileCaption->setText(QStringLiteral("Medio · %1 (no es el corte exportable)").arg(name));
}

void TransportBar::setSourceClock(const QString &text) {
  if (m_timeLabel)
    m_timeLabel->setText(text);
}

void TransportBar::setCutClock(const QString &text) {
  if (m_cutLabel)
    m_cutLabel->setText(text);
}

void TransportBar::setProxyBadge(const QString &text) {
  if (m_badge)
    m_badge->setText(text);
}

void TransportBar::setScrubRepresentsSequence(bool sequence) {
  if (!m_scrub)
    return;
  if (sequence) {
    m_scrub->setAccessibleName(QStringLiteral("Posición de la secuencia"));
    m_scrub->setToolTip(QStringLiteral("Posición en la línea de tiempo (0 … duración del proyecto)"));
  } else {
    m_scrub->setAccessibleName(QStringLiteral("Posición de la fuente"));
    m_scrub->setToolTip(QStringLiteral("Posición en el archivo de la fuente"));
  }
}

void TransportBar::setPreviewModeSequence(bool on) {
  if (!m_modeSequence || !m_modeMedia)
    return;
  const QSignalBlocker blockSeq(m_modeSequence);
  const QSignalBlocker blockMed(m_modeMedia);
  m_modeSequence->setChecked(on);
  m_modeMedia->setChecked(!on);
  setScrubRepresentsSequence(on);
}

void TransportBar::setAspect(const QString &aspect) {
  if (!m_aspect)
    return;
  const int idx = m_aspect->findData(aspect);
  if (idx < 0)
    return;
  const QSignalBlocker block(m_aspect);
  m_aspect->setCurrentIndex(idx);
}
