#include "ui/UserMediaTab.h"
#include "ui/LibraryScanner.h"

#include <QFrame>
#include <QHBoxLayout>
#include <QLabel>
#include <QPushButton>
#include <QScrollArea>
#include <QVBoxLayout>

UserMediaTab::UserMediaTab(QWidget *parent) : QWidget(parent) {
  auto *lay = new QVBoxLayout(this);
  lay->setContentsMargins(0, 0, 0, 0);
  lay->setSpacing(8);

  m_source = new QLabel(this);
  m_source->setObjectName(QStringLiteral("MutedLabel"));
  m_source->setWordWrap(true);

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

  lay->addWidget(m_source);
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

  const QVector<LibraryItem> items = LibraryScanner::scanUserMedia();
  if (items.isEmpty()) {
    m_tip->setVisible(true);
    m_tip->setText(QStringLiteral("No hay vídeos ni audio en %1.\n"
                                  "Configura library/scanRoot en QSettings para otra carpeta.")
                       .arg(root));
    m_bodyLay->addStretch();
    return;
  }

  m_tip->hide();
  for (const LibraryItem &item : items) {
    auto *row = new QFrame(m_body);
    row->setObjectName(QStringLiteral("MediaAssetRow"));
    auto *rowLay = new QHBoxLayout(row);
    rowLay->setContentsMargins(8, 6, 8, 6);

    auto *info = new QVBoxLayout;
    auto *name = new QLabel(item.name, row);
    name->setObjectName(QStringLiteral("EmptyTitle"));
    auto *meta = new QLabel(
        QStringLiteral("%1 · %2").arg(item.kind, LibraryScanner::formatBytes(item.bytes)), row);
    meta->setObjectName(QStringLiteral("MutedLabel"));
    info->addWidget(name);
    info->addWidget(meta);

    auto *btn = new QPushButton(QStringLiteral("Importar"), row);
    btn->setObjectName(QStringLiteral("AccentButton"));
    connect(btn, &QPushButton::clicked, this, [this, item] {
      emit importRequested(item.absolutePath);
    });

    rowLay->addLayout(info, 1);
    rowLay->addWidget(btn);
    m_bodyLay->addWidget(row);
  }
  m_bodyLay->addStretch();
}
