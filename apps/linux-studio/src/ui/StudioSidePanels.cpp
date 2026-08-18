#include "ui/StudioSidePanels.h"
#include "ui/PanelHeader.h"
#include "engine/EngineBridge.h"

#include <QHBoxLayout>
#include <QLabel>
#include <QListWidget>
#include <QListWidgetItem>
#include <QPlainTextEdit>
#include <QPushButton>
#include <QSlider>
#include <QVBoxLayout>
#include <QWidget>

StudioSidePanels::StudioSidePanels(QWidget *parent) : QTabWidget(parent) {
  auto *cap = new QWidget(this);
  auto *cl = new QVBoxLayout(cap);
  cl->setContentsMargins(8, 8, 8, 8);
  cl->addWidget(new PanelHeader(QStringLiteral("Subtítulos"),
                                QStringLiteral("SRT del job o edición manual")));
  m_captions = new QPlainTextEdit(cap);
  m_captions->setPlaceholderText(QStringLiteral("Subtítulos SRT…"));
  auto *autoCap = new QPushButton(QStringLiteral("Cargar SRT del job"), cap);
  cl->addWidget(m_captions, 1);
  cl->addWidget(autoCap);
  addTab(cap, QStringLiteral("Subtítulos"));
  connect(m_captions, &QPlainTextEdit::textChanged, this, [this] {
    emit captionsChanged(m_captions->toPlainText());
  });
  connect(autoCap, &QPushButton::clicked, this, [this] {
    emit captionsChanged(QStringLiteral("__auto_asr__"));
  });

  auto *el = new QWidget(this);
  auto *elLay = new QVBoxLayout(el);
  m_elements = new QListWidget(el);
  m_elements->addItems({QStringLiteral("texto")});
  m_elements->setCurrentRow(0);
  auto *addBtn = new QPushButton(QStringLiteral("Añadir título al canvas"), el);
  elLay->addWidget(m_elements, 1);
  elLay->addWidget(addBtn);
  addTab(el, QStringLiteral("Elementos"));
  connect(addBtn, &QPushButton::clicked, this, [this] {
    emit elementAddRequested(QStringLiteral("texto"));
  });

  auto *au = new QWidget(this);
  auto *auLay = new QVBoxLayout(au);
  m_voice = new QSlider(Qt::Horizontal, au);
  m_voice->setRange(0, 150);
  m_voice->setValue(100);
  auLay->addWidget(new QLabel(QStringLiteral("Volumen de preview"), au));
  auLay->addWidget(m_voice);
  auLay->addStretch();
  addTab(au, QStringLiteral("Audio"));
  connect(m_voice, &QSlider::valueChanged, this, [this](int v) { emit mixChanged(v); });
}

void StudioSidePanels::setCaptionsText(const QString &srt) {
  if (m_captions)
    m_captions->setPlainText(srt);
}

QString StudioSidePanels::captionsText() const {
  return m_captions ? m_captions->toPlainText() : QString();
}

int StudioSidePanels::voiceMix() const { return m_voice ? m_voice->value() : 100; }
