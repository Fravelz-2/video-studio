#include "ui/SettingsDialog.h"

#include <QDialogButtonBox>
#include <QDoubleSpinBox>
#include <QFormLayout>
#include <QGroupBox>
#include <QLabel>
#include <QPushButton>
#include <QRadioButton>
#include <QSettings>
#include <QVBoxLayout>

const char SettingsDialog::kFilmstripRepeatKey[] = "timeline/filmstripRepeat";
const char SettingsDialog::kMinSpanKey[] = "timeline/minSpanSeconds";

bool SettingsDialog::filmstripRepeat() {
  return QSettings().value(QString::fromLatin1(kFilmstripRepeatKey), false).toBool();
}

double SettingsDialog::minSpanSeconds() {
  return QSettings().value(QString::fromLatin1(kMinSpanKey), 10.0).toDouble();
}

SettingsDialog::SettingsDialog(QWidget *parent) : QDialog(parent) {
  setWindowTitle(QStringLiteral("Ajustes"));
  setModal(true);
  resize(440, 360);

  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(16, 16, 16, 16);
  lay->setSpacing(12);

  auto *group = new QGroupBox(QStringLiteral("Línea de tiempo"), this);
  auto *gLay = new QVBoxLayout(group);
  m_strip = new QRadioButton(QStringLiteral("Ilustrar cada tramo"), group);
  m_repeat = new QRadioButton(QStringLiteral("Repetir captura inicial"), group);
  auto *hint = new QLabel(
      QStringLiteral("Ilustrar cada tramo muestra fotogramas distintos a lo largo del clip. "
                     "Repetir captura inicial tesela el primer fotograma hasta el final. "
                     "Cada tesela conserva su aspecto (no se estira al hacer zoom)."),
      group);
  hint->setObjectName(QStringLiteral("MutedLabel"));
  hint->setWordWrap(true);
  gLay->addWidget(m_strip);
  gLay->addWidget(m_repeat);
  gLay->addWidget(hint);

  auto *spanForm = new QFormLayout();
  m_minSpan = new QDoubleSpinBox(group);
  m_minSpan->setRange(0.5, 300.0);
  m_minSpan->setDecimals(1);
  m_minSpan->setSingleStep(0.5);
  m_minSpan->setSuffix(QStringLiteral(" s"));
  m_minSpan->setValue(minSpanSeconds());
  m_minSpan->setToolTip(QStringLiteral("Duración de la línea de tiempo vacía"));
  m_minSpan->setAccessibleName(QStringLiteral("Duración mínima"));
  spanForm->addRow(QStringLiteral("Duración mínima"), m_minSpan);
  gLay->addLayout(spanForm);

  const bool repeat = filmstripRepeat();
  m_strip->setChecked(!repeat);
  m_repeat->setChecked(repeat);

  connect(m_repeat, &QRadioButton::toggled, this, [this](bool on) {
    if (on)
      applyFilmstripRepeat(true);
  });
  connect(m_strip, &QRadioButton::toggled, this, [this](bool on) {
    if (on)
      applyFilmstripRepeat(false);
  });
  connect(m_minSpan, qOverload<double>(&QDoubleSpinBox::valueChanged), this,
          [this](double v) { applyMinSpan(v); });

  lay->addWidget(group);
  lay->addStretch(1);

  auto *box = new QDialogButtonBox(QDialogButtonBox::Close, this);
  if (QPushButton *close = box->button(QDialogButtonBox::Close))
    close->setText(QStringLiteral("Cerrar"));
  connect(box, &QDialogButtonBox::rejected, this, &QDialog::accept);
  connect(box, &QDialogButtonBox::accepted, this, &QDialog::accept);
  lay->addWidget(box);
}

void SettingsDialog::applyFilmstripRepeat(bool repeat) {
  QSettings().setValue(QString::fromLatin1(kFilmstripRepeatKey), repeat);
  emit filmstripRepeatChanged(repeat);
}

void SettingsDialog::applyMinSpan(double seconds) {
  QSettings().setValue(QString::fromLatin1(kMinSpanKey), seconds);
  emit minSpanChanged(seconds);
}
