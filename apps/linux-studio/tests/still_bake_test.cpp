#include "ui/StillTypes.h"

#include <QGuiApplication>
#include <cstdio>

static int g_fails = 0;

static void expect(bool cond, const char *msg) {
  if (cond)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

int main(int argc, char **argv) {
  QGuiApplication app(argc, argv);
  QImage base(200, 100, QImage::Format_ARGB32);
  base.fill(QColor(100, 150, 200));

  {
    vs::StillCrop crop;
    crop.ratio = QStringLiteral("1:1");
    const QRect pix = vs::stillPixelCrop(base.size(), crop);
    expect(pix.width() == pix.height(), "1:1 crop square");
    expect(pix.height() == 100, "1:1 uses full height");
  }

  {
    vs::StillLook look = vs::stillLookPreset(QStringLiteral("vivid"));
    expect(look.saturation > 1.0, "vivid sat");
    QImage graded = vs::stillApplyLook(base, look);
    expect(!graded.isNull() && graded.size() == base.size(), "look size");
  }

  {
    QVector<vs::StillOverlay> overlays;
    vs::StillOverlay text;
    text.id = QStringLiteral("t1");
    text.kind = QStringLiteral("text");
    text.text = QStringLiteral("Hi");
    text.rect = QRectF(0.1, 0.1, 0.5, 0.2);
    text.fill = QStringLiteral("#ff0000");
    overlays.push_back(text);

    vs::StillCrop crop;
    crop.ratio = QStringLiteral("16:9");
    const QImage out = vs::stillBake(base, crop, {}, overlays, 0);
    expect(!out.isNull(), "bake not null");
    expect(out.width() > out.height(), "16:9 landscape");
  }

  {
    QVector<vs::StillOverlay> overlays;
    vs::StillOverlay mask;
    mask.id = QStringLiteral("m1");
    mask.kind = QStringLiteral("mask_ellipse");
    mask.rect = QRectF(0.25, 0.1, 0.5, 0.8);
    overlays.push_back(mask);
    const QImage out = vs::stillBake(base, {}, {}, overlays, 160);
    expect(out.width() == 160, "scaled bake width");
    // Corner outside ellipse should be more transparent than center.
    const QRgb corner = out.pixel(0, 0);
    const QRgb mid = out.pixel(out.width() / 2, out.height() / 2);
    expect(qAlpha(corner) < qAlpha(mid), "mask clears corners");
  }

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok still_bake_test\n");
  return 0;
}
