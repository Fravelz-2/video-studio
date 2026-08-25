#include "ui/StudioSplitter.h"
#include "ui/MainWindowHelpers.h"
#include "ui/Theme.h"

#include <QApplication>
#include <QCursor>
#include <QFile>
#include <QImage>
#include <QLabel>
#include <QMouseEvent>
#include <QPalette>
#include <QSplitterHandle>
#include <QStackedWidget>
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
  expect(!split.opaqueResize(), "sash is non-opaque: panes resize on release");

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
    expect(!split.dragGhostVisible(), "ghost hidden after release");

    auto sendMouse = [h](QEvent::Type type, const QPointF &local, Qt::MouseButton button,
                         Qt::MouseButtons buttons) {
      const QPointF scene = h->mapTo(h->window(), local.toPoint());
      const QPointF global = h->mapToGlobal(local.toPoint());
      QMouseEvent ev(type, local, scene, global, button, buttons, Qt::NoModifier);
      QApplication::sendEvent(h, &ev);
    };

    // A sash that moves under the pointer is what fed Wayland corrupt local
    // coordinates. While dragging, only the ghost may move.
    split.setSizes({200, 200});
    app.processEvents();
    const QPointF grab = h->rect().center();
    const int sashAtPress = h->pos().y();
    const int topAtPress = split.sizes().value(0);
    sendMouse(QEvent::MouseButtonPress, grab, Qt::LeftButton, Qt::LeftButton);
    expect(split.dragGhostVisible(), "ghost appears on press");
    sendMouse(QEvent::MouseMove, grab + QPointF(0, 24), Qt::NoButton, Qt::LeftButton);
    app.processEvents();
    expect(split.sizes().value(0) == topAtPress, "panes stay put while dragging");
    expect(h->pos().y() == sashAtPress, "handle stays put while dragging");
    expect(qAbs(split.dragGhostPos() - (sashAtPress + 24)) <= 2, "ghost follows the pointer");

    // Wayland reports empty buttons() and implausible jumps mid-gesture. The
    // gesture is absolute, so only the last position before release counts.
    sendMouse(QEvent::MouseMove, grab + QPointF(0, 800), Qt::NoButton, Qt::NoButton);
    app.processEvents();
    expect(split.sizes().value(0) == topAtPress, "a pointer jump does not resize either");
    sendMouse(QEvent::MouseMove, grab + QPointF(0, 40), Qt::NoButton, Qt::NoButton);
    sendMouse(QEvent::MouseButtonRelease, grab + QPointF(0, 40), Qt::LeftButton, Qt::NoButton);
    app.processEvents();
    expect(qAbs(split.sizes().value(0) - (topAtPress + 40)) <= 4,
           "release commits the final pointer position");
    expect(!split.dragGhostVisible(), "ghost hidden after committing");

    // Absolute tracking: repeated moves must not accumulate drift.
    split.setSizes({200, 200});
    app.processEvents();
    const int topBeforeChain = split.sizes().value(0);
    const QPointF chain = h->rect().center();
    sendMouse(QEvent::MouseButtonPress, chain, Qt::LeftButton, Qt::LeftButton);
    for (int i = 1; i <= 5; ++i)
      sendMouse(QEvent::MouseMove, chain + QPointF(0, 10 * i), Qt::NoButton, Qt::LeftButton);
    sendMouse(QEvent::MouseButtonRelease, chain + QPointF(0, 50), Qt::LeftButton, Qt::NoButton);
    app.processEvents();
    expect(qAbs(split.sizes().value(0) - (topBeforeChain + 50)) <= 4,
           "five +10px moves land at +50px");

    // Mid-split drag must not collapse the top pane.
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

    // Wayland: QCursor::pos() can jump independently of the mouse event.
    split.setSizes({200, 200});
    app.processEvents();
    {
      const QPoint local = h->rect().center();
      QTest::mousePress(h, Qt::LeftButton, Qt::NoModifier, local);
      const QPoint savedCursor = QCursor::pos();
      QCursor::setPos(savedCursor + QPoint(0, 800));
      QTest::mouseMove(h, local + QPoint(0, 24));
      QCursor::setPos(savedCursor);
      QTest::mouseRelease(h, Qt::LeftButton, Qt::NoModifier, local + QPoint(0, 24));
      app.processEvents();
    }
    const QList<int> afterCursorJump = split.sizes();
    expect(afterCursorJump.size() >= 2 && afterCursorJump[0] >= 150 && afterCursorJump[0] <= 280,
           "QCursor::pos jump must not snap vertical sash to ~0/100%");

  }

  // Horizontal 3-pane sash (catalog | preview | inspector) still drags.
  {
    StudioSplitter hs(Qt::Horizontal);
    auto *a = new QWidget;
    auto *b = new QWidget;
    auto *c = new QWidget;
    a->setMinimumWidth(40);
    b->setMinimumWidth(40);
    c->setMinimumWidth(40);
    hs.addWidget(a);
    hs.addWidget(b);
    hs.addWidget(c);
    hs.resize(900, 400);
    hs.setSizes({280, 320, 300});
    hs.show();
    app.processEvents();
    QSplitterHandle *hh = hs.handle(1);
    expect(hh != nullptr, "horizontal handle exists");
    expect(hh && hh->cursor().shape() == Qt::SplitHCursor, "SplitHCursor on horizontal sash");
    if (hh) {
      const QList<int> bsz = hs.sizes();
      const QPoint p = hh->rect().center();
      QTest::mousePress(hh, Qt::LeftButton, Qt::NoModifier, p);
      QTest::mouseMove(hh, p + QPoint(40, 0));
      QTest::mouseRelease(hh, Qt::LeftButton, Qt::NoModifier, p + QPoint(40, 0));
      app.processEvents();
      const QList<int> asz = hs.sizes();
      expect(asz.size() >= 3 && (asz[0] != bsz[0] || asz[1] != bsz[1]),
             "horizontal drag changes sizes");
    }
  }

  // QStackedLayout min size is max of ALL pages — Foto must not pin the catalog.
  {
    QStackedWidget stack;
    auto *thin = new QWidget;
    auto *fat = new QLabel(QString(80, QLatin1Char('M')));
    stack.addWidget(thin);
    stack.addWidget(fat);
    expect(stack.minimumSizeHint().width() > vs::theme::catalogMin,
           "control: stacked min includes fat page sizeHint");
    mainwindow_detail::ignoreStackedSizeHints(&stack);
    expect(stack.minimumSizeHint().width() < vs::theme::catalogMin,
           "ignored pages do not pin stack min width");
  }

  // Foto hide/show: sizes go to 0; setSizes after show restores NLE layout.
  {
    StudioSplitter v(Qt::Vertical);
    StudioSplitter hs(Qt::Horizontal);
    auto *left = new QWidget;
    auto *mid = new QWidget;
    auto *right = new QWidget;
    auto *bottom = new QWidget;
    left->setMinimumWidth(vs::theme::catalogMin);
    right->setMinimumWidth(vs::theme::inspectorMin);
    bottom->setMinimumHeight(vs::theme::timelineMin);
    hs.addWidget(left);
    hs.addWidget(mid);
    hs.addWidget(right);
    hs.setStretchFactor(1, 1);
    v.addWidget(&hs);
    v.addWidget(bottom);
    v.setStretchFactor(0, 1);
    v.setStretchFactor(1, 0);
    v.resize(1200, 800);
    v.show();
    app.processEvents();
    hs.setSizes({280, 600, 320});
    v.setSizes({500, 300});
    app.processEvents();
    const QList<int> c0 = hs.sizes();
    const QList<int> v0 = v.sizes();
    expect(mainwindow_detail::nleCenterLayoutSane(&hs), "center sane before hide");
    expect(mainwindow_detail::nleVerticalLayoutSane(&v), "vertical sane before hide");

    bottom->hide();
    right->hide();
    app.processEvents();
    expect(v.sizes().value(1) == 0, "hidden timeline size is 0");
    expect(hs.sizes().value(2) == 0, "hidden inspector size is 0");

    bottom->show();
    right->show();
    expect(v.sizes().value(1) == 0, "show leaves timeline size 0 until setSizes");
    hs.setSizes(c0);
    v.setSizes(v0);
    app.processEvents();
    expect(qAbs(hs.sizes().value(0) - c0.value(0)) <= 8, "center catalog restored");
    expect(qAbs(hs.sizes().value(2) - c0.value(2)) <= 8, "center inspector restored");
    expect(qAbs(v.sizes().value(1) - v0.value(1)) <= 8, "timeline height restored");
    expect(mainwindow_detail::nleCenterLayoutSane(&hs), "center sane after restore");
    expect(mainwindow_detail::nleVerticalLayoutSane(&v), "vertical sane after restore");
  }

  // The app stylesheet paints every QWidget transparent — the same trap that
  // once made the sash unhittable. The ghost must survive it.
  {
    QFile qss(QStringLiteral(QT_TESTCASE_SOURCEDIR "/resources/theme.qss"));
    expect(qss.open(QIODevice::ReadOnly | QIODevice::Text), "theme.qss readable");
    if (qss.isOpen()) {
      app.setStyleSheet(vs::theme::applyTokens(QString::fromUtf8(qss.readAll())));
      StudioSplitter v(Qt::Vertical);
      auto *a = new QWidget;
      auto *b = new QWidget;
      a->setMinimumHeight(40);
      b->setMinimumHeight(40);
      v.addWidget(a);
      v.addWidget(b);
      v.resize(300, 400);
      v.setSizes({200, 200});
      v.show();
      app.processEvents();
      if (QSplitterHandle *vh = v.handle(1)) {
        const QPoint c = vh->rect().center();
        QTest::mousePress(vh, Qt::LeftButton, Qt::NoModifier, c);
        QTest::mouseMove(vh, c + QPoint(0, 60));
        app.processEvents();
        const QImage shot = v.grab().toImage();
        const int ghostY = v.dragGhostPos() + v.handleWidth() / 2;
        bool painted = false;
        // Qt blends the rubber band, so match the accent hue, not the exact rgb.
        for (int x = 0; x < shot.width() && !painted; ++x) {
          const QColor px = shot.pixelColor(x, ghostY);
          painted = px.saturation() > 40 && qAbs(px.hue() - vs::theme::accent().hue()) <= 10;
        }
        expect(painted, "drag ghost is painted under the app stylesheet");
        QTest::mouseRelease(vh, Qt::LeftButton, Qt::NoModifier, c + QPoint(0, 60));
      }
      app.setStyleSheet(QString());
    }
  }

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok studio_splitter_test\n");
  return 0;
}
