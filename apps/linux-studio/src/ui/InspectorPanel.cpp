#include "ui/InspectorPanel.h"
#include "ui/PanelHeader.h"

#include <QDoubleSpinBox>
#include <QFormLayout>
#include <QLineEdit>
#include <QPushButton>
#include <QTabWidget>
#include <QVBoxLayout>

InspectorPanel::InspectorPanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(8, 8, 8, 8);
  lay->setSpacing(6);
  lay->addWidget(new PanelHeader(
      QStringLiteral("Inspector"),
      QStringLiteral("Propiedades del elemento seleccionado")));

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
  xf->addRow(QStringLiteral("X"), m_x);
  xf->addRow(QStringLiteral("Y"), m_y);
  xf->addRow(QStringLiteral("W"), m_w);
  xf->addRow(QStringLiteral("H"), m_h);
  m_tabs->addTab(xfPage, QStringLiteral("Transformar"));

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
    if (m_id.isEmpty() || m_blockXf)
      return;
    emit transformChanged(m_id, m_x->value(), m_y->value(), m_w->value(), m_h->value());
  };
  connect(m_x, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  connect(m_y, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  connect(m_w, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  connect(m_h, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitXf);
  connect(m_text, &QLineEdit::textChanged, this, [this](const QString &t) {
    if (!m_id.isEmpty() && !m_blockXf)
      emit textChanged(m_id, t);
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

void InspectorPanel::setTarget(const QString &id, const QString &kind, const QString &text,
                              const QRectF &rect) {
  Q_UNUSED(kind);
  m_blockXf = true;
  m_id = id;
  if (m_text)
    m_text->setText(text);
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
}
