#include "ui/InspectorPanel.h"
#include "ui/InspectorCopy.h"
#include "ui/PanelHeader.h"
#include "ui/Theme.h"

#include <QCheckBox>
#include <QComboBox>
#include <QDoubleSpinBox>
#include <QFormLayout>
#include <QFrame>
#include <QGroupBox>
#include <QHBoxLayout>
#include <QLabel>
#include <QLayout>
#include <QLineEdit>
#include <QPushButton>
#include <QScrollArea>
#include <QSignalBlocker>
#include <QSizePolicy>
#include <QStackedWidget>
#include <QTabWidget>
#include <QVBoxLayout>
#include <initializer_list>

namespace {
constexpr int kInspectorGap = 8;

void polishInspectorLayout(QLayout *lay, bool outer) {
  if (!lay)
    return;
  lay->setContentsMargins(outer ? kInspectorGap : 0, outer ? kInspectorGap : 0,
                          outer ? kInspectorGap : 0, outer ? kInspectorGap : 0);
  lay->setSpacing(kInspectorGap);
  if (auto *form = qobject_cast<QFormLayout *>(lay)) {
    form->setVerticalSpacing(kInspectorGap);
    form->setHorizontalSpacing(kInspectorGap);
    form->setFieldGrowthPolicy(QFormLayout::ExpandingFieldsGrow);
  }
  lay->setSizeConstraint(QLayout::SetMinimumSize);
}

QScrollArea *inspectorScrollPage(QWidget *inner, QWidget *parent) {
  auto *scroll = new QScrollArea(parent);
  scroll->setWidgetResizable(true);
  scroll->setFrameShape(QFrame::NoFrame);
  scroll->setHorizontalScrollBarPolicy(Qt::ScrollBarAlwaysOff);
  inner->setSizePolicy(QSizePolicy::Preferred, QSizePolicy::Minimum);
  polishInspectorLayout(inner->layout(), true);
  scroll->setWidget(inner);
  return scroll;
}
} // namespace

