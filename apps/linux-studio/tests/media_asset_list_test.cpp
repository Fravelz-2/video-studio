#include "ui/AssetListWidget.h"

#include <QAbstractItemView>
#include <QApplication>
#include <QListView>
#include <QListWidgetItem>
#include <QTest>

#include <cstdio>

static int g_fails = 0;

static void expect(bool ok, const char *msg) {
  if (ok)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static QPoint itemCenter(QListWidget *list, int row) {
  return list->visualItemRect(list->item(row)).center();
}

static void populate(AssetListWidget *list, int n) {
  list->setViewMode(QListView::IconMode);
  list->setResizeMode(QListView::Adjust);
  list->setMovement(QListView::Static);
  list->setFlow(QListView::LeftToRight);
  list->setWrapping(true);
  list->setUniformItemSizes(true);
  list->setGridSize(QSize(80, 80));
  list->setSpacing(4);
  for (int i = 0; i < n; ++i) {
    auto *item = new QListWidgetItem(QString::number(i), list);
    item->setData(Qt::UserRole, QString::number(i));
    item->setFlags(Qt::ItemIsEnabled | Qt::ItemIsSelectable);
    item->setSizeHint(QSize(72, 72));
  }
  list->resize(480, 200);
  list->show();
}

int main(int argc, char **argv) {
  qputenv("QT_QPA_PLATFORM", "offscreen");
  QApplication app(argc, argv);

  AssetListWidget list;
  populate(&list, 4);
  app.processEvents();

  expect(list.selectionMode() == QAbstractItemView::ExtendedSelection, "ExtendedSelection");
  expect(!itemCenter(&list, 0).isNull(), "item 0 has visual rect");

  QTest::mouseClick(list.viewport(), Qt::LeftButton, Qt::NoModifier, itemCenter(&list, 0));
  app.processEvents();
  expect(list.item(0)->isSelected(), "click selects item 0");
  expect(list.selectedItems().size() == 1, "click is single select");

  list.setFocus(Qt::OtherFocusReason);
  QTest::keyClick(&list, Qt::Key_Right, Qt::ShiftModifier);
  app.processEvents();
  expect(list.item(0)->isSelected() && list.item(1)->isSelected(), "Shift+Right selects a range");
  expect(list.selectedItems().size() >= 2, "Shift+Right selects at least two");

  list.clearSelection();
  QTest::mouseClick(list.viewport(), Qt::LeftButton, Qt::NoModifier, itemCenter(&list, 0));
  QTest::mouseClick(list.viewport(), Qt::LeftButton, Qt::ShiftModifier, itemCenter(&list, 2));
  app.processEvents();
  expect(list.item(0)->isSelected() && list.item(1)->isSelected() && list.item(2)->isSelected(),
         "Shift+click selects range 0..2");
  expect(!list.item(3)->isSelected(), "Shift+click does not select item 3");

  QTest::mouseClick(list.viewport(), Qt::LeftButton, Qt::ControlModifier, itemCenter(&list, 1));
  app.processEvents();
  expect(list.item(0)->isSelected() && !list.item(1)->isSelected() && list.item(2)->isSelected(),
         "Ctrl+click toggles item 1 off");
  expect(list.selectedItems().size() == 2, "Ctrl+click keeps the rest");

  QTest::mouseClick(list.viewport(), Qt::LeftButton, Qt::ControlModifier, itemCenter(&list, 3));
  app.processEvents();
  expect(list.item(3)->isSelected(), "Ctrl+click adds item 3");
  expect(list.selectedItems().size() == 3, "Ctrl+click additive");

  if (g_fails) {
    std::fprintf(stderr, "%d FAIL\n", g_fails);
    return 1;
  }
  std::fprintf(stderr, "ok\n");
  return 0;
}
