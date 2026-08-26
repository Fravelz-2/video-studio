#include "ui/StudioSplitter.h"
#include "ui/MainWindowHelpers.h"
#include "ui/Theme.h"

#include <QApplication>
#include <QCursor>
#include <QFile>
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

static void sendMouse(QWidget *w, QEvent::Type type, const QPointF &local, Qt::MouseButton button,
                      Qt::MouseButtons buttons) {
  const QPointF scene = w->mapTo(w->window(), local.toPoint());
  const QPointF global = w->mapToGlobal(local.toPoint());
  QMouseEvent ev(type, local, scene, global, button, buttons, Qt::NoModifier);
  QApplication::sendEvent(w, &ev);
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
  expect(split.opaqueResize(), "sash is opaque: panes resize live");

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
    const QPoint origin = h->mapToParent(start);
    QTest::mousePress(h, Qt::LeftButton, Qt::NoModifier, start);
    sendMouse(&split, QEvent::MouseMove, origin + QPoint(0, 50), Qt::NoButton, Qt::LeftButton);
    app.processEvents();
    expect(qAbs(split.sizes().value(0) - (before.value(0) + 50)) <= 4,
           "live drag +50px already changed sizes");
    expect(h->pos().y() != origin.y() - start.y() || split.sizes().value(0) != before.value(0),
           "handle or pane moved during live drag");
    sendMouse(&split, QEvent::MouseButtonRelease, origin + QPoint(0, 50), Qt::LeftButton,
              Qt::NoButton);
    app.processEvents();
    const QList<int> after = split.sizes();
    expect(after.size() >= 2 && (after[0] != before[0] || after[1] != before[1]),
           "drag changes sizes");

    // Live follow in splitter coordinates: the handle may move, the splitter does not.
    split.setSizes({200, 200});
    app.processEvents();
    const QPointF grab = h->rect().center();
    const QPointF originF = h->mapToParent(grab.toPoint());
    const int sashAtPress = h->pos().y();
    const int topAtPress = split.sizes().value(0);
    sendMouse(h, QEvent::MouseButtonPress, grab, Qt::LeftButton, Qt::LeftButton);
    sendMouse(&split, QEvent::MouseMove, originF + QPointF(0, 24), Qt::NoButton, Qt::LeftButton);
    app.processEvents();
    expect(qAbs(split.sizes().value(0) - (topAtPress + 24)) <= 4, "panes follow the pointer live");
    expect(qAbs(h->pos().y() - (sashAtPress + 24)) <= 4, "handle follows the pointer live");

    // Wayland may inject an implausible jump; closestLegalPosition clamps, then
    // the next absolute move in splitter coords lands at +40.
    sendMouse(&split, QEvent::MouseMove, originF + QPointF(0, 800), Qt::NoButton, Qt::NoButton);
    app.processEvents();
    expect(split.sizes().value(0) >= 150, "a pointer jump does not collapse the top pane");
    sendMouse(&split, QEvent::MouseMove, originF + QPointF(0, 40), Qt::NoButton, Qt::NoButton);
    sendMouse(&split, QEvent::MouseButtonRelease, originF + QPointF(0, 40), Qt::LeftButton,
              Qt::NoButton);
    app.processEvents();
    expect(qAbs(split.sizes().value(0) - (topAtPress + 40)) <= 4,
           "release commits the final pointer position");

    // Absolute tracking in splitter coords: repeated moves must not accumulate drift.
    split.setSizes({200, 200});
    app.processEvents();
    const int topBeforeChain = split.sizes().value(0);
    const QPointF chain = h->rect().center();
    const QPointF chainOrigin = h->mapToParent(chain.toPoint());
    sendMouse(h, QEvent::MouseButtonPress, chain, Qt::LeftButton, Qt::LeftButton);
    for (int i = 1; i <= 5; ++i)
      sendMouse(&split, QEvent::MouseMove, chainOrigin + QPointF(0, 10 * i), Qt::NoButton,
                Qt::LeftButton);
    sendMouse(&split, QEvent::MouseButtonRelease, chainOrigin + QPointF(0, 50), Qt::LeftButton,
              Qt::NoButton);
    app.processEvents();
    expect(qAbs(split.sizes().value(0) - (topBeforeChain + 50)) <= 4,
           "five +10px moves land at +50px");

    // Mid-split drag must not collapse the top pane.
    split.setSizes({200, 200});
    app.processEvents();
    {
      const QPoint local = h->rect().center();
      const QPoint midOrigin = h->mapToParent(local);
      QTest::mousePress(h, Qt::LeftButton, Qt::NoModifier, local);
      sendMouse(&split, QEvent::MouseMove, midOrigin + QPoint(0, 30), Qt::NoButton, Qt::LeftButton);
      sendMouse(&split, QEvent::MouseButtonRelease, midOrigin + QPoint(0, 30), Qt::LeftButton,
                Qt::NoButton);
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
      const QPoint cursorOrigin = h->mapToParent(local);
      QTest::mousePress(h, Qt::LeftButton, Qt::NoModifier, local);
      const QPoint savedCursor = QCursor::pos();
      QCursor::setPos(savedCursor + QPoint(0, 800));
      sendMouse(&split, QEvent::MouseMove, cursorOrigin + QPoint(0, 24), Qt::NoButton,
                Qt::LeftButton);
      QCursor::setPos(savedCursor);
      sendMouse(&split, QEvent::MouseButtonRelease, cursorOrigin + QPoint(0, 24), Qt::LeftButton,
                Qt::NoButton);
      app.processEvents();
    }
    const QList<int> afterCursorJump = split.sizes();
    expect(afterCursorJump.size() >= 2 && afterCursorJump[0] >= 150 && afterCursorJump[0] <= 280,
           "QCursor::pos jump must not snap vertical sash to ~0/100%");
  }

  // Horizontal 3-pane sash (catalog | preview | inspector) follows live.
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
      const QPoint origin = hh->mapToParent(p);
      QTest::mousePress(hh, Qt::LeftButton, Qt::NoModifier, p);
      sendMouse(&hs, QEvent::MouseMove, origin + QPoint(40, 0), Qt::NoButton, Qt::LeftButton);
      app.processEvents();
      expect(qAbs(hs.sizes().value(0) - (bsz.value(0) + 40)) <= 8,
             "horizontal pane follows the pointer live");
      sendMouse(&hs, QEvent::MouseButtonRelease, origin + QPoint(40, 0), Qt::LeftButton,
                Qt::NoButton);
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

    const int hBefore = v.height();
    bottom->hide();
    right->hide();
    app.processEvents();
    bottom->show();
    right->show();
    app.processEvents();
    mainwindow_detail::applyFittedSizes(&hs, c0,
                                        {vs::theme::catalogMin, 200, vs::theme::inspectorMin});
    mainwindow_detail::applyFittedSizes(&v, v0, {200, vs::theme::timelineMin});
    app.processEvents();
    expect(v.height() == hBefore, "fit restore does not grow the vertical splitter");
    expect(bottom->geometry().bottom() <= v.rect().bottom(),
           "timeline stays inside the splitter after fit restore");
    const int visH = v.sizes().value(0) + v.sizes().value(1);
    expect(qAbs(visH - (v.height() - v.handleWidth())) <= 8,
           "fitted vertical sizes fill the splitter");
  }

  // Foto as a sibling stack page: hiding the whole NLE splitter keeps sizes.
  {
    QStackedWidget stack;
    auto *v = new StudioSplitter(Qt::Vertical);
    auto *hs = new StudioSplitter(Qt::Horizontal);
    auto *left = new QWidget;
    auto *mid = new QWidget;
    auto *right = new QWidget;
    auto *bottom = new QWidget;
    auto *foto = new QWidget;
    left->setMinimumWidth(vs::theme::catalogMin);
    right->setMinimumWidth(vs::theme::inspectorMin);
    bottom->setMinimumHeight(vs::theme::timelineMin);
    hs->addWidget(left);
    hs->addWidget(mid);
    hs->addWidget(right);
    hs->setStretchFactor(1, 1);
    v->addWidget(hs);
    v->addWidget(bottom);
    v->setStretchFactor(0, 1);
    v->setStretchFactor(1, 0);
    stack.addWidget(v);
    stack.addWidget(foto);
    stack.resize(1200, 800);
    stack.show();
    app.processEvents();
    hs->setSizes({280, 600, 320});
    v->setSizes({500, 300});
    app.processEvents();
    const QList<int> c0 = hs->sizes();
    const QList<int> v0 = v->sizes();
    expect(mainwindow_detail::nleCenterLayoutSane(hs), "center sane before Foto page");
    expect(mainwindow_detail::nleVerticalLayoutSane(v), "vertical sane before Foto page");

    stack.setCurrentIndex(1);
    app.processEvents();
    stack.setCurrentIndex(0);
    app.processEvents();
    expect(qAbs(hs->sizes().value(0) - c0.value(0)) <= 8, "stack swap keeps catalog width");
    expect(qAbs(hs->sizes().value(2) - c0.value(2)) <= 8, "stack swap keeps inspector width");
    expect(qAbs(v->sizes().value(1) - v0.value(1)) <= 8, "stack swap keeps timeline height");
    expect(mainwindow_detail::nleCenterLayoutSane(hs), "center sane after Foto page");
    expect(mainwindow_detail::nleVerticalLayoutSane(v), "vertical sane after Foto page");
  }

  // fitSplitterSizes scales a snapshot into the current extent and honors mins.
  {
    StudioSplitter v(Qt::Vertical);
    auto *top = new QWidget;
    auto *bottom = new QWidget;
    top->setMinimumHeight(40);
    bottom->setMinimumHeight(vs::theme::timelineMin);
    v.addWidget(top);
    v.addWidget(bottom);
    v.resize(400, 800);
    v.show();
    app.processEvents();
    v.setSizes({500, 300});
    app.processEvents();
    const QList<int> fitted =
        mainwindow_detail::fitSplitterSizes(&v, {500, 300}, {200, vs::theme::timelineMin});
    expect(fitted.size() == 2, "fit returns two panes");
    const int budget = v.height() - v.handleWidth();
    expect(qAbs(fitted.value(0) + fitted.value(1) - budget) <= 2, "fit fills current height");
    expect(fitted.value(1) >= vs::theme::timelineMin, "fit honors timeline min");
    expect(fitted.value(0) >= 200, "fit honors preview min");
  }

  // Snapshot from a tall splitter applied to a shorter one must not overflow.
  {
    StudioSplitter v(Qt::Vertical);
    auto *top = new QWidget;
    auto *bottom = new QWidget;
    top->setMinimumHeight(40);
    bottom->setMinimumHeight(vs::theme::timelineMin);
    v.addWidget(top);
    v.addWidget(bottom);
    v.setStretchFactor(0, 1);
    v.setStretchFactor(1, 0);
    v.resize(400, 800);
    v.show();
    app.processEvents();
    v.setSizes({500, 300});
    app.processEvents();
    const QList<int> snap = v.sizes();
    v.resize(400, 560);
    app.processEvents();
    const int hShort = v.height();
    mainwindow_detail::applyFittedSizes(&v, snap, {200, vs::theme::timelineMin});
    app.processEvents();
    expect(v.height() == hShort, "short splitter does not grow to fit the snapshot");
    expect(bottom->geometry().bottom() <= v.rect().bottom(),
           "timeline does not overflow the short splitter");
    expect(v.sizes().value(1) >= vs::theme::timelineMin, "short restore keeps timelineMin");
    expect(mainwindow_detail::nleVerticalLayoutSane(&v), "short restore stays vertically sane");
  }

  // Opaque sash remains hittable under the app stylesheet (no rubber-band ghost).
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
        const QPoint origin = vh->mapToParent(c);
        const int top0 = v.sizes().value(0);
        QTest::mousePress(vh, Qt::LeftButton, Qt::NoModifier, c);
        sendMouse(&v, QEvent::MouseMove, origin + QPoint(0, 60), Qt::NoButton, Qt::LeftButton);
        app.processEvents();
        expect(qAbs(v.sizes().value(0) - (top0 + 60)) <= 8,
               "live drag still resizes under the app stylesheet");
        expect(vh->testAttribute(Qt::WA_OpaquePaintEvent), "sash stays opaque under stylesheet");
        sendMouse(&v, QEvent::MouseButtonRelease, origin + QPoint(0, 60), Qt::LeftButton,
                  Qt::NoButton);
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
