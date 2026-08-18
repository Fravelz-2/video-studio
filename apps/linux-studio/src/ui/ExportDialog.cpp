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
  resize(420, 320);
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
  m_burn->setChecked(true);
  form->addRow(QStringLiteral("Subtítulos"), m_burn);

  form->addRow(QStringLiteral("Codificador"), new QLabel(encoder, this));
  auto *warn = new QLabel(
      QStringLiteral("Studio concatena clips de vídeo (pista 0) en orden de línea de tiempo, "
                     "aplica aspecto, look, texto del canvas (solo títulos) y subtítulos "
                     "opcionales. No compone varios clips en la vista previa."),
      this);
  warn->setObjectName(QStringLiteral("MutedLabel"));
  warn->setWordWrap(true);
  lay->addLayout(form);
  lay->addWidget(warn);
  m_progress = new QProgressBar(this);
  m_progress->setRange(0, 0);
  m_progress->setVisible(false);
  m_progress->setTextVisible(false);
  lay->addWidget(m_progress);
  auto *box =
      new QDialogButtonBox(QDialogButtonBox::Ok | QDialogButtonBox::Cancel, this);
  box->button(QDialogButtonBox::Ok)->setText(QStringLiteral("Exportar"));
  box->button(QDialogButtonBox::Ok)->setObjectName(QStringLiteral("AccentButton"));
  lay->addWidget(box);
  connect(box, &QDialogButtonBox::accepted, this, [this] {
    if (m_progress)
      m_progress->setVisible(true);
    emit exportRequested(heightPx(), aspect(), burnCaptions());
  });
  connect(box, &QDialogButtonBox::rejected, this, &QDialog::reject);
}

int ExportDialog::heightPx() const { return m_res->currentData().toInt(); }

QString ExportDialog::aspect() const { return m_aspect->currentData().toString(); }

bool ExportDialog::burnCaptions() const { return m_burn->isChecked(); }
