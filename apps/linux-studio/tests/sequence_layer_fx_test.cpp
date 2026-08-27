#include "ui/SequenceLayerFx.h"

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
  QImage src(40, 40, QImage::Format_ARGB32);
  src.fill(QColor(180, 40, 40, 255));

  {
    ProjectLook look;
    look.saturation = 0.0;
    const QImage out = vs::applySequenceLayerFx(src, look, {}, {});
    expect(!out.isNull(), "look produces image");
    const QRgb p = out.pixel(20, 20);
    expect(qAbs(qRed(p) - qGreen(p)) < 8, "desaturate equalizes channels");
  }
  {
    ClipFilter bw;
    bw.id = QStringLiteral("bw");
    const QImage out = vs::applyCheapFilters(src, {bw});
    const QRgb p = out.pixel(10, 10);
    expect(qRed(p) == qGreen(p) && qGreen(p) == qBlue(p), "bw is grayscale");
  }
  {
    ClipMask mask;
    mask.enabled = true;
    mask.kind = QStringLiteral("ellipse");
    mask.rect = QRectF(0.25, 0.25, 0.5, 0.5);
    const QImage out = vs::applyClipMask(src, mask);
    expect(qAlpha(out.pixel(20, 20)) > 200, "mask center opaque");
    expect(qAlpha(out.pixel(1, 1)) < 40, "mask corner transparent");
  }
  {
    TimelineClip c;
    expect(!vs::clipHasMedioOnlyFx(c), "plain clip");
    ClipFilter lut;
    lut.id = QStringLiteral("lut3d");
    c.filters.push_back(lut);
    expect(vs::clipHasMedioOnlyFx(c), "lut is medio-only");
    c.filters.clear();
    c.spherical.enabled = true;
    expect(vs::clipHasMedioOnlyFx(c), "360 is medio-only");
  }

  if (g_fails) {
    std::fprintf(stderr, "%d fail(s)\n", g_fails);
    return 1;
  }
  return 0;
}
