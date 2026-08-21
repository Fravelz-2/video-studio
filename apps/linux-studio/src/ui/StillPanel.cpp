#include "ui/StillPanel.h"
#include "ui/PanelHeader.h"
#include "ui/SectionFrame.h"

#include <QComboBox>
#include <QDoubleSpinBox>
#include <QFormLayout>
#include <QHBoxLayout>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QPushButton>
#include <QSignalBlocker>
#include <QVBoxLayout>
#include <algorithm>

StillPanel::StillPanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(8, 8, 8, 8);
  lay->setSpacing(8);

  m_header = new PanelHeader(QStringLiteral("Foto"),
                             QStringLiteral("Fotogramas y miniaturas"), this);
  lay->addWidget(m_header);

  auto *src = new SectionFrame(QStringLiteral("Fuente"), this);
  auto *srcLay = new QVBoxLayout();
  srcLay->setContentsMargins(0, 0, 0, 0);
  srcLay->setSpacing(6);
  m_assets = new QListWidget(this);
  m_assets->setMinimumHeight(120);
  m_assets->setToolTip(QStringLiteral("Vídeos e imágenes del proyecto"));
  srcLay->addWidget(m_assets);
  auto *timeRow = new QHBoxLayout();
  m_time = new QDoubleSpinBox(this);
  m_time->setRange(0.0, 7200.0);
  m_time->setDecimals(2);
  m_time->setSingleStep(0.1);
  m_time->setSuffix(QStringLiteral(" s"));
  m_time->setToolTip(QStringLiteral("Tiempo del fotograma en la fuente"));
  m_grab = new QPushButton(QStringLiteral("Capturar fotograma"), this);
  m_grab->setObjectName(QStringLiteral("AccentButton"));
  m_grab->setCursor(Qt::PointingHandCursor);
  timeRow->addWidget(m_time, 1);
  timeRow->addWidget(m_grab);
  srcLay->addLayout(timeRow);
  src->setContentLayout(srcLay);
  lay->addWidget(src);

  auto *cropSec = new SectionFrame(QStringLiteral("Recorte"), this);
  auto *cropLay = new QVBoxLayout();
  m_crop = new QComboBox(this);
  m_crop->addItem(QStringLiteral("Libre"), QStringLiteral("free"));
  m_crop->addItem(QStringLiteral("1:1"), QStringLiteral("1:1"));
  m_crop->addItem(QStringLiteral("9:16"), QStringLiteral("9:16"));
  m_crop->addItem(QStringLiteral("16:9"), QStringLiteral("16:9"));
  m_crop->addItem(QStringLiteral("4:5"), QStringLiteral("4:5"));
  cropLay->addWidget(m_crop);
  cropSec->setContentLayout(cropLay);
  lay->addWidget(cropSec);

  auto *lookSec = new SectionFrame(QStringLiteral("Look"), this);
  auto *lf = new QFormLayout();
  m_preset = new QComboBox(this);
  m_preset->addItem(QStringLiteral("Neutral"), QStringLiteral("neutral"));
  m_preset->addItem(QStringLiteral("Vivid"), QStringLiteral("vivid"));
  m_preset->addItem(QStringLiteral("Cálido"), QStringLiteral("warm"));
  m_preset->addItem(QStringLiteral("Frío"), QStringLiteral("cool"));
  auto spin = [&](QDoubleSpinBox *&s, double a, double b, double step) {
    s = new QDoubleSpinBox(this);
    s->setRange(a, b);
    s->setDecimals(2);
    s->setSingleStep(step);
  };
  spin(m_brightness, -1.0, 1.0, 0.05);
  spin(m_contrast, 0.0, 2.0, 0.05);
  m_contrast->setValue(1.0);
  spin(m_saturation, 0.0, 2.0, 0.05);
  m_saturation->setValue(1.0);
  spin(m_temperature, -1.0, 1.0, 0.05);
  spin(m_tint, -1.0, 1.0, 0.05);
  lf->addRow(QStringLiteral("Preset"), m_preset);
  lf->addRow(QStringLiteral("Brillo"), m_brightness);
  lf->addRow(QStringLiteral("Contraste"), m_contrast);
  lf->addRow(QStringLiteral("Saturación"), m_saturation);
  lf->addRow(QStringLiteral("Temperatura"), m_temperature);
  lf->addRow(QStringLiteral("Tinte"), m_tint);
  lookSec->setContentLayout(lf);
  lay->addWidget(lookSec);

  auto *ovSec = new SectionFrame(QStringLiteral("Capas"), this);
  auto *ovLay = new QVBoxLayout();
  ovLay->setSpacing(6);
  auto *btns = new QHBoxLayout();
  m_addText = new QPushButton(QStringLiteral("Texto"), this);
  m_addRect = new QPushButton(QStringLiteral("Rect"), this);
  m_addEllipse = new QPushButton(QStringLiteral("Elipse"), this);
  m_addMask = new QPushButton(QStringLiteral("Máscara"), this);
  for (auto *b : {m_addText, m_addRect, m_addEllipse, m_addMask}) {
    b->setCursor(Qt::PointingHandCursor);
    btns->addWidget(b);
  }
  ovLay->addLayout(btns);
  m_removeOverlay = new QPushButton(QStringLiteral("Quitar capa"), this);
  m_removeOverlay->setEnabled(false);
  ovLay->addWidget(m_removeOverlay);
  auto *of = new QFormLayout();
  m_overlayText = new QLineEdit(this);
  m_overlayFill = new QLineEdit(this);
  m_overlayFill->setPlaceholderText(QStringLiteral("#ffffff"));
  m_overlayStyle = new QComboBox(this);
  m_overlayStyle->addItem(QStringLiteral("Simple"), QStringLiteral("plain"));
  m_overlayStyle->addItem(QStringLiteral("Negrita"), QStringLiteral("bold"));
  m_overlayStyle->addItem(QStringLiteral("Sombra"), QStringLiteral("shadow"));
  m_overlayStyle->addItem(QStringLiteral("Caja"), QStringLiteral("box"));
  m_overlayOpacity = new QDoubleSpinBox(this);
  m_overlayOpacity->setRange(0.0, 1.0);
  m_overlayOpacity->setSingleStep(0.05);
  m_overlayOpacity->setValue(1.0);
  of->addRow(QStringLiteral("Texto"), m_overlayText);
  of->addRow(QStringLiteral("Color"), m_overlayFill);
  of->addRow(QStringLiteral("Estilo"), m_overlayStyle);
  of->addRow(QStringLiteral("Opacidad"), m_overlayOpacity);
  ovLay->addLayout(of);
  ovSec->setContentLayout(ovLay);
  lay->addWidget(ovSec);

  auto *hint = new QLabel(
      QStringLiteral("Captura un fotograma, retoca y usa Agregar a Medios o Descargar."),
      this);
  hint->setObjectName(QStringLiteral("MutedLabel"));
  hint->setWordWrap(true);
  lay->addWidget(hint);
  lay->addStretch();

  connect(m_assets, &QListWidget::currentRowChanged, this, [this](int) {
    const QString id = selectedAsset();
    if (!id.isEmpty())
      emit assetChosen(id);
  });
  connect(m_grab, &QPushButton::clicked, this, [this] {
    emit grabRequested(m_time->value());
  });
  connect(m_crop, &QComboBox::currentIndexChanged, this, [this](int) {
    emit cropRatioChanged(cropRatio());
  });
  auto lookSlot = [this] { emitLook(); };
  connect(m_brightness, qOverload<double>(&QDoubleSpinBox::valueChanged), this, lookSlot);
  connect(m_contrast, qOverload<double>(&QDoubleSpinBox::valueChanged), this, lookSlot);
  connect(m_saturation, qOverload<double>(&QDoubleSpinBox::valueChanged), this, lookSlot);
  connect(m_temperature, qOverload<double>(&QDoubleSpinBox::valueChanged), this, lookSlot);
  connect(m_tint, qOverload<double>(&QDoubleSpinBox::valueChanged), this, lookSlot);
  connect(m_preset, &QComboBox::currentIndexChanged, this, [this](int) {
    applyPreset(m_preset->currentData().toString());
  });
  connect(m_addText, &QPushButton::clicked, this,
          [this] { emit addOverlayRequested(QStringLiteral("text")); });
  connect(m_addRect, &QPushButton::clicked, this,
          [this] { emit addOverlayRequested(QStringLiteral("rect")); });
  connect(m_addEllipse, &QPushButton::clicked, this,
          [this] { emit addOverlayRequested(QStringLiteral("ellipse")); });
  connect(m_addMask, &QPushButton::clicked, this,
          [this] { emit addOverlayRequested(QStringLiteral("mask_ellipse")); });
  connect(m_removeOverlay, &QPushButton::clicked, this, [this] { emit removeOverlayRequested(); });
  auto ovSlot = [this] {
    if (!m_blockOverlay)
      emit overlayPropsChanged();
  };
  connect(m_overlayText, &QLineEdit::textEdited, this, ovSlot);
  connect(m_overlayFill, &QLineEdit::textEdited, this, ovSlot);
  connect(m_overlayStyle, &QComboBox::currentIndexChanged, this, ovSlot);
  connect(m_overlayOpacity, qOverload<double>(&QDoubleSpinBox::valueChanged), this, ovSlot);
}

