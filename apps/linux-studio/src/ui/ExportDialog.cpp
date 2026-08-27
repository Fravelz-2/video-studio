#include "ui/ExportDialog.h"

#include <QCheckBox>
#include <QComboBox>
#include <QDialogButtonBox>
#include <QFormLayout>
#include <QLabel>
#include <QProgressBar>
#include <QPushButton>
#include <QVBoxLayout>

ExportDialog::ExportDialog(const QString &encoder, QWidget *parent) : QDialog(parent) {
  setWindowTitle(QStringLiteral("Exportar"));
  resize(440, 340);
  auto *lay = new QVBoxLayout(this);
  auto *form = new QFormLayout();
  m_res = new QComboBox(this);
  m_res->addItem(QStringLiteral("1080p"), 1080);
  m_res->addItem(QStringLiteral("720p"), 720);
  m_res->addItem(QStringLiteral("480p"), 480);
  form->addRow(QStringLiteral("Resolución"), m_res);

  m_aspect = new QComboBox(this);
  m_aspect->addItem(QStringLiteral("16:9 horizontal"), QStringLiteral("16:9"));
  m_aspect->addItem(QStringLiteral("9:16 vertical"), QStringLiteral("9:16"));
  m_aspect->addItem(QStringLiteral("1:1 cuadrado"), QStringLiteral("1:1"));
  form->addRow(QStringLiteral("Aspecto"), m_aspect);

  m_burn = new QCheckBox(QStringLiteral("Quemar subtítulos del panel"), this);
  m_burn->setChecked(false);
  form->addRow(QStringLiteral("Subtítulos"), m_burn);

  form->addRow(QStringLiteral("Codificador"), new QLabel(encoder, this));
  auto *warn = new QLabel(
      QStringLiteral("Concatena la pista de vídeo 0 en un solo MP4. Los espacios vacíos se "
                     "rellenan con el fondo de composición. Look, títulos de "
                     "texto y SRT opcional (tiempos remapeados al corte). Pistas +V se "
                     "superponen en el archivo final (también en la vista previa en modo "
                     "Secuencia); +A se mezclan. "
                     "Las pegatinas del lienzo cubren todo el corte (no tienen ventana "
                     "temporal). Si la superposición o el mix fallan, el export aborta."),
      this);
  warn->setObjectName(QStringLiteral("MutedLabel"));
  warn->setWordWrap(true);
  m_outHint = new QLabel(this);
  m_outHint->setObjectName(QStringLiteral("MutedLabel"));
  m_outHint->setWordWrap(true);
  lay->addLayout(form);
  lay->addWidget(warn);
  lay->addWidget(m_outHint);
  m_progress = new QProgressBar(this);
  m_progress->setRange(0, 0);
  m_progress->setVisible(false);
  m_progress->setTextVisible(false);
  lay->addWidget(m_progress);
  m_box = new QDialogButtonBox(QDialogButtonBox::Ok | QDialogButtonBox::Cancel, this);
  m_box->button(QDialogButtonBox::Ok)->setText(QStringLiteral("Exportar"));
  m_box->button(QDialogButtonBox::Ok)->setObjectName(QStringLiteral("AccentButton"));
  m_box->button(QDialogButtonBox::Cancel)->setText(QStringLiteral("Cancelar"));
  lay->addWidget(m_box);
  connect(m_box, &QDialogButtonBox::accepted, this, [this] {
    if (m_busy)
      return;
    setBusy(true);
    emit exportRequested(heightPx(), aspect(), burnCaptions());
  });
  connect(m_box, &QDialogButtonBox::rejected, this, [this] {
    if (m_busy) {
      emit cancelExportRequested();
      return;
    }
    reject();
  });
}

void ExportDialog::setCaptionsAvailable(bool on) {
  if (!m_burn)
    return;
  m_burn->setEnabled(on);
  if (!on)
    m_burn->setChecked(false);
}

void ExportDialog::setBusy(bool on) {
  m_busy = on;
  if (m_progress)
    m_progress->setVisible(on);
  if (m_res)
    m_res->setEnabled(!on);
  if (m_aspect)
    m_aspect->setEnabled(!on);
  if (m_burn)
    m_burn->setEnabled(!on);
  if (m_box) {
    if (auto *ok = m_box->button(QDialogButtonBox::Ok))
      ok->setEnabled(!on);
    if (auto *cancel = m_box->button(QDialogButtonBox::Cancel))
      cancel->setText(on ? QStringLiteral("Cancelar export") : QStringLiteral("Cancelar"));
  }
}

void ExportDialog::setOutputHint(const QString &path) {
  if (m_outHint)
    m_outHint->setText(path.isEmpty() ? QString() : QStringLiteral("Salida: %1").arg(path));
}

void ExportDialog::setDefaultAspect(const QString &aspect) {
  if (!m_aspect)
    return;
  const int idx = m_aspect->findData(aspect);
  if (idx >= 0)
    m_aspect->setCurrentIndex(idx);
}

int ExportDialog::heightPx() const { return m_res->currentData().toInt(); }

QString ExportDialog::aspect() const { return m_aspect->currentData().toString(); }

bool ExportDialog::burnCaptions() const { return m_burn && m_burn->isChecked(); }
