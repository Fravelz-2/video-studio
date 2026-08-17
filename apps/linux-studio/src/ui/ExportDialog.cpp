#include "ui/ExportDialog.h"

#include <QComboBox>
#include <QDialogButtonBox>
#include <QFormLayout>
#include <QLabel>
#include <QPushButton>
#include <QVBoxLayout>

ExportDialog::ExportDialog(const QString &encoder, QWidget *parent) : QDialog(parent) {
  setWindowTitle(QStringLiteral("Exportar"));
  resize(420, 280);
  auto *lay = new QVBoxLayout(this);
  auto *form = new QFormLayout();
  m_res = new QComboBox(this);
  m_res->addItem(QStringLiteral("1080p"), 1080);
  m_res->addItem(QStringLiteral("720p"), 720);
  m_res->addItem(QStringLiteral("480p"), 480);
  form->addRow(QStringLiteral("Resolución"), m_res);
  form->addRow(QStringLiteral("Encoder"), new QLabel(encoder, this));
  auto *warn = new QLabel(
      QStringLiteral("Export Studio concatena los clips de la timeline. "
                     "Efectos, máscaras y overlay del canvas no se queman en este ciclo "
                     "(tampoco en el pack del worker)."),
      this);
  warn->setObjectName(QStringLiteral("MutedLabel"));
  warn->setWordWrap(true);
  lay->addLayout(form);
  lay->addWidget(warn);
  auto *box =
      new QDialogButtonBox(QDialogButtonBox::Ok | QDialogButtonBox::Cancel, this);
  box->button(QDialogButtonBox::Ok)->setText(QStringLiteral("Exportar"));
  box->button(QDialogButtonBox::Ok)->setObjectName(QStringLiteral("AccentButton"));
  lay->addWidget(box);
  connect(box, &QDialogButtonBox::accepted, this, [this] {
    emit exportRequested(heightPx());
    accept();
  });
  connect(box, &QDialogButtonBox::rejected, this, &QDialog::reject);
}

int ExportDialog::heightPx() const { return m_res->currentData().toInt(); }
