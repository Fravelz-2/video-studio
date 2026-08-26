#include "ui/BackgroundPanel.h"
#include "ui/PanelHeader.h"
#include "ui/SectionFrame.h"
#include "ui/Theme.h"

#include <QColorDialog>
#include <QComboBox>
#include <QDoubleSpinBox>
#include <QFileDialog>
#include <QFormLayout>
#include <QHBoxLayout>
#include <QLabel>
#include <QLineEdit>
#include <QPushButton>
#include <QSignalBlocker>
#include <QVBoxLayout>

namespace {

QString swatchStyle(const QString &hex) {
  return QStringLiteral("background:%1; border:1px solid %2; min-height:22px;")
      .arg(hex, vs::theme::border().name());
}

} // namespace

BackgroundPanel::BackgroundPanel(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(8, 8, 8, 8);
  lay->setSpacing(8);

  m_header = new PanelHeader(QStringLiteral("Fondo"),
                             QStringLiteral("Rellena los huecos vacíos del timeline"), this);
  lay->addWidget(m_header);

  auto *sec = new SectionFrame(QStringLiteral("Composición"), this);
  auto *form = new QFormLayout();
  form->setContentsMargins(0, 0, 0, 0);
  form->setSpacing(8);

  m_type = new QComboBox(this);
  m_type->addItem(QStringLiteral("Color plano"), QStringLiteral("color"));
  m_type->addItem(QStringLiteral("Degradado"), QStringLiteral("gradient"));
  m_type->addItem(QStringLiteral("Imagen"), QStringLiteral("image"));
  m_type->addItem(QStringLiteral("Vídeo"), QStringLiteral("video"));
  form->addRow(QStringLiteral("Tipo"), m_type);

  m_colorBtn = new QPushButton(this);
  m_colorBtn->setToolTip(QStringLiteral("Color principal"));
  m_colorBtn->setStyleSheet(swatchStyle(m_color));
  form->addRow(QStringLiteral("Color"), m_colorBtn);

  m_color2Btn = new QPushButton(this);
  m_color2Btn->setToolTip(QStringLiteral("Color secundario"));
  m_color2Btn->setStyleSheet(swatchStyle(m_color2));
  form->addRow(QStringLiteral("Color 2"), m_color2Btn);

  m_angle = new QDoubleSpinBox(this);
  m_angle->setRange(0.0, 360.0);
  m_angle->setDecimals(0);
  m_angle->setSuffix(QStringLiteral("°"));
  m_angle->setValue(180.0);
  form->addRow(QStringLiteral("Ángulo"), m_angle);

  auto *pathRow = new QWidget(this);
  auto *pathLay = new QHBoxLayout(pathRow);
  pathLay->setContentsMargins(0, 0, 0, 0);
  pathLay->setSpacing(6);
  m_path = new QLineEdit(pathRow);
  m_path->setPlaceholderText(QStringLiteral("Ruta de imagen o vídeo"));
  m_browse = new QPushButton(QStringLiteral("…"), pathRow);
  m_browse->setFixedWidth(32);
  pathLay->addWidget(m_path, 1);
  pathLay->addWidget(m_browse);
  form->addRow(QStringLiteral("Archivo"), pathRow);

  m_fit = new QComboBox(this);
  m_fit->addItem(QStringLiteral("Cubrir"), QStringLiteral("cover"));
  m_fit->addItem(QStringLiteral("Contener"), QStringLiteral("contain"));
  form->addRow(QStringLiteral("Ajuste"), m_fit);

  sec->setContentLayout(form);
  lay->addWidget(sec);

  m_hint =
      new QLabel(QStringLiteral("En los huecos vacíos el preview y el export muestran este fondo "
                                "(no se saltan al siguiente clip)."),
                 this);
  m_hint->setObjectName(QStringLiteral("MutedLabel"));
  m_hint->setWordWrap(true);
  lay->addWidget(m_hint);
  lay->addStretch();

  connect(m_type, qOverload<int>(&QComboBox::currentIndexChanged), this, [this](int) {
    syncVisibility();
    emitChanged();
  });
  connect(m_colorBtn, &QPushButton::clicked, this, [this] { pickColor(false); });
  connect(m_color2Btn, &QPushButton::clicked, this, [this] { pickColor(true); });
  connect(m_angle, qOverload<double>(&QDoubleSpinBox::valueChanged), this,
          [this](double) { emitChanged(); });
  connect(m_path, &QLineEdit::editingFinished, this, [this] { emitChanged(); });
  connect(m_browse, &QPushButton::clicked, this, &BackgroundPanel::pickMedia);
  connect(m_fit, qOverload<int>(&QComboBox::currentIndexChanged), this,
          [this](int) { emitChanged(); });

  syncVisibility();
}

