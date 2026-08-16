#include "ui/StudioSidePanels.h"

#include <QHBoxLayout>
#include <QLabel>
#include <QListWidget>
#include <QPlainTextEdit>
#include <QPushButton>
#include <QSlider>
#include <QVBoxLayout>
#include <QWidget>

StudioSidePanels::StudioSidePanels(QWidget *parent) : QTabWidget(parent) {
  auto *cap = new QWidget(this);
  auto *cl = new QVBoxLayout(cap);
  m_captions = new QPlainTextEdit(cap);
  m_captions->setPlaceholderText(QStringLiteral("SRT / captions…"));
  auto *autoCap = new QPushButton(QStringLiteral("Auto desde ASR"), cap);
  cl->addWidget(m_captions, 1);
  cl->addWidget(autoCap);
  addTab(cap, QStringLiteral("Captions"));
  connect(m_captions, &QPlainTextEdit::textChanged, this, [this] {
    emit captionsChanged(m_captions->toPlainText());
  });

  auto *el = new QWidget(this);
  auto *elLay = new QVBoxLayout(el);
  m_elements = new QListWidget(el);
  for (const char *k : {"text", "shape", "image", "lower-third"})
    m_elements->addItem(QString::fromUtf8(k));
  auto *addBtn = new QPushButton(QStringLiteral("Añadir al canvas"), el);
  elLay->addWidget(m_elements, 1);
  elLay->addWidget(addBtn);
  addTab(el, QStringLiteral("Elementos"));
  connect(addBtn, &QPushButton::clicked, this, [this] {
    if (m_elements->currentItem())
      emit elementAddRequested(m_elements->currentItem()->text());
  });

  auto *bg = new QWidget(this);
  auto *bgLay = new QVBoxLayout(bg);
  m_backgrounds = new QListWidget(bg);
  m_backgrounds->addItems({QStringLiteral("Negro"), QStringLiteral("Gradiente"),
                           QStringLiteral("Blur media"), QStringLiteral("Importar…")});
  bgLay->addWidget(m_backgrounds);
  addTab(bg, QStringLiteral("Fondos"));
  connect(m_backgrounds, &QListWidget::itemClicked, this, [this](QListWidgetItem *it) {
    emit backgroundSelected(it->text());
  });

  auto *au = new QWidget(this);
  auto *auLay = new QVBoxLayout(au);
  m_voice = new QSlider(Qt::Horizontal, au);
  m_music = new QSlider(Qt::Horizontal, au);
  m_voice->setRange(-30, 12);
  m_music->setRange(-60, 0);
  m_voice->setValue(0);
  m_music->setValue(-18);
  auLay->addWidget(new QLabel(QStringLiteral("Voz"), au));
  auLay->addWidget(m_voice);
  auLay->addWidget(new QLabel(QStringLiteral("Música"), au));
  auLay->addWidget(m_music);
  auLay->addStretch();
  addTab(au, QStringLiteral("Audio"));
  auto emitMix = [this] {
    emit mixChanged(m_voice->value(), m_music->value());
  };
  connect(m_voice, &QSlider::valueChanged, this, emitMix);
  connect(m_music, &QSlider::valueChanged, this, emitMix);
}
