#include "ui/MotionPanel.h"
#include "ui/PanelHeader.h"
#include "ui/SectionFrame.h"

#include <QAbstractButton>
#include <QButtonGroup>
#include <QLabel>
#include <QPushButton>
#include <QSignalBlocker>
#include <QVBoxLayout>

MotionPanel::MotionPanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(8, 8, 8, 8);
  lay->setSpacing(8);

  m_header = new PanelHeader(QStringLiteral("Efectos"),
                             QStringLiteral("Transiciones y animaciones del clip"), this);
  lay->addWidget(m_header);

  auto *trans = new SectionFrame(QStringLiteral("Transiciones"), this);
  auto *btns = new QVBoxLayout();
  btns->setContentsMargins(0, 0, 0, 0);
  btns->setSpacing(6);

  m_group = new QButtonGroup(this);
  m_group->setExclusive(true);

  auto addChoice = [&](const QString &id, const QString &label) {
    auto *b = new QPushButton(label, this);
    b->setCheckable(true);
    b->setProperty("effectId", id);
    m_group->addButton(b);
    btns->addWidget(b);
  };
  addChoice(QStringLiteral("fade"), QStringLiteral("Fundido"));
  addChoice(QStringLiteral("slide"), QStringLiteral("Deslizamiento"));
  addChoice(QStringLiteral("fadeblack"), QStringLiteral("Fundido a negro"));
  addChoice(QStringLiteral("wipe"), QStringLiteral("Barrido"));
  addChoice(QString(), QStringLiteral("Corte seco"));
  trans->setContentLayout(btns);
  lay->addWidget(trans);

  m_hint = new QLabel(
      QStringLiteral("La transición se marca en el borde derecho del clip (F / → / B / W). "
                     "En preview: fundido de salida ≈ 0,5 s (también para Deslizamiento/Barrido). "
                     "Slide/wipe completos solo al exportar."),
      this);
  m_hint->setObjectName(QStringLiteral("MutedLabel"));
  m_hint->setWordWrap(true);
  lay->addWidget(m_hint);

  auto *anima = new SectionFrame(QStringLiteral("Animaciones"), this);
  auto *animaLay = new QVBoxLayout();
  animaLay->setContentsMargins(0, 0, 0, 0);
  animaLay->setSpacing(6);
  m_animIn = new QPushButton(QStringLiteral("Entrada en fundido"), this);
  m_animIn->setCheckable(true);
  m_animOut = new QPushButton(QStringLiteral("Salida en fundido"), this);
  m_animOut->setCheckable(true);
  animaLay->addWidget(m_animIn);
  animaLay->addWidget(m_animOut);
  anima->setContentLayout(animaLay);
  lay->addWidget(anima);

  auto *animaHint = new QLabel(
      QStringLiteral("La entrada/salida en fundido atenúa los títulos en preview y en el export "
                     "(≈ 0,5 s al inicio/fin del corte)."),
      this);
  animaHint->setObjectName(QStringLiteral("MutedLabel"));
  animaHint->setWordWrap(true);
  lay->addWidget(animaHint);
  lay->addStretch();

  connect(m_group, &QButtonGroup::buttonClicked, this, [this](QAbstractButton *b) {
    emit transitionChosen(b->property("effectId").toString());
  });
  connect(m_animIn, &QPushButton::clicked, this, [this](bool on) {
    emit animationToggled(QStringLiteral("anim-in"), on);
  });
  connect(m_animOut, &QPushButton::clicked, this, [this](bool on) {
    emit animationToggled(QStringLiteral("anim-out"), on);
  });

  setClipContext(false, {});
}

void MotionPanel::applyEnabled(bool on) {
  if (!m_group)
    return;
  for (QAbstractButton *b : m_group->buttons())
    b->setEnabled(on);
  if (m_animIn)
    m_animIn->setEnabled(on);
  if (m_animOut)
    m_animOut->setEnabled(on);
}

void MotionPanel::setClipContext(bool hasClip, const QStringList &effects) {
  applyEnabled(hasClip);
  if (m_header) {
    m_header->setSubtitle(hasClip ? QStringLiteral("Clip seleccionado")
                                  : QStringLiteral("Selecciona un clip en la pista"));
  }
  if (!m_group)
    return;

  QString wanted;
  if (effects.contains(QStringLiteral("fade")))
    wanted = QStringLiteral("fade");
  else if (effects.contains(QStringLiteral("slide")))
    wanted = QStringLiteral("slide");
  else if (effects.contains(QStringLiteral("fadeblack")))
    wanted = QStringLiteral("fadeblack");
  else if (effects.contains(QStringLiteral("wipe")))
    wanted = QStringLiteral("wipe");

  m_group->setExclusive(false);
  for (QAbstractButton *b : m_group->buttons()) {
    const bool match = b->property("effectId").toString() == wanted;
    b->setChecked(hasClip && match);
  }
  // Corte seco when no transition
  if (hasClip && wanted.isEmpty()) {
    for (QAbstractButton *b : m_group->buttons()) {
      if (b->property("effectId").toString().isEmpty())
        b->setChecked(true);
    }
  }
  m_group->setExclusive(true);

  const QSignalBlocker blockIn(m_animIn);
  const QSignalBlocker blockOut(m_animOut);
  if (m_animIn)
    m_animIn->setChecked(hasClip && effects.contains(QStringLiteral("anim-in")));
  if (m_animOut)
    m_animOut->setChecked(hasClip && effects.contains(QStringLiteral("anim-out")));
}
