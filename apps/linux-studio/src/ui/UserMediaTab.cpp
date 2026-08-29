#include "ui/UserMediaTab.h"
#include "ui/LibraryScanner.h"
#include "ui/StudioAsync.h"
#include "ui/Theme.h"

#include <QCoreApplication>
#include <QFileDialog>
#include <QHBoxLayout>
#include <QLabel>
#include <QMetaObject>
#include <QPointer>
#include <QPushButton>
#include <QScrollArea>
#include <QSettings>
#include <QVBoxLayout>

UserMediaTab::UserMediaTab(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(0, vs::theme::regionGap, 0, 0);
  lay->setSpacing(8);

  auto *srcRow = new QHBoxLayout;
  m_source = new QLabel(this);
  m_source->setObjectName(QStringLiteral("MutedLabel"));
  m_source->setWordWrap(true);
  auto *pickBtn = new QPushButton(QStringLiteral("Carpeta…"), this);
  srcRow->addWidget(m_source, 1);
  srcRow->addWidget(pickBtn);
  connect(pickBtn, &QPushButton::clicked, this, [this] {
    const QString cur = LibraryScanner::userMediaRoot();
    const QString dir =
        QFileDialog::getExistingDirectory(this, QStringLiteral("Carpeta a escanear"), cur);
    if (dir.isEmpty())
      return;
    QSettings().setValue(QStringLiteral("library/scanRoot"), dir);
    reload();
  });

  m_tip = new QLabel(this);
  m_tip->setObjectName(QStringLiteral("MutedLabel"));
  m_tip->setWordWrap(true);
  m_tip->hide();

  auto *scroll = new QScrollArea(this);
  scroll->setWidgetResizable(true);
  scroll->setFrameShape(QFrame::NoFrame);
  m_body = new QWidget(scroll);
  m_bodyLay = new QVBoxLayout(m_body);
  m_bodyLay->setContentsMargins(0, 0, 0, 0);
  m_bodyLay->setSpacing(8);
  scroll->setWidget(m_body);

  lay->addLayout(srcRow);
  lay->addWidget(m_tip);
  lay->addWidget(scroll, 1);

  reload();
}

void UserMediaTab::reload() { rebuild(); }

void UserMediaTab::rebuild() {
  const QString root = LibraryScanner::userMediaRoot();
  m_source->setText(QStringLiteral("Carpeta: %1").arg(root));

  LibraryScanner::clearLayout(m_bodyLay);
  m_tip->setVisible(true);
  m_tip->setText(QStringLiteral("Escaneando…"));
  m_bodyLay->addStretch();

  const quint64 gen = ++m_scanGen;
  QPointer<UserMediaTab> self(this);
  runIo([self, gen] {
    const QVector<LibraryItem> items = LibraryScanner::scanUserMedia();
    const QString scanRoot = LibraryScanner::userMediaRoot();
    QMetaObject::invokeMethod(
        qApp,
        [self, gen, items, scanRoot] {
          if (!self)
            return;
          self->applyScan(gen, items, scanRoot);
        },
        Qt::QueuedConnection);
  });
}

void UserMediaTab::applyScan(quint64 gen, const QVector<LibraryItem> &items, const QString &root) {
  if (gen != m_scanGen)
    return;

  LibraryScanner::clearLayout(m_bodyLay);

  if (items.isEmpty()) {
    m_tip->setVisible(true);
    m_tip->setText(QStringLiteral("No hay vídeos ni audio en %1.\n"
                                  "Usa «Carpeta…» para elegir otra ruta.")
                       .arg(root));
    m_bodyLay->addStretch();
    return;
  }

  m_tip->hide();
  if (items.size() >= 200) {
    m_tip->setVisible(true);
    m_tip->setText(QStringLiteral("Mostrando los primeros 200 archivos."));
  }
  for (const LibraryItem &item : items) {
    m_bodyLay->addWidget(LibraryScanner::makeImportRow(
        m_body, item, [this](const QString &path) { emit importRequested(path); }));
  }
  m_bodyLay->addStretch();
}
