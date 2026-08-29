#include "ui/TimelineCoordinate.h"
#include "ui/TimelineSnap.h"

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

static void testSnap() {
  // Sin candidatos cerca, se cae a la rejilla de 0,1 s.
  {
    vs::SnapResolver s(1.234, 0.05);
    expectNear(s.result(), 1.2, 1e-9, "rejilla sin candidatos");
  }
  // Un candidato dentro del umbral y más cerca que la rejilla gana.
  {
    vs::SnapResolver s(1.215, 0.05);
    s.offer(1.22);
    expectNear(s.result(), 1.22, 1e-9, "candidato mas cercano gana");
  }
  // Equidistante de la rejilla: gana la rejilla, no el candidato. Si esto se
  // invierte, un borde de clip se roba cada tiempo redondo.
  {
    vs::SnapResolver s(1.21, 0.05);
    s.offer(1.22);
    expectNear(s.result(), 1.2, 1e-9, "empate con la rejilla la conserva");
  }
  // Fuera del umbral no gana aunque esté más cerca que nada más.
  {
    vs::SnapResolver s(1.5, 0.01);
    s.offer(1.6);
    expectNear(s.result(), 1.5, 1e-9, "fuera del umbral se ignora");
  }
  // La rejilla gana si el candidato está más lejos que ella.
  {
    vs::SnapResolver s(2.02, 0.5);
    s.offer(2.4);
    expectNear(s.result(), 2.0, 1e-9, "rejilla mas cerca que el candidato");
  }
  // Empatar no desplaza al ganador: el resultado no depende del orden en que el
  // widget recorra clips y marcadores.
  {
    vs::SnapResolver a(1.05, 0.5);
    a.offer(1.0);
    a.offer(1.1);
    vs::SnapResolver b(1.05, 0.5);
    b.offer(1.1);
    b.offer(1.0);
    expectNear(a.result(), b.result(), 1e-9, "empate estable ante el orden");
  }
  // Un tiempo negativo (arrastre a la izquierda del origen) no rompe la rejilla.
  {
    vs::SnapResolver s(-0.04, 0.01);
    expectNear(s.result(), 0.0, 1e-9, "negativo cerca de cero");
  }
  expectNear(vs::snapThresholdSec(8, 100.0), 0.08, 1e-9, "umbral a 100 px/s");
  // pps por debajo de 1 no debe amplificar el umbral hasta pegar todo.
  expectNear(vs::snapThresholdSec(8, 0.1), 8.0, 1e-9, "umbral con pps < 1");
}

static void testCoordinate() {
  const vs::TimelineView v{100.0, 0.0, 80};
  expectNear(vs::xToTime(v, 80), 0.0, 1e-9, "x en el borde de las etiquetas es t=0");
  expectNear(vs::xToTime(v, 180), 1.0, 1e-9, "100 px = 1 s");
  expect(vs::timeToX(v, 1.0) == 180, "t=1 s cae a 180 px");
  // Ida y vuelta: si esto se desalinea, la regla y los clips se dibujan en
  // sitios distintos.
  expect(vs::timeToX(v, vs::xToTime(v, 345)) == 345, "ida y vuelta x -> t -> x");

  const vs::TimelineView scrolled{100.0, 250.0, 80};
  expectNear(vs::xToTime(scrolled, 80), 2.5, 1e-9, "scroll desplaza el origen");
  expect(vs::timeToX(scrolled, 2.5) == 80, "t=2.5 s vuelve al borde con scroll");

  // pps inválido no debe producir infinito ni NaN.
  const vs::TimelineView broken{0.0, 0.0, 0};
  expectNear(vs::xToTime(broken, 10), 10.0, 1e-9, "pps 0 no divide por cero");
}

static void testTrackScroll() {
  expect(vs::trackRowY(24, 72, 0, 0) == 24, "fila 0 arranca en la regla");
  expect(vs::trackRowY(24, 72, 0, 1) == 96, "fila 1 = regla + una pista");
  expect(vs::trackRowY(24, 72, 72, 1) == 24, "1 pista de scroll alinea la fila 1 con la regla");
  expect(vs::trackRowAtY(24, 72, 0, 4, 23) == -1, "clic en la regla no es una pista");
  expect(vs::trackRowAtY(24, 72, 0, 4, 24) == 0, "borde superior de la fila 0");
  expect(vs::trackRowAtY(24, 72, 72, 4, 24) == 1, "con scroll la primera fila visible es la 1");
  expect(vs::trackRowAtY(24, 72, 0, 2, 24 + 2 * 72) == -1, "por debajo de la última pista");
  expect(vs::tracksContentHeight(12, 72) == 864, "12 pistas de 72 px");
  expect(vs::maxVerticalScroll(864, 200) == 664, "overflow = contenido − viewport");
  expect(vs::maxVerticalScroll(100, 200) == 0, "sin overflow no hay scroll vertical");
  expect(vs::maxVerticalScroll(10, 0) == 10, "viewport 0 no divide ni da negativo");
  expect(vs::scrollToShowRows(1, 2, 72, 144, 0) == 72,
         "2-row view scrolls to show V2+A when they sit on rows 1–2");
  expect(vs::scrollToShowRows(0, 1, 72, 144, 0) == 0, "already visible rows keep scroll");
  expect(vs::scrollToShowRows(0, 2, 72, 144, 0) == 0,
         "if the pair does not fit, pin to the first row");
  expect(vs::scrollToShowRows(0, 0, 72, 144, 80) == 0, "row 0 above the view scrolls back to 0");
}

int main() {
  testSnap();
  testCoordinate();
  testTrackScroll();
  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok timeline_snap_test\n");
  return 0;
}
