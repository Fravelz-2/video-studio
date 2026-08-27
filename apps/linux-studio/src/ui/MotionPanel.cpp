#include "ui/MotionPanel.h"
#include "ui/EffectCatalog.h"
#include "ui/FilterStackWidget.h"
#include "ui/PanelHeader.h"
#include "ui/SectionFrame.h"

#include <QAbstractButton>
#include <QButtonGroup>
#include <QDoubleSpinBox>
#include <QFrame>
#include <QLabel>
#include <QPushButton>
#include <QScrollArea>
#include <QSignalBlocker>
#include <QVBoxLayout>

MotionPanel::MotionPanel(QWidget *parent) : QWidget(parent) {
  auto *outer = new QVBoxLayout(this);
  outer->setContentsMargins(0, 0, 0, 0);
  auto *scroll = new QScrollArea(this);
  scroll->setWidgetResizable(true);
  scroll->setFrameShape(QFrame::NoFrame);
  auto *inner = new QWidget(scroll);
  auto *lay = new QVBoxLayout(inner);
  lay->setContentsMargins(8, 8, 8, 8);
  lay->setSpacing(8);

  m_header =
      new PanelHeader(QStringLiteral("Efectos"),
                      QStringLiteral("Transición, filtros del clip y animación de títulos"), inner);
  lay->addWidget(m_header);

  auto *trans = new SectionFrame(QStringLiteral("Transiciones"), inner);
  auto *btns = new QVBoxLayout();
  btns->setContentsMargins(0, 0, 0, 0);
  btns->setSpacing(4);

  m_group = new QButtonGroup(this);
  m_group->setExclusive(true);

  auto addChoice = [&](const QString &id, const QString &label) {
    auto *b = new QPushButton(label, inner);
    b->setCheckable(true);
    b->setProperty("effectId", id);
    m_group->addButton(b);
    btns->addWidget(b);
  };
  int n = 0;
  const vs::TransitionInfo *rows = vs::transitionTable(&n);
  QStringList seen;
  for (int i = 0; i < n; ++i) {
    const QString id = QString::fromLatin1(rows[i].id);
    if (id == QLatin1String("slide") || id == QLatin1String("wipe"))
      continue; // aliases; canonical buttons below
    if (seen.contains(id))
      continue;
    seen << id;
    addChoice(id, QString::fromUtf8(rows[i].labelEs));
  }
  addChoice(QString(), QStringLiteral("Corte seco"));
  m_duration = new QDoubleSpinBox(inner);
  m_duration->setRange(vs::kTransitionDurMin, vs::kTransitionDurMax);
  m_duration->setSingleStep(0.05);
  m_duration->setDecimals(2);
  m_duration->setSuffix(QStringLiteral(" s"));
  m_duration->setValue(vs::kDefaultTransitionDur);
  m_duration->setToolTip(QStringLiteral("Duración del cruce (export y compositor)"));
  btns->addWidget(new QLabel(QStringLiteral("Duración"), inner));
  btns->addWidget(m_duration);
  trans->setContentLayout(btns);
  lay->addWidget(trans);

  m_hint = new QLabel(QStringLiteral("La transición se marca en el borde derecho del clip. "
                                     "En secuencia el compositor mezcla los dos clips; "
                                     "modo Medio sigue siendo un archivo (fundido de pista)."),
                      inner);
  m_hint->setObjectName(QStringLiteral("MutedLabel"));
  m_hint->setWordWrap(true);
  lay->addWidget(m_hint);

  auto *filt = new SectionFrame(QStringLiteral("Filtros del clip"), inner);
  auto *filtLay = new QVBoxLayout();
  m_stack = new FilterStackWidget(inner);
  filtLay->addWidget(m_stack);
  auto *filtHint = new QLabel(
      QStringLiteral("Look, máscara, blur y B/N se ven en Secuencia. LUT, chromakey y 360: "
                     "modo Medio y el export."),
      inner);
  filtHint->setObjectName(QStringLiteral("MutedLabel"));
  filtHint->setWordWrap(true);
  filtLay->addWidget(filtHint);
  filt->setContentLayout(filtLay);
  lay->addWidget(filt);

  auto *anima = new SectionFrame(QStringLiteral("Animación de títulos"), inner);
  auto *animaLay = new QVBoxLayout();
  animaLay->setContentsMargins(0, 0, 0, 0);
  animaLay->setSpacing(6);
  m_animIn = new QPushButton(QStringLiteral("Entrada en fundido"), inner);
  m_animIn->setCheckable(true);
  m_animOut = new QPushButton(QStringLiteral("Salida en fundido"), inner);
  m_animOut->setCheckable(true);
  animaLay->addWidget(m_animIn);
  animaLay->addWidget(m_animOut);
  anima->setContentLayout(animaLay);
  lay->addWidget(anima);

  auto *animaHint = new QLabel(
      QStringLiteral("Afecta a todos los títulos del proyecto, no al clip seleccionado."), inner);
  animaHint->setObjectName(QStringLiteral("MutedLabel"));
  animaHint->setWordWrap(true);
  lay->addWidget(animaHint);
  lay->addStretch();
  scroll->setWidget(inner);
  outer->addWidget(scroll);

  connect(m_group, &QButtonGroup::buttonClicked, this, [this](QAbstractButton *b) {
    emit transitionChosen(b->property("effectId").toString());
  });
  connect(m_duration, qOverload<double>(&QDoubleSpinBox::valueChanged), this, [this](double v) {
    if (m_blockDur)
      return;
    emit transitionDurationChanged(v);
  });
  connect(m_stack, &FilterStackWidget::filtersChanged, this, &MotionPanel::filtersChanged);
  connect(m_animIn, &QPushButton::clicked, this, &MotionPanel::emitTitleAnim);
  connect(m_animOut, &QPushButton::clicked, this, &MotionPanel::emitTitleAnim);

  TimelineClip empty;
  setClipContext(false, empty);
}

