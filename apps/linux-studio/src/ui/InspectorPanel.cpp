#include "ui/InspectorPanel.h"
#include "ui/PanelHeader.h"
#include "ui/Theme.h"

#include <QDoubleSpinBox>
#include <QFormLayout>
#include <QLabel>
#include <QLineEdit>
#include <QPushButton>
#include <QTabWidget>
#include <QVBoxLayout>

InspectorPanel::InspectorPanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(8, 8, 8, 8);
  lay->setSpacing(6);
  m_header = new PanelHeader(QStringLiteral("Inspector"),
                             QStringLiteral("Selecciona un clip en la pista"), this);
  lay->addWidget(m_header);

  m_tabs = new QTabWidget(this);
  vs::theme::polishTabWidget(m_tabs);
  lay->addWidget(m_tabs, 1);

  m_textPage = new QWidget(m_tabs);
  auto *tf = new QFormLayout(m_textPage);
  m_text = new QLineEdit(m_textPage);
  tf->addRow(QStringLiteral("Texto"), m_text);
  m_tabs->addTab(m_textPage, QStringLiteral("Texto"));

  m_xfPage = new QWidget(m_tabs);
  auto *xf = new QFormLayout(m_xfPage);
  auto spin = [&](QDoubleSpinBox *&s, double a, double b) {
    s = new QDoubleSpinBox(m_xfPage);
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
  xf->addRow(QStringLiteral("X"), m_x);
  xf->addRow(QStringLiteral("Y"), m_y);
  xf->addRow(QStringLiteral("W"), m_w);
  xf->addRow(QStringLiteral("H"), m_h);
  auto *unitHint = new QLabel(QStringLiteral("Unidades: fracción del fotograma"), m_xfPage);
  unitHint->setObjectName(QStringLiteral("MutedLabel"));
  unitHint->setWordWrap(true);
  xf->addRow(unitHint);
  m_tabs->addTab(m_xfPage, QStringLiteral("Transformar"));

  m_colorPage = new QWidget(m_tabs);
  auto *cf = new QFormLayout(m_colorPage);
  auto colorSpin = [&](QDoubleSpinBox *&s, double a, double b, double v) {
    s = new QDoubleSpinBox(m_colorPage);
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
  auto *lookHint = new QLabel(QStringLiteral("Look global del export (no es por clip)."), m_colorPage);
  lookHint->setObjectName(QStringLiteral("MutedLabel"));
  lookHint->setWordWrap(true);
  cf->addRow(lookHint);
  m_tabs->addTab(m_colorPage, QStringLiteral("Color"));

  m_clipPage = new QWidget(m_tabs);
  auto *cl = new QVBoxLayout(m_clipPage);
  m_clipMeta = new QLabel(QStringLiteral("Ningún clip seleccionado"), m_clipPage);
  m_clipMeta->setObjectName(QStringLiteral("MutedLabel"));
  m_clipMeta->setWordWrap(true);
  cl->addWidget(m_clipMeta);
  m_clipLink = new QLabel(QStringLiteral("Sin clip seleccionado"), m_clipPage);
  m_clipLink->setObjectName(QStringLiteral("MutedLabel"));
  m_clipLink->setWordWrap(true);
  cl->addWidget(m_clipLink);
  m_unlinkBtn = new QPushButton(QStringLiteral("Desvincular audio"), m_clipPage);
  m_unlinkBtn->setEnabled(false);
  m_unlinkBtn->setToolTip(QStringLiteral("El ripple ya no mueve el par A/V"));
  cl->addWidget(m_unlinkBtn);
  m_linkBtn = new QPushButton(QStringLiteral("Vincular A/V"), m_clipPage);
  m_linkBtn->setEnabled(false);
  m_linkBtn->setToolTip(QStringLiteral("Empareja con un clip de la otra pista que coincida en tiempo"));
  cl->addWidget(m_linkBtn);
  cl->addStretch(1);
  m_tabs->addTab(m_clipPage, QStringLiteral("Clip"));
  connect(m_unlinkBtn, &QPushButton::clicked, this, &InspectorPanel::unlinkRequested);
  connect(m_linkBtn, &QPushButton::clicked, this, &InspectorPanel::linkRequested);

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
  auto emitLook = [this] {
    if (m_blockLook)
      return;
    emit lookChanged(m_brightness->value(), m_contrast->value(), m_saturation->value());
  };
  connect(m_brightness, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitLook);
  connect(m_contrast, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitLook);
  connect(m_saturation, qOverload<double>(&QDoubleSpinBox::valueChanged), this, emitLook);
  syncEnabled();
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

void InspectorPanel::setContextTitle(const QString &title, const QString &subtitle) {
  if (m_header) {
    m_header->setTitle(title);
    m_header->setSubtitle(subtitle);
  }
}

void InspectorPanel::setTimelineClip(const QString &id, bool linkedAv, double start,
                                     double sourceIn, double duration) {
  if (m_clipMeta) {
    if (id.isEmpty())
      m_clipMeta->setText(QStringLiteral("Ningún clip seleccionado"));
    else
      m_clipMeta->setText(
          QStringLiteral("Inicio %1 s · In de fuente %2 s · Duración %3 s")
              .arg(start, 0, 'f', 2)
              .arg(sourceIn, 0, 'f', 2)
              .arg(duration, 0, 'f', 2));
  }
  if (m_clipLink) {
    if (id.isEmpty())
      m_clipLink->setText(QString());
    else if (linkedAv)
      m_clipLink->setText(QStringLiteral("A/V vinculado: recorte y ripple mueven el par."));
    else
      m_clipLink->setText(QStringLiteral("Audio desvinculado."));
  }
  if (m_unlinkBtn)
    m_unlinkBtn->setEnabled(!id.isEmpty() && linkedAv);
  if (m_linkBtn)
    m_linkBtn->setEnabled(!id.isEmpty() && !linkedAv);
  if (!id.isEmpty() && m_tabs && m_clipPage)
    m_tabs->setCurrentWidget(m_clipPage);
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
  syncEnabled();
  if (!id.isEmpty() && m_tabs && m_textPage)
    m_tabs->setCurrentWidget(m_textPage);
}

void InspectorPanel::syncEnabled() {
  const bool on = !m_id.isEmpty();
  if (m_text)
    m_text->setEnabled(on);
  for (QDoubleSpinBox *s : {m_x, m_y, m_w, m_h}) {
    if (s)
      s->setEnabled(on);
  }
}