void BackgroundPanel::setBackground(const ProjectBackground &bg) {
  m_block = true;
  m_color = bg.color.isEmpty() ? vs::background::defaultColor() : bg.color;
  m_color2 = bg.color2.isEmpty() ? vs::background::defaultColor2() : bg.color2;
  const int typeIdx = m_type->findData(bg.type);
  m_type->setCurrentIndex(typeIdx >= 0 ? typeIdx : 0);
  m_colorBtn->setStyleSheet(swatchStyle(m_color));
  m_color2Btn->setStyleSheet(swatchStyle(m_color2));
  m_angle->setValue(bg.angle);
  m_path->setText(bg.path);
  const int fitIdx = m_fit->findData(bg.fit);
  m_fit->setCurrentIndex(fitIdx >= 0 ? fitIdx : 0);
  m_block = false;
  syncVisibility();
}

ProjectBackground BackgroundPanel::background() const {
  ProjectBackground bg;
  bg.type = m_type->currentData().toString();
  bg.color = m_color;
  bg.color2 = m_color2;
  bg.angle = m_angle->value();
  bg.path = m_path->text().trimmed();
  bg.fit = m_fit->currentData().toString();
  return bg;
}

void BackgroundPanel::emitChanged() {
  if (m_block)
    return;
  emit backgroundChanged(background());
}

void BackgroundPanel::syncVisibility() {
  const QString t = m_type->currentData().toString();
  const bool grad = t == QLatin1String("gradient");
  const bool media = t == QLatin1String("image") || t == QLatin1String("video");
  m_colorBtn->setVisible(t == QLatin1String("color") || grad);
  m_color2Btn->setVisible(grad);
  m_angle->setVisible(grad);
  m_path->setVisible(media);
  m_browse->setVisible(media);
  m_fit->setVisible(media);
}

void BackgroundPanel::pickColor(bool secondary) {
  QColor cur(secondary ? m_color2 : m_color);
  if (!cur.isValid())
    cur = QColor(secondary ? vs::background::defaultColor2() : vs::background::defaultColor());
  const QColor c = QColorDialog::getColor(cur, this, QStringLiteral("Color de fondo"));
  if (!c.isValid())
    return;
  const QString hex = c.name(QColor::HexRgb);
  if (secondary) {
    m_color2 = hex;
    m_color2Btn->setStyleSheet(swatchStyle(m_color2));
  } else {
    m_color = hex;
    m_colorBtn->setStyleSheet(swatchStyle(m_color));
  }
  emitChanged();
}

void BackgroundPanel::pickMedia() {
  const QString t = m_type->currentData().toString();
  const QString filter =
      t == QLatin1String("video")
          ? QStringLiteral("Vídeo (*.mp4 *.mov *.mkv *.webm);;Todos (*)")
          : QStringLiteral("Imagen (*.png *.jpg *.jpeg *.webp *.bmp);;Todos (*)");
  const QString path =
      QFileDialog::getOpenFileName(this, QStringLiteral("Elegir fondo"), QString(), filter);
  if (path.isEmpty())
    return;
  m_path->setText(path);
  emitChanged();
}
