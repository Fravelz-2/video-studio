#include "ui/InspectorPanel.h"

#include <QCheckBox>
#include <QDoubleSpinBox>
#include <QFormLayout>
#include <QLineEdit>
#include <QListWidget>
#include <QVBoxLayout>
#include <QWidget>

InspectorPanel::InspectorPanel(QWidget *parent) : QTabWidget(parent) {
  auto *textPage = new QWidget(this);
  auto *tf = new QFormLayout(textPage);
  m_text = new QLineEdit(textPage);
  tf->addRow(QStringLiteral("Texto"), m_text);
  addTab(textPage, QStringLiteral("Texto"));

  auto *xfPage = new QWidget(this);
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
  addTab(xfPage, QStringLiteral("Transformar"));

  auto *audioPage = new QWidget(this);
  auto *af = new QFormLayout(audioPage);
  m_gain = new QDoubleSpinBox(audioPage);
  m_gain->setRange(-60, 24);
  m_gain->setSuffix(QStringLiteral(" dB"));
  af->addRow(QStringLiteral("Ganancia"), m_gain);
  addTab(audioPage, QStringLiteral("Audio"));

  auto *fxPage = new QWidget(this);
  auto *fl = new QVBoxLayout(fxPage);
  m_effects = new QListWidget(fxPage);
  for (const char *e : {"Brillo", "Contraste", "Desenfoque", "Nitidez", "Viñeta",
                        "Fundido", "Disolver", "Recorte", "Máscara óvalo", "Máscara rect"}) {
    auto *item = new QListWidgetItem(QString::fromUtf8(e), m_effects);
    item->setFlags(item->flags() | Qt::ItemIsUserCheckable);
    item->setCheckState(Qt::Unchecked);
  }
  fl->addWidget(m_effects);
  addTab(fxPage, QStringLiteral("FX / Máscaras"));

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
}

void InspectorPanel::setTarget(const QString &id, const QString &kind) {
  m_id = id;
  Q_UNUSED(kind);
}