void MotionPanel::emitTitleAnim() {
  emit titleAnimToggled(m_animIn && m_animIn->isChecked(), m_animOut && m_animOut->isChecked());
}

void MotionPanel::setTitleAnim(bool animIn, bool animOut) {
  const QSignalBlocker blockIn(m_animIn);
  const QSignalBlocker blockOut(m_animOut);
  if (m_animIn)
    m_animIn->setChecked(animIn);
  if (m_animOut)
    m_animOut->setChecked(animOut);
}

void MotionPanel::applyEnabled(bool on) {
  if (!m_group)
    return;
  for (QAbstractButton *b : m_group->buttons())
    b->setEnabled(on);
  if (m_duration)
    m_duration->setEnabled(on);
  if (m_stack)
    m_stack->setEnabled(on);
}

void MotionPanel::setClipContext(bool hasClip, const TimelineClip &clip) {
  applyEnabled(hasClip);
  if (m_header) {
    m_header->setSubtitle(hasClip ? QStringLiteral("Clip seleccionado")
                                  : QStringLiteral("Selecciona un clip"));
  }
  TimelineClip migrated = clip;
  vs::migrateLegacyEffects(migrated);
  QString wanted = vs::canonicalTransitionId(vs::outgoingTransitionId(migrated));
  if (!m_group)
    return;

  m_group->setExclusive(false);
  for (QAbstractButton *b : m_group->buttons()) {
    const QString id = vs::canonicalTransitionId(b->property("effectId").toString());
    const bool match = !id.isEmpty() && id == wanted;
    b->setChecked(hasClip && match);
  }
  if (hasClip && wanted.isEmpty()) {
    for (QAbstractButton *b : m_group->buttons()) {
      if (b->property("effectId").toString().isEmpty())
        b->setChecked(true);
    }
  }
  m_group->setExclusive(true);

  m_blockDur = true;
  if (m_duration) {
    const double d =
        migrated.transition.duration > 0 ? migrated.transition.duration : vs::kDefaultTransitionDur;
    m_duration->setValue(vs::clampTransitionDuration(d));
  }
  m_blockDur = false;
  if (m_stack)
    m_stack->setFilters(migrated.filters);
}
