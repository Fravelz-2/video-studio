#include "ui/StudioSidePanels.h"
#include "ui/PanelHeader.h"
#include "ui/Theme.h"

#include <QComboBox>
#include <QDrag>
#include <QLabel>
#include <QMimeData>
#include <QMouseEvent>
#include <QPlainTextEdit>
#include <QPushButton>
#include <QSignalBlocker>
#include <QSlider>
#include <QtGlobal>
#include <QVBoxLayout>
#include <QWidget>

namespace {

class TextPresetDragLabel : public QLabel {
public:
  explicit TextPresetDragLabel(QWidget *parent = nullptr) : QLabel(parent) {
    setText(QStringLiteral("Arrastrar título al preview o a la línea de tiempo"));
    setObjectName(QStringLiteral("MutedLabel"));
    setCursor(Qt::OpenHandCursor);
    setAlignment(Qt::AlignCenter);
  }

protected:
  void mousePressEvent(QMouseEvent *event) override {
    if (event->button() != Qt::LeftButton)
      return;
    auto *drag = new QDrag(this);
    auto *mime = new QMimeData;
    mime->setData(QStringLiteral("application/x-studio-text-preset"), QByteArray("text"));
    drag->setMimeData(mime);
    drag->exec(Qt::CopyAction);
  }
};

} // namespace

StudioSidePanels::StudioSidePanels(QWidget *parent) : QTabWidget(parent) {
  vs::theme::polishTabWidget(this);

  auto *el = new QWidget(this);
  auto *elLay = new QVBoxLayout(el);
  elLay->setContentsMargins(8, 8, 8, 8);
  elLay->addWidget(
      new PanelHeader(QStringLiteral("Título"), QStringLiteral("Un título de texto en el canvas")));
  m_titleStyle = new QComboBox(el);
  m_titleStyle->addItem(QStringLiteral("Simple"), QStringLiteral("plain"));
  m_titleStyle->addItem(QStringLiteral("Negrita"), QStringLiteral("bold"));
  m_titleStyle->addItem(QStringLiteral("Sombra"), QStringLiteral("shadow"));
  m_titleStyle->addItem(QStringLiteral("Caja"), QStringLiteral("box"));
  m_titleStyle->setCurrentIndex(0);
  auto *styleHint = new QLabel(QStringLiteral("Estilo al añadir (también en export)"), el);
  styleHint->setObjectName(QStringLiteral("MutedLabel"));
  styleHint->setWordWrap(true);
  elLay->addWidget(styleHint);
  elLay->addWidget(m_titleStyle);
  auto *addBtn = new QPushButton(QStringLiteral("Añadir título"), el);
  elLay->addWidget(addBtn);
  auto *stickerBtn = new QPushButton(QStringLiteral("Pegatina (medio seleccionado)"), el);
  stickerBtn->setToolTip(
      QStringLiteral("Añade el medio de la biblioteca como imagen en el canvas (export overlay)."));
  elLay->addWidget(stickerBtn);
  elLay->addWidget(new TextPresetDragLabel(el));
  elLay->addStretch();
  addTab(el, QStringLiteral("Títulos"));
  connect(addBtn, &QPushButton::clicked, this,
          [this] { emit elementAddRequested(QStringLiteral("texto")); });
  connect(stickerBtn, &QPushButton::clicked, this,
          [this] { emit elementAddRequested(QStringLiteral("image")); });

  auto *cap = new QWidget(this);
  auto *cl = new QVBoxLayout(cap);
  cl->setContentsMargins(8, 8, 8, 8);
  cl->addWidget(new PanelHeader(QStringLiteral("Subtítulos"),
                                QStringLiteral("SRT del job activo → preview y export")));
  m_captions = new QPlainTextEdit(cap);
  m_captions->setPlaceholderText(QStringLiteral("Subtítulos SRT…"));
  m_srtError = new QLabel(cap);
  m_srtError->setWordWrap(true);
  vs::theme::setTone(m_srtError, "danger");
  m_srtError->hide();
  auto *autoCap = new QPushButton(QStringLiteral("Aplicar SRT del job"), cap);
  autoCap->setObjectName(QStringLiteral("AccentButton"));
  autoCap->setToolTip(
      QStringLiteral("Carga el SRT del job Automate activo y lo muestra en preview"));
  auto *capHint = new QLabel(
      QStringLiteral("Un clic: trae el SRT del último job con subtítulos y lo quema en preview."),
      cap);
  capHint->setObjectName(QStringLiteral("MutedLabel"));
  capHint->setWordWrap(true);
  cl->addWidget(m_captions, 1);
  cl->addWidget(m_srtError);
  cl->addWidget(capHint);
  cl->addWidget(autoCap);
  addTab(cap, QStringLiteral("Subtítulos"));
  connect(m_captions, &QPlainTextEdit::textChanged, this,
          [this] { emit captionsChanged(m_captions->toPlainText()); });
  connect(autoCap, &QPushButton::clicked, this, [this] { emit captionsLoadRequested(); });

  auto *au = new QWidget(this);
  auto *auLay = new QVBoxLayout(au);
  auLay->setContentsMargins(8, 8, 8, 8);
  auLay->addWidget(
      new PanelHeader(QStringLiteral("Audio"), QStringLiteral("Volumen de voz y de pistas +A")));
  m_voice = new QSlider(Qt::Horizontal, au);
  m_voice->setRange(0, 150);
  m_voice->setValue(100);
  m_voice->setAccessibleName(QStringLiteral("Volumen de voz"));
  m_voiceValue = new QLabel(QStringLiteral("100 %"), au);
  m_voiceValue->setObjectName(QStringLiteral("MonoLabel"));
  auLay->addWidget(new QLabel(QStringLiteral("Volumen de voz (vista previa y export)"), au));
  auLay->addWidget(m_voice);
  auLay->addWidget(m_voiceValue);
  m_music = new QSlider(Qt::Horizontal, au);
  m_music->setRange(0, 150);
  m_music->setValue(100);
  m_music->setAccessibleName(QStringLiteral("Volumen de música"));
  m_musicValue = new QLabel(QStringLiteral("100 %"), au);
  m_musicValue->setObjectName(QStringLiteral("MonoLabel"));
  auLay->addWidget(new QLabel(QStringLiteral("Volumen de música (pistas +A)"), au));
  auLay->addWidget(m_music);
  auLay->addWidget(m_musicValue);
  auLay->addStretch();
  addTab(au, QStringLiteral("Audio"));
  connect(m_voice, &QSlider::valueChanged, this, [this](int v) {
    if (m_voiceValue)
      m_voiceValue->setText(QStringLiteral("%1 %").arg(v));
    emit mixChanged();
  });
  connect(m_music, &QSlider::valueChanged, this, [this](int v) {
    if (m_musicValue)
      m_musicValue->setText(QStringLiteral("%1 %").arg(v));
    emit mixChanged();
  });
}

