#include "ui/ClipTransformGeom.h"
#include "ui/CompositionResolve.h"

#include <cstdio>

static int g_fails = 0;

static void expect(bool cond, const char *msg) {
  if (cond)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static void expectNear(double a, double b, double eps, const char *msg) {
  const double d = a > b ? a - b : b - a;
  expect(d <= eps, msg);
}

int main() {
  ClipTransform id;

  {
    const QRectF r = vs::clipTransformRect(id);
    expectNear(r.x(), 0.0, 1e-12, "identity x");
    expectNear(r.y(), 0.0, 1e-12, "identity y");
    expectNear(r.width(), 1.0, 1e-12, "identity w");
    expectNear(r.height(), 1.0, 1e-12, "identity h");
  }

  {
    ClipTransform xf;
    xf.x = 0.1;
    xf.y = 0.2;
    xf.w = 0.5;
    xf.h = 0.4;
    xf.scale = 0.5;
    const QRectF r = vs::clipTransformRect(xf);
    expectNear(r.x(), 0.1, 1e-12, "scaled x");
    expectNear(r.y(), 0.2, 1e-12, "scaled y");
    expectNear(r.width(), 0.25, 1e-12, "w * scale");
    expectNear(r.height(), 0.20, 1e-12, "h * scale");
  }

  {
    const ClipTransform moved = vs::moveClipTransform(id, QPointF(0.1, -0.05));
    expectNear(moved.x, 0.1, 1e-12, "move x");
    expectNear(moved.y, -0.05, 1e-12, "move y");
    expectNear(moved.scale, 1.0, 1e-12, "move keeps scale");
  }

  {
    const ClipTransform se = vs::resizeClipTransform(id, vs::ClipHandle::SE, QPointF(0.5, 0.5));
    expectNear(se.scale, 0.5, 1e-9, "SE half scale");
    expectNear(se.x, 0.0, 1e-9, "SE keeps origin x");
    expectNear(se.y, 0.0, 1e-9, "SE keeps origin y");
    expectNear(se.w, 1.0, 1e-12, "SE keeps base w");
    expectNear(se.h, 1.0, 1e-12, "SE keeps base h");
    const QRectF r = vs::clipTransformRect(se);
    expectNear(r.width(), 0.5, 1e-9, "SE displayed w");
    expectNear(r.height(), 0.5, 1e-9, "SE displayed h");
  }

  {
    const ClipTransform nw = vs::resizeClipTransform(id, vs::ClipHandle::NW, QPointF(0.25, 0.25));
    expectNear(nw.scale, 0.75, 1e-9, "NW scale from SE anchor");
    expectNear(nw.x, 0.25, 1e-9, "NW x");
    expectNear(nw.y, 0.25, 1e-9, "NW y");
  }

  {
    const ClipTransform tiny =
        vs::resizeClipTransform(id, vs::ClipHandle::SE, QPointF(0.001, 0.001));
    expectNear(tiny.scale, vs::kClipScaleMin, 1e-9, "scale floor");
  }

  {
    const QRect px = vs::clipTransformPixelRect(id, 200, 100);
    expect(px == QRect(0, 0, 200, 100), "identity pixel rect");
    expect(vs::hitTestClipTransform(id, QPoint(0, 0), 200, 100, 8) == vs::ClipHandle::NW,
           "top-left is NW handle");
    expect(vs::hitTestClipTransform(id, QPoint(199, 99), 200, 100, 8) == vs::ClipHandle::SE,
           "bottom-right is SE handle");
    expect(vs::hitTestClipTransform(id, QPoint(100, 50), 200, 100, 8) == vs::ClipHandle::Body,
           "center is body");
    ClipTransform pip;
    pip.x = 0.5;
    pip.y = 0.5;
    pip.w = 0.2;
    pip.h = 0.2;
    expect(vs::hitTestClipTransform(pip, QPoint(10, 10), 200, 100, 8) == vs::ClipHandle::None,
           "outside pip is miss");
  }

  {
    expect(vs::clipTransformVf(id).isEmpty(), "identity has no vf");
    ClipTransform xf;
    xf.scale = 0.5;
    const QString vf = vs::clipTransformVf(xf);
    expect(vf.contains(QLatin1String("scale=")), "vf scales");
    expect(vf.contains(QLatin1String("pad=")), "vf pads");
  }

  {
    TimelineTrack v0;
    v0.id = 0;
    v0.type = QStringLiteral("video");
    TimelineClip a;
    a.id = QStringLiteral("a");
    a.track = 0;
    a.duration = 4;
    a.transform.scale = 0.5;
    const vs::ResolvedFrame f = vs::resolveAt(1.0, {a}, {v0}, {});
    expect(vs::sequenceLiveBaseFromPlayer(f), "scaled base stays live mpv");
    expect(vs::compositorPaintStartIndex(true, f) == 1, "scaled base does not paint the filmstrip");
  }

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok clip_transform_geom_test\n");
  return 0;
}
