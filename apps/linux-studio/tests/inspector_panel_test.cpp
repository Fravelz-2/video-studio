#include "ui/InspectorPanel.h"

#include <QApplication>
#include <QLayout>
#include <QScrollArea>
#include <QScrollBar>
#include <QTabWidget>
#include <QVBoxLayout>
#include <cstdio>

static int g_fails = 0;

static void expect(bool ok, const char *msg) {
  if (ok)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static QScrollArea *pageScroll(QWidget *page) {
  if (auto *s = qobject_cast<QScrollArea *>(page))
    return s;
  return page ? page->findChild<QScrollArea *>() : nullptr;
}

int main(int argc, char **argv) {
  qputenv("QT_QPA_PLATFORM", "offscreen");
  QApplication app(argc, argv);

  InspectorPanel panel;
  panel.resize(280, 320);
  panel.show();
  app.processEvents();

  auto *tabs = panel.findChild<QTabWidget *>();
  expect(tabs != nullptr, "tab widget exists");
  int clip = -1;
  if (tabs) {
    for (int i = 0; i < tabs->count(); ++i) {
      if (tabs->tabText(i) == QLatin1String("Clip")) {
        clip = i;
        break;
      }
    }
  }
  expect(clip >= 0, "Clip tab exists");
  if (tabs && clip >= 0) {
    tabs->setCurrentIndex(clip);
    app.processEvents();
    QScrollArea *scroll = pageScroll(tabs->currentWidget());
    expect(scroll != nullptr, "Clip tab scrolls");
    if (scroll) {
      expect(scroll->widgetResizable(), "clip scroll resizes inner widget");
      expect(scroll->horizontalScrollBarPolicy() == Qt::ScrollBarAlwaysOff,
             "clip scroll is vertical only");
      QWidget *inner = scroll->widget();
      expect(inner != nullptr, "clip scroll has content");
      if (inner) {
        auto *vl = qobject_cast<QVBoxLayout *>(inner->layout());
        expect(vl != nullptr, "clip inner uses a vertical layout");
        if (vl) {
          expect(vl->spacing() >= 8, "clip layout has breathing room");
          expect(vl->sizeConstraint() == QLayout::SetMinimumSize,
                 "clip layout cannot shrink below size hint");
        }
        inner->adjustSize();
      }
      app.processEvents();
      expect(inner && inner->sizeHint().height() > scroll->viewport()->height(),
             "clip content taller than a short inspector");
      expect(inner && inner->height() >= inner->minimumSizeHint().height(),
             "clip inner is not compressed into the viewport");
      expect(scroll->verticalScrollBar() && scroll->verticalScrollBar()->maximum() > 0,
             "clip vertical scrollbar can move");
    }
  }

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok inspector_panel_test\n");
  return 0;
}
