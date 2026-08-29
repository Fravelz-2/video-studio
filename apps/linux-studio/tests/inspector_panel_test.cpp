#include "ui/InspectorCopy.h"
#include "ui/InspectorPanel.h"
#include "ui/TimelineTypes.h"

#include <QApplication>
#include <QCheckBox>
#include <QGroupBox>
#include <QLabel>
#include <QLayout>
#include <QScrollArea>
#include <QScrollBar>
#include <QStackedWidget>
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

static bool treeHasText(QWidget *root, const QString &needle) {
  if (!root)
    return false;
  for (auto *lab : root->findChildren<QLabel *>()) {
    if (lab->text().contains(needle, Qt::CaseInsensitive))
      return true;
  }
  for (auto *cb : root->findChildren<QCheckBox *>()) {
    if (cb->text().contains(needle, Qt::CaseInsensitive))
      return true;
  }
  return false;
}

int main(int argc, char **argv) {
  qputenv("QT_QPA_PLATFORM", "offscreen");
  QApplication app(argc, argv);

  expect(vs::inspectorEmptySubtitle() == QStringLiteral("Selecciona un clip"), "empty subtitle");
  expect(!vs::inspectorMaskHint().contains(QStringLiteral("geq"), Qt::CaseInsensitive),
         "mask hint has no geq");
  expect(!vs::inspectorSphericalLabel().contains(QStringLiteral("equirect"), Qt::CaseInsensitive),
         "360 label has no equirect");
  expect(!vs::inspectorLookHint().contains(QStringLiteral("FFmpeg"), Qt::CaseInsensitive),
         "look hint has no FFmpeg");

  InspectorPanel panel;
  panel.resize(280, 320);
  panel.show();
  app.processEvents();

  auto *tabs = panel.findChild<QTabWidget *>();
  expect(tabs != nullptr, "tab widget exists");
  expect(tabs && !tabs->isVisible(), "tabs hidden when nothing is selected");

  panel.setTimelineClip(QStringLiteral("clip-1"), true, 0, 0, 4, 1.0, 1.0, 0, 0);
  app.processEvents();
  expect(tabs && tabs->isVisible(), "tabs shown for a clip");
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
  expect(tabs && clip >= 0 && tabs->currentIndex() == clip, "clip selection opens Clip");
  expect(!treeHasText(&panel, QStringLiteral("geq")), "no geq in inspector chrome");
  expect(!treeHasText(&panel, QStringLiteral("equirect")), "no equirect in inspector chrome");

  auto *more = panel.findChild<QGroupBox *>();
  expect(more != nullptr, "Más group exists");
  expect(more && more->title() == vs::inspectorMoreLabel(), "Más group title");
  expect(more && !more->isChecked(), "Más starts collapsed");

  if (tabs && clip >= 0) {
    tabs->setCurrentIndex(clip);
    app.processEvents();
    if (more) {
      more->setChecked(true);
      app.processEvents();
    }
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

  panel.setTimelineClip(QString(), false);
  app.processEvents();
  expect(tabs && !tabs->isVisible(), "tabs hidden again when clip cleared");

  panel.setTarget(QStringLiteral("el_0"), QStringLiteral("text"), QStringLiteral("Hola"),
                  QRectF(0.1, 0.1, 0.4, 0.2), QStringLiteral("#ffffff"));
  app.processEvents();
  expect(tabs && tabs->isVisible(), "tabs shown for a title");
  int textTab = -1;
  if (tabs) {
    for (int i = 0; i < tabs->count(); ++i) {
      if (tabs->tabText(i) == QLatin1String("Texto")) {
        textTab = i;
        break;
      }
    }
  }
  expect(textTab >= 0 && tabs->currentIndex() == textTab, "title selection opens Texto");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok inspector_panel_test\n");
  return 0;
}
