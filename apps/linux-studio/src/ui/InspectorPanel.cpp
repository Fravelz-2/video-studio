#include "ui/InspectorPanel.h"
#include "ui/PanelHeader.h"

#include <QDoubleSpinBox>
#include <QFormLayout>
#include <QLineEdit>
#include <QListWidget>
#include <QPushButton>
#include <QTabWidget>
#include <QVBoxLayout>

InspectorPanel::InspectorPanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(8, 8, 8, 8);
  lay->setSpacing(6);
  lay->addWidget(new PanelHeader(
      QStringLiteral("Inspector"),
      QStringLiteral("Propiedades del elemento seleccionado en el canvas")));

  m_tabs = new QTabWidget(this);
  lay->addWidget(m_tabs, 1);

  auto *textPage = new QWidget(m_tabs);
  auto *tf = new QFormLayout(textPage);
  m_text = new QLineEdit(textPage);
  tf->addRow(QStringLiteral("Texto"), m_text);
  m_tabs->addTab(textPage, QStringLiteral("Texto"));

  auto *xfPage = new QWidget(m_tabs);
  auto *xf = new QFormLayout(xfPage);
  auto spin = [&](QDoubleSpinBox *&s, double a, double b) {
    s = new QDoubleSpinBox(xfPage);
    s->setRange(a, b);
    s->setDecimals(3);
    s->setSingleStep(0.01);
  };
  spin(m_x, -2, 2);
  spin(m_y, -2, 2);
  spin(m_w, 0.01, 2);
  spin(m_h, 0.01, 2);
  spin(m_rot, -360, 360);
  xf->addRow(QStringLiteral("X"), m_x);
  xf->addRow(QStringLiteral("Y"), m_y);
  xf->addRow(QStringLiteral("W"), m_w);
  xf->addRow(QStringLiteral("H"), m_h);
  xf->addRow(QStringLiteral("Rot"), m_rot);
  m_tabs->addTab(xfPage, QStringLiteral("Transformar"));

  auto *audioPage = new QWidget(m_tabs);
  auto *af = new QFormLayout(audioPage);
  m_gain = new QDoubleSpinBox(audioPage);
  m_gain->setRange(-60, 24);
  m_gain->setSuffix(QStringLiteral(" dB"));
  af->addRow(QStringLiteral("Ganancia"), m_gain);
  m_tabs->addTab(audioPage, QStringLiteral("Audio"));

  auto *fxPage = new QWidget(m_tabs);
  auto *fl = new QVBoxLayout(fxPage);
  m_effects = new QListWidget(fxPage);
  for (const char *e : {"Brillo", "Contraste", "Desenfoque", "Nitidez", "Viñeta",
                        "Fundido", "Disolver", "Recorte", "Máscara óvalo", "Máscara rect"}) {
    auto *item = new QListWidgetItem(QString::fromUtf8(e), m_effects);
    item->setFlags(item->flags() | Qt::ItemIsUserCheckable);
    item->setCheckState(Qt::Unchecked);
  }
  fl->addWidget(m_effects);
  m_tabs->addTab(fxPage, QStringLiteral("FX / Máscaras"));

  auto *colorPage = new QWidget(m_tabs);
  auto *cf = new QFormLayout(colorPage);
  auto colorSpin = [&](QDoubleSpinBox *&s, double a, double b, double v) {
    s = new QDoubleSpinBox(colorPage);
    s->setRange(a, b);
    s->setDecimals(2);
    s->setSingleStep(0.05);
    s->setValue(v);
  };
  colorSpin(m_brightness, -1.0, 1.0, 0.0);
  colorSpin(m_contrast, 0.25, 2.0, 1.0);
  colorSpin(m_saturation, 0.0, 2.0, 1.0);
  cf->addRow(QStringLiteral("Brillo"), m_brightness);
  cf->addRow(QStringLiteral("Contraste"), m_contrast);
  cf->addRow(QStringLiteral("Saturación"), m_saturation);
  m_tabs->addTab(colorPage, QStringLiteral("Color"));

  auto *clipPage = new QWidget(m_tabs);
  auto *cl = new QVBoxLayout(clipPage);
  m_unlinkBtn = new QPushButton(QStringLiteral("Desvincular A/V"), clipPage);
  m_unlinkBtn->setVisible(false);
  cl->addWidget(m_unlinkBtn);
  cl->addStretch(1);
  m_tabs->addTab(clipPage, QStringLiteral("Clip"));

  auto emitXf = [this] {
    if (m_id.isEmpty())
      return;
    emit transformChanged(m_id, m_x->value(), m_y->value(), m_w->value(), m_h->value(),
                          m_rot->value());
  };
  connect(m_x, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  connect(m_y, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  connect(m_w, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  connect(m_h, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  connect(m_rot, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  connect(m_text, &QLineEdit::textChanged, this, [this](const QString &t) {
    if (!m_id.isEmpty())
      emit textChanged(m_id, t);
  });
  connect(m_gain, qOverload<double>(&QDoubleSpinBox::valueChanged), this,
          &InspectorPanel::gainChanged);
  connect(m_effects, &QListWidget::itemChanged, this, [this](QListWidgetItem *it) {
    emit effectToggled(it->text(), it->checkState() == Qt::Checked);
  });
  connect(m_unlinkBtn, &QPushButton::clicked, this, &InspectorPanel::unlinkAvRequested);
  auto emitLook = [this] {
    if (m_blockLook)
      return;
    emit lookChanged(m_brightness->value(), m_contrast->value(), m_saturation->value());
  };
  connect(m_brightness, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitLook);
  connect(m_contrast, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitLook);
  connect(m_saturation, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitLook);
}

void InspectorPanel::setClipEffects(const QStringList &effects) {
  if (!m_effects)
    return;
  for (int i = 0; i < m_effects->count(); ++i) {
    QListWidgetItem *it = m_effects->item(i);
    it->setCheckState(effects.contains(it->text()) ? Qt::Checked : Qt::Unchecked);
  }
}

void InspectorPanel::setLook(double brightness, double contrast, double saturation) {
  m_blockLook = true;
  if (m_brightness)
    m_brightness->setValue(brightness);
  if (m_contrast)
    m_contrast->setValue(contrast);
  if (m_saturation)
    m_saturation->setValue(saturation);
  m_blockLook = false;
}

void InspectorPanel::setTimelineClip(const QString &id, bool linkedAv) {
  m_unlinkBtn->setVisible(!id.isEmpty() && linkedAv);
  if (!id.isEmpty() && linkedAv)
    m_tabs->setCurrentWidget(m_unlinkBtn->parentWidget());
}

void InspectorPanel::setTarget(const QString &id, const QString &kind) {
  m_id = id;
  Q_UNUSED(kind);
}
