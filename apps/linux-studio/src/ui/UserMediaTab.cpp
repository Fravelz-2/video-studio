#include "ui/UserMediaTab.h"
#include "ui/LibraryScanner.h"

#include <QCoreApplication>
#include <QFileDialog>
#include <QFrame>
#include <QHBoxLayout>
#include <QLabel>
#include <QPointer>
#include <QPushButton>
#include <QScrollArea>
#include <QSettings>
#include <QVBoxLayout>

#include <thread>

UserMediaTab::UserMediaTab(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(0, 0, 0, 0);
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
    const QString dir = QFileDialog::getExistingDirectory(
        this, QStringLiteral("Carpeta a escanear"), cur);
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

  while (QLayoutItem *item = m_bodyLay->takeAt(0)) {
    if (item->widget())
      item->widget()->deleteLater();
    delete item;
  }

  m_tip->setVisible(true);
  m_tip->setText(QStringLiteral("Escaneando…"));
  m_bodyLay->addStretch();

  const quint64 gen = ++m_scanGen;
  QPointer<UserMediaTab> self(this);
  std::thread([self, gen] {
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
  }).detach();
}

void UserMediaTab::applyScan(quint64 gen, const QVector<LibraryItem> &items, const QString &root) {
  if (gen != m_scanGen)
    return;

  while (QLayoutItem *item = m_bodyLay->takeAt(0)) {
    if (item->widget())
      item->widget()->deleteLater();
    delete item;
  }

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
    auto *row = new QFrame(m_body);
    row->setObjectName(QStringLiteral("MediaAssetRow"));
    auto *rowLay = new QHBoxLayout(row);
    rowLay->setContentsMargins(8, 6, 8, 6);

    auto *info = new QVBoxLayout;
    auto *name = new QLabel(item.name, row);
    name->setObjectName(QStringLiteral("EmptyTitle"));
    auto *meta = new QLabel(
        QStringLiteral("%1 · %2").arg(LibraryScanner::kindLabel(item.kind),
                                      LibraryScanner::formatBytes(item.bytes)),
        row);
    meta->setObjectName(QStringLiteral("MutedLabel"));
    info->addWidget(name);
    info->addWidget(meta);

    auto *btn = new QPushButton(QStringLiteral("Importar"), row);
    btn->setObjectName(QStringLiteral("AccentButton"));
    connect(btn, &QPushButton::clicked, this,
            [this, item] { emit importRequested(item.absolutePath); });

    rowLay->addLayout(info, 1);
    rowLay->addWidget(btn);
    m_bodyLay->addWidget(row);
  }
  m_bodyLay->addStretch();
}