InspectorPanel::InspectorPanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(8, 8, 8, 8);
  lay->setSpacing(6);
  m_header = new PanelHeader(vs::inspectorEmptyTitle(), vs::inspectorEmptySubtitle(), this);
  lay->addWidget(m_header);

  m_body = new QStackedWidget(this);
  m_emptyPage = new QWidget(m_body);
  auto *emptyLay = new QVBoxLayout(m_emptyPage);
  emptyLay->setContentsMargins(8, 24, 8, 8);
  auto *emptyHint = new QLabel(vs::inspectorEmptySubtitle(), m_emptyPage);
  emptyHint->setObjectName(QStringLiteral("MutedLabel"));
  emptyHint->setWordWrap(true);
  emptyHint->setAlignment(Qt::AlignHCenter | Qt::AlignTop);
  emptyLay->addWidget(emptyHint);
  emptyLay->addStretch(1);
  m_body->addWidget(m_emptyPage);

  m_tabs = new QTabWidget(m_body);
  vs::theme::polishTabWidget(m_tabs);
  m_body->addWidget(m_tabs);
  lay->addWidget(m_body, 1);

  auto *textInner = new QWidget;
  auto *tf = new QFormLayout(textInner);
  m_text = new QLineEdit(textInner);
  m_text->setAccessibleName(QStringLiteral("Texto del título"));
  m_fill = new QLineEdit(textInner);
  m_fill->setPlaceholderText(QStringLiteral("#ffffff"));
  m_fill->setToolTip(QStringLiteral("Color del texto (#RRGGBB), también en export"));
  m_fill->setAccessibleName(QStringLiteral("Color del texto"));
  tf->addRow(QStringLiteral("Texto"), m_text);
  tf->addRow(QStringLiteral("Color"), m_fill);
  m_textPage = inspectorScrollPage(textInner, m_tabs);
  m_tabs->addTab(m_textPage, QStringLiteral("Texto"));

  auto *xfInner = new QWidget;
  auto *xf = new QFormLayout(xfInner);
  auto spin = [&](QDoubleSpinBox *&s, double a, double b) {
    s = new QDoubleSpinBox(xfInner);
    s->setRange(a, b);
    s->setDecimals(3);
    s->setSingleStep(0.01);
    s->setSuffix(QStringLiteral(" fr"));
    s->setToolTip(QStringLiteral("Fracción del fotograma (0–1)"));
  };
  spin(m_x, -2, 2);
  spin(m_y, -2, 2);
  spin(m_w, 0.01, 2);
  spin(m_h, 0.01, 2);
  xf->addRow(QStringLiteral("Posición X"), m_x);
  xf->addRow(QStringLiteral("Posición Y"), m_y);
  xf->addRow(QStringLiteral("Ancho"), m_w);
  xf->addRow(QStringLiteral("Alto"), m_h);
  m_rot = new QDoubleSpinBox(xfInner);
  m_rot->setRange(-180, 180);
  m_rot->setDecimals(1);
  m_rot->setSuffix(QStringLiteral("°"));
  m_opacity = new QDoubleSpinBox(xfInner);
  m_opacity->setRange(0.0, 1.0);
  m_opacity->setSingleStep(0.05);
  m_opacity->setDecimals(2);
  m_opacity->setValue(1.0);
  xf->addRow(QStringLiteral("Rotación"), m_rot);
  m_scale = new QDoubleSpinBox(xfInner);
  m_scale->setRange(0.05, 3.0);
  m_scale->setSingleStep(0.05);
  m_scale->setDecimals(2);
  m_scale->setValue(1.0);
  xf->addRow(QStringLiteral("Escala"), m_scale);
  xf->addRow(QStringLiteral("Opacidad"), m_opacity);
  auto makeKf = [&](QPushButton *&btn, const QString &prop) {
    btn = new QPushButton(QStringLiteral("◆"), xfInner);
    btn->setCheckable(true);
    btn->setFixedWidth(28);
    btn->setToolTip(QStringLiteral("Pista de keyframes: %1").arg(prop));
    btn->setProperty("kfProp", prop);
  };
  makeKf(m_kfX, QStringLiteral("x"));
  makeKf(m_kfY, QStringLiteral("y"));
  makeKf(m_kfScale, QStringLiteral("scale"));
  makeKf(m_kfRot, QStringLiteral("rotation"));
  makeKf(m_kfOpacity, QStringLiteral("opacity"));
  auto *kfRow = new QHBoxLayout();
  kfRow->addWidget(new QLabel(QStringLiteral("Keyframes"), xfInner));
  kfRow->addWidget(m_kfX);
  kfRow->addWidget(m_kfY);
  kfRow->addWidget(m_kfScale);
  kfRow->addWidget(m_kfRot);
  kfRow->addWidget(m_kfOpacity);
  xf->addRow(kfRow);
  auto *unitHint =
      new QLabel(QStringLiteral("Posición y tamaño en fracción del fotograma."), xfInner);
  unitHint->setObjectName(QStringLiteral("MutedLabel"));
  unitHint->setWordWrap(true);
  xf->addRow(unitHint);
  m_xfPage = inspectorScrollPage(xfInner, m_tabs);
  m_tabs->addTab(m_xfPage, QStringLiteral("Transformar"));

  auto *colorInner = new QWidget;
  auto *cf = new QFormLayout(colorInner);
  m_lookPreset = new QComboBox(colorInner);
  m_lookPreset->addItem(QStringLiteral("Personalizado"), QString());
  m_lookPreset->addItem(QStringLiteral("Neutro"), QStringLiteral("neutral"));
  m_lookPreset->addItem(QStringLiteral("Intenso"), QStringLiteral("vivid"));
  m_lookPreset->addItem(QStringLiteral("Cálido"), QStringLiteral("warm"));
  m_lookPreset->addItem(QStringLiteral("Frío"), QStringLiteral("cool"));
  m_lookPreset->setAccessibleName(QStringLiteral("Preajuste de color"));
  cf->addRow(QStringLiteral("Preajuste"), m_lookPreset);
  auto colorSpin = [&](QDoubleSpinBox *&s, double a, double b, double v) {
    s = new QDoubleSpinBox(colorInner);
    s->setRange(a, b);
    s->setDecimals(2);
    s->setSingleStep(0.05);
    s->setValue(v);
  };
  colorSpin(m_brightness, -1.0, 1.0, 0.0);
  colorSpin(m_contrast, 0.25, 2.0, 1.0);
  colorSpin(m_saturation, 0.0, 2.0, 1.0);
  colorSpin(m_temperature, -1.0, 1.0, 0.0);
  colorSpin(m_tint, -1.0, 1.0, 0.0);
  m_brightness->setAccessibleName(QStringLiteral("Brillo"));
  m_contrast->setAccessibleName(QStringLiteral("Contraste"));
  m_saturation->setAccessibleName(QStringLiteral("Saturación"));
  m_temperature->setAccessibleName(QStringLiteral("Temperatura"));
  m_tint->setAccessibleName(QStringLiteral("Tinte"));
  cf->addRow(QStringLiteral("Brillo"), m_brightness);
  cf->addRow(QStringLiteral("Contraste"), m_contrast);
  cf->addRow(QStringLiteral("Saturación"), m_saturation);
  cf->addRow(QStringLiteral("Temperatura"), m_temperature);
  cf->addRow(QStringLiteral("Tinte"), m_tint);
  auto *lookHint = new QLabel(vs::inspectorLookHint(), colorInner);
  lookHint->setObjectName(QStringLiteral("MutedLabel"));
  lookHint->setWordWrap(true);
  cf->addRow(lookHint);
  m_colorPage = inspectorScrollPage(colorInner, m_tabs);
  m_tabs->addTab(m_colorPage, QStringLiteral("Color"));

  auto *clipInner = new QWidget;
  auto *cl = new QVBoxLayout(clipInner);
  m_clipMeta = new QLabel(QStringLiteral("Ningún clip seleccionado"), clipInner);
  m_clipMeta->setObjectName(QStringLiteral("MutedLabel"));
  m_clipMeta->setWordWrap(true);
  cl->addWidget(m_clipMeta);
  m_clipLink = new QLabel(QStringLiteral("Sin clip seleccionado"), clipInner);
  m_clipLink->setObjectName(QStringLiteral("MutedLabel"));
  m_clipLink->setWordWrap(true);
  cl->addWidget(m_clipLink);
  m_clipSpeed = new QComboBox(clipInner);
  m_clipSpeed->addItem(QStringLiteral("0.5×"), 0.5);
  m_clipSpeed->addItem(QStringLiteral("1×"), 1.0);
  m_clipSpeed->addItem(QStringLiteral("1.5×"), 1.5);
  m_clipSpeed->addItem(QStringLiteral("2×"), 2.0);
  m_clipSpeed->setCurrentIndex(1);
  m_clipSpeed->setEnabled(false);
  m_clipSpeed->setAccessibleName(QStringLiteral("Velocidad del clip"));
  auto *speedLabel = new QLabel(vs::inspectorClipSpeedLabel(), clipInner);
  speedLabel->setObjectName(QStringLiteral("MutedLabel"));
  cl->addWidget(speedLabel);
  cl->addWidget(m_clipSpeed);

  m_clipVolume = new QDoubleSpinBox(clipInner);
  m_clipVolume->setRange(0.0, 1.5);
  m_clipVolume->setDecimals(2);
  m_clipVolume->setSingleStep(0.05);
  m_clipVolume->setValue(1.0);
  m_clipVolume->setEnabled(false);
  m_clipVolume->setToolTip(QStringLiteral("Ganancia lineal (1.0 = original)"));
  m_clipVolume->setAccessibleName(QStringLiteral("Volumen del clip"));
  m_clipFadeIn = new QDoubleSpinBox(clipInner);
  m_clipFadeIn->setRange(0.0, 30.0);
  m_clipFadeIn->setDecimals(2);
  m_clipFadeIn->setSingleStep(0.1);
  m_clipFadeIn->setSuffix(QStringLiteral(" s"));
  m_clipFadeIn->setEnabled(false);
  m_clipFadeIn->setAccessibleName(QStringLiteral("Fade de entrada"));
  m_clipFadeOut = new QDoubleSpinBox(clipInner);
  m_clipFadeOut->setRange(0.0, 30.0);
  m_clipFadeOut->setDecimals(2);
  m_clipFadeOut->setSingleStep(0.1);
  m_clipFadeOut->setSuffix(QStringLiteral(" s"));
  m_clipFadeOut->setEnabled(false);
  m_clipFadeOut->setAccessibleName(QStringLiteral("Fade de salida"));
  auto *volLabel = new QLabel(vs::inspectorVolumeLabel(), clipInner);
  volLabel->setObjectName(QStringLiteral("MutedLabel"));
  cl->addWidget(volLabel);
  cl->addWidget(m_clipVolume);
  auto *fadeForm = new QFormLayout();
  polishInspectorLayout(fadeForm, false);
  fadeForm->addRow(QStringLiteral("Fade in"), m_clipFadeIn);
  fadeForm->addRow(QStringLiteral("Fade out"), m_clipFadeOut);
  cl->addLayout(fadeForm);

  m_moreBox = new QGroupBox(vs::inspectorMoreLabel(), clipInner);
  m_moreBox->setCheckable(true);
  m_moreBox->setChecked(false);
  m_moreBox->setObjectName(QStringLiteral("InspectorMore"));
  auto *moreOuter = new QVBoxLayout(m_moreBox);
  moreOuter->setContentsMargins(0, 8, 0, 0);
  moreOuter->setSpacing(kInspectorGap);
  m_moreInner = new QWidget(m_moreBox);
  auto *moreLay = new QVBoxLayout(m_moreInner);
  moreLay->setContentsMargins(0, 0, 0, 0);
  moreLay->setSpacing(kInspectorGap);
  moreOuter->addWidget(m_moreInner);
  m_moreInner->setVisible(false);
  connect(m_moreBox, &QGroupBox::toggled, m_moreInner, &QWidget::setVisible);

  m_maskOn = new QCheckBox(QStringLiteral("Máscara"), m_moreInner);
  m_maskOn->setAccessibleName(QStringLiteral("Máscara del clip"));
  m_maskKind = new QComboBox(m_moreInner);
  m_maskKind->addItem(QStringLiteral("Elipse"), QStringLiteral("ellipse"));
  m_maskKind->addItem(QStringLiteral("Rectángulo"), QStringLiteral("rect"));
  m_maskKind->setAccessibleName(QStringLiteral("Forma de la máscara"));
  m_maskFeather = new QDoubleSpinBox(m_moreInner);
  m_maskFeather->setRange(0.0, 0.25);
  m_maskFeather->setSingleStep(0.01);
  m_maskFeather->setDecimals(2);
  m_maskFeather->setAccessibleName(QStringLiteral("Pluma de la máscara"));
  m_maskInvert = new QCheckBox(QStringLiteral("Invertir"), m_moreInner);
  m_maskInvert->setAccessibleName(QStringLiteral("Invertir máscara"));
  moreLay->addWidget(m_maskOn);
  moreLay->addWidget(m_maskKind);
  moreLay->addWidget(new QLabel(QStringLiteral("Suavizado"), m_moreInner));
  moreLay->addWidget(m_maskFeather);
  moreLay->addWidget(m_maskInvert);
  auto *maskHint = new QLabel(vs::inspectorMaskHint(), m_moreInner);
  maskHint->setObjectName(QStringLiteral("MutedLabel"));
  maskHint->setWordWrap(true);
  moreLay->addWidget(maskHint);

  m_sphOn = new QCheckBox(vs::inspectorSphericalLabel(), m_moreInner);
  m_sphYaw = new QDoubleSpinBox(m_moreInner);
  m_sphYaw->setRange(-180, 180);
  m_sphYaw->setSuffix(QStringLiteral("°"));
  m_sphPitch = new QDoubleSpinBox(m_moreInner);
  m_sphPitch->setRange(-90, 90);
  m_sphPitch->setSuffix(QStringLiteral("°"));
  m_sphFov = new QDoubleSpinBox(m_moreInner);
  m_sphFov->setRange(30, 150);
  m_sphFov->setValue(90);
  m_sphFov->setSuffix(QStringLiteral("°"));
  moreLay->addWidget(m_sphOn);
  auto *sphForm = new QFormLayout();
  polishInspectorLayout(sphForm, false);
  sphForm->addRow(QStringLiteral("Yaw"), m_sphYaw);
  sphForm->addRow(QStringLiteral("Pitch"), m_sphPitch);
  sphForm->addRow(QStringLiteral("FOV"), m_sphFov);
  moreLay->addLayout(sphForm);
  auto *sphHint =
      new QLabel(QStringLiteral("Arrastra en el preview para mirar; rueda = FOV."), m_moreInner);
  sphHint->setObjectName(QStringLiteral("MutedLabel"));
  sphHint->setWordWrap(true);
  moreLay->addWidget(sphHint);
  cl->addWidget(m_moreBox);

  m_unlinkBtn = new QPushButton(QStringLiteral("Desvincular audio"), clipInner);
  m_unlinkBtn->setEnabled(false);
  m_unlinkBtn->setToolTip(QStringLiteral("El ripple ya no mueve el par A/V"));
  cl->addWidget(m_unlinkBtn);
  m_linkBtn = new QPushButton(QStringLiteral("Vincular A/V"), clipInner);
  m_linkBtn->setEnabled(false);
  m_linkBtn->setToolTip(
      QStringLiteral("Empareja con un clip de la otra pista que coincida en tiempo"));
  cl->addWidget(m_linkBtn);
  cl->addStretch();
  m_clipPage = inspectorScrollPage(clipInner, m_tabs);
  m_tabs->addTab(m_clipPage, QStringLiteral("Clip"));
  connect(m_unlinkBtn, &QPushButton::clicked, this, &InspectorPanel::unlinkRequested);
  connect(m_linkBtn, &QPushButton::clicked, this, &InspectorPanel::linkRequested);
  connect(m_clipSpeed, qOverload<int>(&QComboBox::currentIndexChanged), this, [this](int) {
    if (m_blockSpeed || !m_clipSpeed || m_clipSpeed->currentData().isNull())
      return;
    emit clipSpeedChanged(m_clipSpeed->currentData().toDouble());
  });
  auto emitAudio = [this] {
    if (m_blockAudio || !m_clipVolume || !m_clipFadeIn || !m_clipFadeOut)
      return;
    emit clipAudioChanged(m_clipVolume->value(), m_clipFadeIn->value(), m_clipFadeOut->value());
  };
  connect(m_clipVolume, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitAudio);
  connect(m_clipFadeIn, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitAudio);
  connect(m_clipFadeOut, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitAudio);

  auto emitXf = [this] {
    if (m_id.isEmpty() || m_blockXf)
      return;
    if (!m_xfIsClip)
      emit transformChanged(m_id, m_x->value(), m_y->value(), m_w->value(), m_h->value());
    if (m_xfIsClip) {
      ClipTransform xf;
      xf.x = m_x->value();
      xf.y = m_y->value();
      xf.w = m_w->value();
      xf.h = m_h->value();
      xf.rotation = m_rot ? m_rot->value() : 0;
      xf.opacity = m_opacity ? m_opacity->value() : 1;
      xf.scale = m_scale ? m_scale->value() : 1.0;
      emit clipTransformChanged(xf);
    }
  };
  connect(m_x, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  connect(m_y, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  connect(m_w, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  connect(m_h, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  if (m_rot)
    connect(m_rot, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  if (m_scale)
    connect(m_scale, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  if (m_opacity)
    connect(m_opacity, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  auto bindKf = [this](QPushButton *btn) {
    if (!btn)
      return;
    connect(btn, &QPushButton::clicked, this,
            [this, btn] { emit keyframeToggleRequested(btn->property("kfProp").toString()); });
  };
  bindKf(m_kfX);
  bindKf(m_kfY);
  bindKf(m_kfScale);
  bindKf(m_kfRot);
  bindKf(m_kfOpacity);
  connect(m_text, &QLineEdit::textChanged, this, [this](const QString &t) {
    if (!m_id.isEmpty() && !m_blockXf)
      emit textChanged(m_id, t);
  });
  connect(m_fill, &QLineEdit::textChanged, this, [this](const QString &t) {
    if (!m_id.isEmpty() && !m_blockXf)
      emit fillChanged(m_id, t.trimmed());
  });
  connect(m_lookPreset, qOverload<int>(&QComboBox::currentIndexChanged), this, [this](int) {
    if (m_blockLook)
      return;
    applyPreset(m_lookPreset->currentData().toString());
    emitLook();
  });
  auto onLookSpin = [this] {
    if (m_blockLook)
      return;
    if (m_lookPreset) {
      QSignalBlocker b(m_lookPreset);
      m_lookPreset->setCurrentIndex(0);
    }
    emitLook();
  };
  connect(m_brightness, qOverload<double>(&QDoubleSpinBox::valueChanged), this, onLookSpin);
  connect(m_contrast, qOverload<double>(&QDoubleSpinBox::valueChanged), this, onLookSpin);
  connect(m_saturation, qOverload<double>(&QDoubleSpinBox::valueChanged), this, onLookSpin);
  connect(m_temperature, qOverload<double>(&QDoubleSpinBox::valueChanged), this, onLookSpin);
  connect(m_tint, qOverload<double>(&QDoubleSpinBox::valueChanged), this, onLookSpin);

  connect(m_maskOn, &QCheckBox::toggled, this, [this](bool) { emitMask(); });
  connect(m_maskKind, qOverload<int>(&QComboBox::currentIndexChanged), this,
          [this](int) { emitMask(); });
  connect(m_maskFeather, qOverload<double>(&QDoubleSpinBox::valueChanged), this,
          [this](double) { emitMask(); });
  connect(m_maskInvert, &QCheckBox::toggled, this, [this](bool) { emitMask(); });

  connect(m_sphOn, &QCheckBox::toggled, this, [this](bool) { emitSpherical(); });
  connect(m_sphYaw, qOverload<double>(&QDoubleSpinBox::valueChanged), this,
          [this](double) { emitSpherical(); });
  connect(m_sphPitch, qOverload<double>(&QDoubleSpinBox::valueChanged), this,
          [this](double) { emitSpherical(); });
  connect(m_sphFov, qOverload<double>(&QDoubleSpinBox::valueChanged), this,
          [this](double) { emitSpherical(); });
  updateBodyVisibility();
}

void InspectorPanel::emitLook() {
  emit lookChanged(m_brightness->value(), m_contrast->value(), m_saturation->value(),
                   m_temperature->value(), m_tint->value(),
                   m_lookPreset ? m_lookPreset->currentData().toString() : QString());
}

void InspectorPanel::applyPreset(const QString &id) {
  m_blockLook = true;
  if (id == QLatin1String("neutral")) {
    m_brightness->setValue(0.0);
    m_contrast->setValue(1.0);
    m_saturation->setValue(1.0);
    m_temperature->setValue(0.0);
    m_tint->setValue(0.0);
  } else if (id == QLatin1String("vivid")) {
    m_brightness->setValue(0.04);
    m_contrast->setValue(1.15);
    m_saturation->setValue(1.35);
    m_temperature->setValue(0.05);
    m_tint->setValue(0.0);
  } else if (id == QLatin1String("warm")) {
    m_brightness->setValue(0.02);
    m_contrast->setValue(1.05);
    m_saturation->setValue(1.1);
    m_temperature->setValue(0.45);
    m_tint->setValue(0.05);
  } else if (id == QLatin1String("cool")) {
    m_brightness->setValue(0.0);
    m_contrast->setValue(1.05);
    m_saturation->setValue(1.05);
    m_temperature->setValue(-0.4);
    m_tint->setValue(-0.05);
  }
  m_blockLook = false;
}

void InspectorPanel::emitMask() {
  if (m_blockMask)
    return;
  ClipMask m;
  m.enabled = m_maskOn && m_maskOn->isChecked();
  m.kind = m_maskKind ? m_maskKind->currentData().toString() : QStringLiteral("ellipse");
  m.feather = m_maskFeather ? m_maskFeather->value() : 0.0;
  m.invert = m_maskInvert && m_maskInvert->isChecked();
  // Keep rect from timeline; MainWindow merges.
  emit maskChanged(m);
}

void InspectorPanel::emitSpherical() {
  if (m_blockSph)
    return;
  ClipSpherical s;
  s.enabled = m_sphOn && m_sphOn->isChecked();
  s.yaw = m_sphYaw ? m_sphYaw->value() : 0.0;
  s.pitch = m_sphPitch ? m_sphPitch->value() : 0.0;
  s.fov = m_sphFov ? m_sphFov->value() : 90.0;
  emit sphericalChanged(s);
}

void InspectorPanel::setLook(double brightness, double contrast, double saturation,
                             double temperature, double tint, const QString &preset) {
  m_blockLook = true;
  if (m_brightness)
    m_brightness->setValue(brightness);
  if (m_contrast)
    m_contrast->setValue(contrast);
  if (m_saturation)
    m_saturation->setValue(saturation);
  if (m_temperature)
    m_temperature->setValue(temperature);
  if (m_tint)
    m_tint->setValue(tint);
  if (m_lookPreset) {
    int idx = 0;
    for (int i = 0; i < m_lookPreset->count(); ++i) {
      if (m_lookPreset->itemData(i).toString() == preset) {
        idx = i;
        break;
      }
    }
    m_lookPreset->setCurrentIndex(idx);
  }
  m_blockLook = false;
}

void InspectorPanel::setContextTitle(const QString &title, const QString &subtitle) {
  if (m_header) {
    m_header->setTitle(title);
    m_header->setSubtitle(subtitle);
  }
}

void InspectorPanel::setTimelineClip(const QString &id, bool linkedAv, double start,
                                     double sourceIn, double duration, double speed, double volume,
                                     double fadeIn, double fadeOut, const ClipMask &mask,
                                     const ClipSpherical &sph, const ClipTransform &xf,
                                     const QVector<KeyframeTrack> &keyframes) {
  m_xfIsClip = !id.isEmpty();
  m_id = id;
  if (m_clipMeta) {
    if (id.isEmpty())
      m_clipMeta->setText(QStringLiteral("Ningún clip seleccionado"));
    else
      m_clipMeta->setText(QStringLiteral("Inicio %1 s · In de fuente %2 s · Duración %3 s")
                              .arg(start, 0, 'f', 2)
                              .arg(sourceIn, 0, 'f', 2)
                              .arg(duration, 0, 'f', 2));
  }
  if (m_clipLink) {
    if (id.isEmpty())
      m_clipLink->setText(QString());
    else if (linkedAv)
      m_clipLink->setText(vs::inspectorLinkedCopy());
    else
      m_clipLink->setText(vs::inspectorUnlinkedCopy());
  }
  if (m_clipSpeed) {
    m_blockSpeed = true;
    m_clipSpeed->setEnabled(!id.isEmpty());
    int idx = 1;
    for (int i = 0; i < m_clipSpeed->count(); ++i) {
      if (qAbs(m_clipSpeed->itemData(i).toDouble() - speed) < 0.05) {
        idx = i;
        break;
      }
    }
    m_clipSpeed->setCurrentIndex(id.isEmpty() ? 1 : idx);
    m_blockSpeed = false;
  }
  m_blockAudio = true;
  if (m_clipVolume) {
    m_clipVolume->setEnabled(!id.isEmpty());
    m_clipVolume->setValue(id.isEmpty() ? 1.0 : qBound(0.0, volume, 1.5));
  }
  if (m_clipFadeIn) {
    m_clipFadeIn->setEnabled(!id.isEmpty());
    m_clipFadeIn->setValue(id.isEmpty() ? 0.0 : qMax(0.0, fadeIn));
  }
  if (m_clipFadeOut) {
    m_clipFadeOut->setEnabled(!id.isEmpty());
    m_clipFadeOut->setValue(id.isEmpty() ? 0.0 : qMax(0.0, fadeOut));
  }
  m_blockAudio = false;
  m_blockMask = true;
  if (m_maskOn)
    m_maskOn->setChecked(mask.enabled);
  if (m_maskKind) {
    int ki = m_maskKind->findData(mask.kind);
    m_maskKind->setCurrentIndex(ki >= 0 ? ki : 0);
  }
  if (m_maskFeather)
    m_maskFeather->setValue(mask.feather);
  if (m_maskInvert)
    m_maskInvert->setChecked(mask.invert);
  for (QWidget *w :
       std::initializer_list<QWidget *>{m_maskOn, m_maskKind, m_maskFeather, m_maskInvert}) {
    if (w)
      w->setEnabled(!id.isEmpty());
  }
  m_blockMask = false;

  m_blockSph = true;
  if (m_sphOn)
    m_sphOn->setChecked(sph.enabled);
  if (m_sphYaw)
    m_sphYaw->setValue(sph.yaw);
  if (m_sphPitch)
    m_sphPitch->setValue(sph.pitch);
  if (m_sphFov)
    m_sphFov->setValue(sph.fov > 1 ? sph.fov : 90.0);
  for (QWidget *w : std::initializer_list<QWidget *>{m_sphOn, m_sphYaw, m_sphPitch, m_sphFov}) {
    if (w)
      w->setEnabled(!id.isEmpty());
  }
  m_blockSph = false;

  m_blockXf = true;
  if (m_x)
    m_x->setValue(xf.x);
  if (m_y)
    m_y->setValue(xf.y);
  if (m_w)
    m_w->setValue(xf.w);
  if (m_h)
    m_h->setValue(xf.h);
  if (m_rot)
    m_rot->setValue(xf.rotation);
  if (m_scale)
    m_scale->setValue(xf.scale);
  if (m_opacity)
    m_opacity->setValue(xf.opacity);
  auto hasKf = [&](const QString &prop) {
    for (const KeyframeTrack &tr : keyframes) {
      if (tr.property == prop && !tr.keys.isEmpty())
        return true;
    }
    return false;
  };
  if (m_kfX)
    m_kfX->setChecked(hasKf(QStringLiteral("x")));
  if (m_kfY)
    m_kfY->setChecked(hasKf(QStringLiteral("y")));
  if (m_kfScale)
    m_kfScale->setChecked(hasKf(QStringLiteral("scale")));
  if (m_kfRot)
    m_kfRot->setChecked(hasKf(QStringLiteral("rotation")));
  if (m_kfOpacity)
    m_kfOpacity->setChecked(hasKf(QStringLiteral("opacity")));
  m_blockXf = false;

  if (m_unlinkBtn)
    m_unlinkBtn->setEnabled(!id.isEmpty() && linkedAv);
  if (m_linkBtn)
    m_linkBtn->setEnabled(!id.isEmpty() && !linkedAv);
  if (m_moreBox) {
    const QSignalBlocker blockMore(m_moreBox);
    const bool open = mask.enabled || sph.enabled;
    m_moreBox->setChecked(open);
    if (m_moreInner)
      m_moreInner->setVisible(open);
  }
  if (!id.isEmpty() && m_tabs && m_clipPage)
    m_tabs->setCurrentWidget(m_clipPage);
  updateBodyVisibility();
}

void InspectorPanel::setTarget(const QString &id, const QString &kind, const QString &text,
                               const QRectF &rect, const QString &fill) {
  Q_UNUSED(kind);
  m_xfIsClip = false;
  m_blockXf = true;
  m_id = id;
  if (m_text)
    m_text->setText(text);
  if (m_fill)
    m_fill->setText(fill.isEmpty() ? QStringLiteral("#ffffff") : fill);
  if (!rect.isNull() && rect.isValid()) {
    if (m_x)
      m_x->setValue(rect.x());
    if (m_y)
      m_y->setValue(rect.y());
    if (m_w)
      m_w->setValue(rect.width());
    if (m_h)
      m_h->setValue(rect.height());
  }
  m_blockXf = false;
  syncEnabled();
  if (!id.isEmpty() && m_tabs && m_textPage)
    m_tabs->setCurrentWidget(m_textPage);
  updateBodyVisibility();
}

void InspectorPanel::syncEnabled() {
  const bool on = !m_id.isEmpty();
  if (m_text)
    m_text->setEnabled(on);
  if (m_fill)
    m_fill->setEnabled(on);
  for (QDoubleSpinBox *s : {m_x, m_y, m_w, m_h}) {
    if (s)
      s->setEnabled(on);
  }
}

void InspectorPanel::updateBodyVisibility() {
  if (!m_body || !m_emptyPage || !m_tabs)
    return;
  m_body->setCurrentWidget(m_id.isEmpty() ? m_emptyPage : static_cast<QWidget *>(m_tabs));
}
