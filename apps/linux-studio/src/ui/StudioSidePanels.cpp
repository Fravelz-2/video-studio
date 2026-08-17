#include "ui/StudioSidePanels.h"
#include "ui/PanelHeader.h"
#include "engine/EngineBridge.h"

#include <QDir>
#include <QFile>
#include <QFileDialog>
#include <QFileInfo>
#include <QHBoxLayout>
#include <QLabel>
#include <QListWidget>
#include <QListWidgetItem>
#include <QMessageBox>
#include <QPlainTextEdit>
#include <QPushButton>
#include <QSlider>
#include <QStandardPaths>
#include <QVBoxLayout>
#include <QWidget>

StudioSidePanels::StudioSidePanels(QWidget *parent) : QTabWidget(parent) {
  auto *cap = new QWidget(this);
  auto *cl = new QVBoxLayout(cap);
  cl->setContentsMargins(8, 8, 8, 8);
  cl->addWidget(new PanelHeader(QStringLiteral("Subtítulos"),
                                QStringLiteral("SRT manual o generado por ASR")));
  m_captions = new QPlainTextEdit(cap);
  m_captions->setPlaceholderText(QStringLiteral("Subtítulos SRT…"));
  auto *autoCap = new QPushButton(QStringLiteral("Auto desde ASR"), cap);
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
  m_elements->addItems({QStringLiteral("texto"), QStringLiteral("forma"),
                        QStringLiteral("imagen"), QStringLiteral("lower-third")});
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
  m_voice->setRange(0, 150);
  m_music->setRange(0, 100);
  m_voice->setValue(100);
  m_music->setValue(30);
  auLay->addWidget(new QLabel(QStringLiteral("Voz (preview)"), au));
  auLay->addWidget(m_voice);
  auLay->addWidget(new QLabel(QStringLiteral("Música (mezcla jobs)"), au));
  auLay->addWidget(m_music);
  auto *bedRow = new QHBoxLayout;
  auto *bedBtn = new QPushButton(QStringLiteral("Elegir bed music…"), au);
  bedRow->addWidget(bedBtn);
  bedRow->addStretch();
  auLay->addLayout(bedRow);
  auLay->addStretch();
  addTab(au, QStringLiteral("Audio"));
  auto emitMix = [this] { emit mixChanged(m_voice->value(), m_music->value()); };
  connect(m_voice, &QSlider::valueChanged, this, emitMix);
  connect(m_music, &QSlider::valueChanged, this, emitMix);
  connect(bedBtn, &QPushButton::clicked, this, [this] {
    const QString src = QFileDialog::getOpenFileName(
        this, QStringLiteral("Bed music"),
        QStandardPaths::writableLocation(QStandardPaths::MusicLocation),
        QStringLiteral("Audio (*.mp3 *.wav *.m4a *.ogg)"));
    if (src.isEmpty())
      return;
    const QString dest = EngineBridge::dataRoot() + QStringLiteral("/music/bed.mp3");
    QDir().mkpath(QFileInfo(dest).absolutePath());
    if (QFile::exists(dest))
      QFile::remove(dest);
    if (!QFile::copy(src, dest)) {
      QMessageBox::warning(this, QStringLiteral("Música"),
                           QStringLiteral("No se pudo copiar a %1").arg(dest));
      return;
    }
    QMessageBox::information(this, QStringLiteral("Música"),
                           QStringLiteral("Bed music guardado en %1").arg(dest));
  });
}

void StudioSidePanels::setCaptionsText(const QString &srt) {
  if (m_captions)
    m_captions->setPlainText(srt);
}

QString StudioSidePanels::captionsText() const {
  return m_captions ? m_captions->toPlainText() : QString();
}

int StudioSidePanels::voiceMix() const { return m_voice ? m_voice->value() : 100; }

int StudioSidePanels::musicMix() const { return m_music ? m_music->value() : 30; }