void StudioSidePanels::showCaptionsTab() { setCurrentIndex(1); }

void StudioSidePanels::setCaptionsText(const QString &srt) {
  if (m_captions) {
    // Restaurar texto por código no es una edición del usuario: no debe
    // ensuciar el proyecto (igual que setVoiceMix).
    QSignalBlocker block(m_captions);
    m_captions->setPlainText(srt);
  }
  setCaptionsError({});
}

void StudioSidePanels::setCaptionsError(const QString &err) {
  if (!m_srtError)
    return;
  m_srtError->setText(err);
  m_srtError->setVisible(!err.isEmpty());
}

QString StudioSidePanels::captionsText() const {
  return m_captions ? m_captions->toPlainText() : QString();
}

QString StudioSidePanels::titleStyle() const {
  if (!m_titleStyle)
    return QStringLiteral("plain");
  return m_titleStyle->currentData().toString();
}

int StudioSidePanels::voiceMix() const { return m_voice ? m_voice->value() : 100; }

void StudioSidePanels::setVoiceMix(int pct) {
  if (!m_voice)
    return;
  const int v = qBound(0, pct, 150);
  QSignalBlocker block(m_voice);
  m_voice->setValue(v);
  if (m_voiceValue)
    m_voiceValue->setText(QStringLiteral("%1 %").arg(v));
}

int StudioSidePanels::musicMix() const { return m_music ? m_music->value() : 100; }

void StudioSidePanels::setMusicMix(int pct) {
  if (!m_music)
    return;
  const int v = qBound(0, pct, 150);
  QSignalBlocker block(m_music);
  m_music->setValue(v);
  if (m_musicValue)
    m_musicValue->setText(QStringLiteral("%1 %").arg(v));
}
