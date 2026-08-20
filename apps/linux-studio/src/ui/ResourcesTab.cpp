#include "ui/ResourcesTab.h"
#include "ui/LibraryScanner.h"

#include <QCoreApplication>
#include <QFrame>
#include <QHBoxLayout>
#include <QLabel>
#include <QMetaObject>
#include <QPointer>
#include <QPushButton>
#include <QScrollArea>
#include <QVBoxLayout>

#include <thread>

ResourcesTab::ResourcesTab(QWidget *parent) : QWidget(parent) {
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

void ResourcesTab::setSearchQuery(const QString &query) {
  if (m_query == query)
    return;
  m_query = query;
  rebuild();
}

void ResourcesTab::reload() { rebuild(); }

void ResourcesTab::rebuild() {
  m_source->setText(QStringLiteral("Fuente: disco local · escaneando…"));
  while (QLayoutItem *item = m_bodyLay->takeAt(0)) {
    if (item->widget())
      item->widget()->deleteLater();
    delete item;
  }
  m_tip->setVisible(true);
  m_tip->setText(QStringLiteral("Escaneando…"));
  m_bodyLay->addStretch();

  const quint64 gen = ++m_scanGen;
  QPointer<ResourcesTab> self(this);
  std::thread([self, gen] {
    const LibraryScanResult scan = LibraryScanner::scan();
    QMetaObject::invokeMethod(
        qApp,
        [self, gen, scan] {
          if (!self)
            return;
          self->applyScan(gen, scan);
        },
        Qt::QueuedConnection);
  }).detach();
}

void ResourcesTab::applyScan(quint64 gen, const LibraryScanResult &scan) {
  if (gen != m_scanGen)
    return;

  m_source->setText(QStringLiteral("Fuente: disco local · %1").arg(scan.root));

  while (QLayoutItem *item = m_bodyLay->takeAt(0)) {
    if (item->widget())
      item->widget()->deleteLater();
    delete item;
  }

  const QString q = m_query.trimmed().toLower();
  auto matches = [&](const LibraryItem &item) {
    if (q.isEmpty())
      return true;
    return item.name.toLower().contains(q) || item.category.toLower().contains(q) ||
           (item.subcategory.isEmpty() ? false : item.subcategory.toLower().contains(q));
  };

  bool anyVisible = false;
  for (const LibrarySection &section : scan.sections) {
    QVector<LibraryItem> sectionItems;
    for (const LibraryItem &item : scan.items) {
      if (item.category == section.category && matches(item))
        sectionItems.push_back(item);
    }
    if (sectionItems.isEmpty())
      continue;
    anyVisible = true;

    auto *title = new QLabel(section.label, m_body);
    title->setObjectName(QStringLiteral("SectionTitle"));
    m_bodyLay->addWidget(title);

    for (const LibraryItem &item : sectionItems) {
      auto *row = new QFrame(m_body);
      row->setObjectName(QStringLiteral("MediaAssetRow"));
      auto *rowLay = new QHBoxLayout(row);
      rowLay->setContentsMargins(8, 6, 8, 6);
      rowLay->setSpacing(8);

      auto *info = new QVBoxLayout;
      info->setSpacing(2);
      auto *name = new QLabel(item.name, row);
      name->setObjectName(QStringLiteral("EmptyTitle"));
      auto *meta = new QLabel(
          QStringLiteral("%1 · %2").arg(LibraryScanner::kindLabel(item.kind),
                                        LibraryScanner::formatBytes(item.bytes)), row);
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
  }

  m_tip->setVisible(!anyVisible);
  if (!anyVisible)
    m_tip->setText(scan.tip.isEmpty() ? QStringLiteral("Sin resultados.") : scan.tip);

  m_bodyLay->addStretch();
}