void StillPanel::setAssets(const QVector<QPair<QString, QString>> &idName) {
  const QString cur = selectedAsset();
  QSignalBlocker b(m_assets);
  m_assets->clear();
  int select = -1;
  for (int i = 0; i < idName.size(); ++i) {
    auto *item = new QListWidgetItem(idName[i].second, m_assets);
    item->setData(Qt::UserRole, idName[i].first);
    if (idName[i].first == cur)
      select = i;
  }
  if (select >= 0)
    m_assets->setCurrentRow(select);
  else if (m_assets->count() > 0)
    m_assets->setCurrentRow(0);
}

void StillPanel::setSelectedAsset(const QString &assetId) {
  for (int i = 0; i < m_assets->count(); ++i) {
    if (m_assets->item(i)->data(Qt::UserRole).toString() == assetId) {
      m_assets->setCurrentRow(i);
      return;
    }
  }
}

QString StillPanel::selectedAsset() const {
  auto *item = m_assets->currentItem();
  return item ? item->data(Qt::UserRole).toString() : QString();
}

void StillPanel::setTime(double sec, double duration) {
  QSignalBlocker b(m_time);
  if (duration > 0.05)
    m_time->setMaximum(duration);
  m_time->setValue(std::clamp(sec, 0.0, m_time->maximum()));
}

