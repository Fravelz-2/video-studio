#include "ui/TimelineMath.h"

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
  expectNear(vs::clamp(5.0, 0.0, 3.0), 3.0, 1e-12, "clamp hi");
  expectNear(vs::clamp(-1.0, 0.0, 3.0), 0.0, 1e-12, "clamp lo");
  expectNear(vs::sourceSpanForTimeline(4.0, 2.0), 8.0, 1e-12, "source span 2x");
  expectNear(vs::timelineDurationForSource(8.0, 2.0), 4.0, 1e-12, "timeline dur 2x");
  expectNear(vs::clipSourceEnd(1.0, 2.0, 0.5), 2.0, 1e-12, "source end 0.5x");
  expectNear(vs::clipSourceEnd(2.0, 4.0, 2.0), 10.0, 1e-12, "source end 2x");
  expectNear(vs::timelineFromSource(1.0, 2.0, 6.0, 2.0), 3.0, 1e-12, "timeline from source 2x");
  expectNear(vs::sourceFromTimeline(1.0, 2.0, 3.0, 2.0), 6.0, 1e-12, "source from timeline 2x");
  // Ida y vuelta: es la propiedad que importa, porque el preview convierte en
  // un sentido y el timeline en el otro sobre el mismo clip.
  expectNear(vs::sourceFromTimeline(1.0, 2.0, vs::timelineFromSource(1.0, 2.0, 9.5, 1.75), 1.75),
             9.5, 1e-9, "ida y vuelta source/timeline");
  expectNear(vs::sourceFromTimeline(0.0, 0.0, 4.0, 0.0), 4.0, 1e-12, "speed 0 cae a 1x");

  expectNear(vs::defaultSequenceFps(), 30.0, 1e-12, "fps de proyecto por defecto");
  expectNear(vs::safeFps(24.0), 24.0, 1e-12, "fps válido se conserva");
  expectNear(vs::safeFps(0.0), 30.0, 1e-12, "fps 0 cae al de proyecto");
  expectNear(vs::frameDurationSeconds(30.0), 1.0 / 30.0, 1e-12, "duración de un frame a 30 fps");
  expectNear(vs::stepPlayheadByFrames(0.0, 1, 30.0, 0.0, 10.0), 1.0 / 30.0, 1e-9,
             "derecha avanza un frame");
  expectNear(vs::stepPlayheadByFrames(1.0 / 30.0, -1, 30.0, 0.0, 10.0), 0.0, 1e-9,
             "izquierda retrocede un frame");
  expectNear(vs::stepPlayheadByFrames(0.0, -1, 30.0, 0.0, 10.0), 0.0, 1e-9,
             "izquierda en t=0 no sale del span");
  expectNear(vs::stepPlayheadByFrames(10.0, 1, 30.0, 0.0, 10.0), 10.0, 1e-9,
             "derecha al final no sale del span");
  expectNear(vs::stepPlayheadByFrames(1.01, 1, 30.0, 0.0, 10.0), 31.0 / 30.0, 1e-9,
             "desde entre frames, derecha va al siguiente de la rejilla");
  expectNear(vs::stepPlayheadByFrames(1.01, -1, 30.0, 0.0, 10.0), 1.0, 1e-9,
             "desde entre frames, izquierda va al frame anterior");
  expectNear(vs::stepPlayheadByFrames(5.0, 1, 0.0, 0.0, -1.0), 5.0 + 1.0 / 30.0, 1e-9,
             "sin tope superior y fps inválido usa 30");

  expect(!vs::sourceTimeInClip(0.0, 8.0, 2.0, 1.0),
         "pos 0 tras loadfile no pertenece a un recorte con sourceIn=8");
  expect(vs::sourceTimeInClip(8.5, 8.0, 2.0, 1.0), "mitad del recorte sí mapea al cabezal");
  expect(vs::sourceTimeInClip(0.0, 0.0, 2.0, 1.0), "inicio de clip sin recorte de fuente");
  expect(!vs::sourceTimeInClip(12.0, 8.0, 2.0, 1.0), "pasado el out no arrastra el cabezal a t=0");
  expect(!vs::sourceTimeInClip(0.0, 1212.5, 4.07, 1.0),
         "recorte 3º (sourceIn 1212) no mapea pos 0 a t=0");
  expectNear(vs::sourceFromTimeline(7.4, 1212.5, 7.35, 1.0), 1212.45, 1e-9,
             "0,05 s antes del recorte pide el sourceIn, no 0");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok timeline_math_test\n");
  return 0;
}
