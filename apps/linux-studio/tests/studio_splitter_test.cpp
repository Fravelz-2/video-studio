#include "ui/StudioSplitter.h"
#include "ui/Theme.h"

#include <QApplication>
#include <QMouseEvent>
#include <QPalette>
#include <QSplitterHandle>
#include <QTest>
#include <QWidget>
#include <cstdio>

static int g_fails = 0;

static void expect(bool ok, const char *msg) {
  if (ok)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

int main(int argc, char **argv) {
  qputenv("QT_QPA_PLATFORM", "offscreen");
  QApplication app(argc, argv);

  StudioSplitter split(Qt::Vertical);
  auto *top = new QWidget;
  auto *bottom = new QWidget;
  top->setMinimumHeight(40);
  bottom->setMinimumHeight(40);
  split.addWidget(top);
  split.addWidget(bottom);
  split.resize(400, 400);
  split.setSizes({200, 200});
  split.show();
  app.processEvents();

  expect(split.handleWidth() == vs::theme::regionGap, "handleWidth == regionGap");

  QSplitterHandle *h = split.handle(1);
  expect(h != nullptr, "vertical handle exists");
  if (h) {
    expect(h->testAttribute(Qt::WA_OpaquePaintEvent), "WA_OpaquePaintEvent");
    expect(h->autoFillBackground(), "autoFillBackground");
    expect(!h->testAttribute(Qt::WA_TranslucentBackground), "not translucent");
    expect(h->palette().color(QPalette::Window).alpha() == 255, "Window palette opaque");
    expect(h->cursor().shape() == Qt::SplitVCursor, "SplitVCursor on vertical sash");

    app.setStyleSheet(QStringLiteral("QWidget { background-color: transparent; }"));
    app.processEvents();
    expect(h->testAttribute(Qt::WA_OpaquePaintEvent), "opaque after QWidget transparent QSS");
    expect(h->autoFillBackground(), "autoFill after QSS");
  }

  const QList<int> before = split.sizes();
  expect(before.size() >= 2, "two panes");
  if (h && before.size() >= 2) {
    const QPoint start = h->rect().center();
    QTest::mousePress(h, Qt::LeftButton, Qt::NoModifier, start);
    QTest::mouseMove(h, start + QPoint(0, 50));
    QTest::mouseRelease(h, Qt::LeftButton, Qt::NoModifier, start + QPoint(0, 50));
    app.processEvents();
    const QList<int> after = split.sizes();
    expect(after.size() >= 2 && (after[0] != before[0] || after[1] != before[1]),
           "drag changes sizes");

    // Wayland: globalPosition often stays put while local pos moves. The sash
    // must follow event->position() mapped into the splitter, not mapFromGlobal.
    split.setSizes({200, 200});
    app.processEvents();
    const QList<int> beforeLocal = split.sizes();
    const QPoint local = h->rect().center();
    const QPointF globalStuck = h->mapToGlobal(local);
    {
      QMouseEvent press(QEvent::MouseButtonPress, QPointF(local), QPointF(local), globalStuck,
                        Qt::LeftButton, Qt::LeftButton, Qt::NoModifier);
      QApplication::sendEvent(h, &press);
    }
    {
      const QPointF localMoved = QPointF(local) + QPointF(0, 40);
      QMouseEvent move(QEvent::MouseMove, localMoved, localMoved, globalStuck, Qt::NoButton,
                       Qt::LeftButton, Qt::NoModifier);
      QApplication::sendEvent(h, &move);
    }
    {
      QMouseEvent release(QEvent::MouseButtonRelease, QPointF(local), QPointF(local), globalStuck,
                          Qt::LeftButton, Qt::NoButton, Qt::NoModifier);
      QApplication::sendEvent(h, &release);
    }
    app.processEvents();
    const QList<int> afterLocal = split.sizes();
    expect(afterLocal.size() >= 2 &&
               (afterLocal[0] != beforeLocal[0] || afterLocal[1] != beforeLocal[1]),
           "drag with stuck globalPosition changes sizes");

    // Regression: mid-split drag must move from ~200, not snap from 0.
    // A wrong handleSplitPos (off-by-one → always 0) collapses the top pane.
    split.setSizes({200, 200});
    app.processEvents();
    {
      const QPoint local = h->rect().center();
      QTest::mousePress(h, Qt::LeftButton, Qt::NoModifier, local);
      QTest::mouseMove(h, local + QPoint(0, 30));
      QTest::mouseRelease(h, Qt::LeftButton, Qt::NoModifier, local + QPoint(0, 30));
      app.processEvents();
    }
    const QList<int> mid = split.sizes();
    expect(mid.size() >= 2 && mid[0] >= 150 && mid[0] <= 280,
           "mid drag keeps top pane near start (not snapped to ~0)");
  }

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok studio_splitter_test\n");
  return 0;
}