double StillPanel::timeSec() const { return m_time->value(); }

void StillPanel::setLook(const vs::StillLook &look) {
  m_blockLook = true;
  const int pi = m_preset->findData(look.preset.isEmpty() ? QStringLiteral("neutral") : look.preset);
  if (pi >= 0)
    m_preset->setCurrentIndex(pi);
  m_brightness->setValue(look.brightness);
  m_contrast->setValue(look.contrast);
  m_saturation->setValue(look.saturation);
  m_temperature->setValue(look.temperature);
  m_tint->setValue(look.tint);
  m_blockLook = false;
}

vs::StillLook StillPanel::look() const {
  vs::StillLook l;
  l.preset = m_preset->currentData().toString();
  l.brightness = m_brightness->value();
  l.contrast = m_contrast->value();
  l.saturation = m_saturation->value();
  l.temperature = m_temperature->value();
  l.tint = m_tint->value();
  return l;
}

void StillPanel::setCropRatio(const QString &ratio) {
  const int i = m_crop->findData(ratio);
  if (i >= 0)
    m_crop->setCurrentIndex(i);
}

QString StillPanel::cropRatio() const { return m_crop->currentData().toString(); }

void StillPanel::setOverlayEditor(const vs::StillOverlay &o, bool enabled) {
  m_blockOverlay = true;
  m_removeOverlay->setEnabled(enabled);
  m_overlayText->setEnabled(enabled && o.kind == QLatin1String("text"));
  m_overlayStyle->setEnabled(enabled && o.kind == QLatin1String("text"));
  m_overlayFill->setEnabled(enabled);
  m_overlayOpacity->setEnabled(enabled);
  if (enabled) {
    m_overlayText->setText(o.text);
    m_overlayFill->setText(o.fill);
    const int si = m_overlayStyle->findData(o.style);
    if (si >= 0)
      m_overlayStyle->setCurrentIndex(si);
    m_overlayOpacity->setValue(o.opacity);
  }
  m_blockOverlay = false;
}

vs::StillOverlay StillPanel::overlayFromEditor() const {
  vs::StillOverlay o;
  o.text = m_overlayText->text();
  o.fill = m_overlayFill->text();
  o.style = m_overlayStyle->currentData().toString();
  o.opacity = m_overlayOpacity->value();
  return o;
}

void StillPanel::emitLook() {
  if (m_blockLook)
    return;
  emit lookChanged(look());
}

void StillPanel::applyPreset(const QString &id) {
  if (m_blockLook)
    return;
  vs::StillLook l = vs::stillLookPreset(id);
  m_blockLook = true;
  m_brightness->setValue(l.brightness);
  m_contrast->setValue(l.contrast);
  m_saturation->setValue(l.saturation);
  m_temperature->setValue(l.temperature);
  m_tint->setValue(l.tint);
  m_blockLook = false;
  emitLook();
}
