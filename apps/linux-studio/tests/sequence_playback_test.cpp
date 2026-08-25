#include "ui/SequencePlayback.h"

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
  expect(!vs::leaveGapClearsSequencePlaying(),
         "salir de hueco no cancela sequencePlaying");

  expect(!vs::mpvPauseClearsSequencePlaying(true, true),
         "reloj de hueco activo: pause mpv no cancela");
  expect(!vs::mpvPauseClearsSequencePlaying(false, true),
         "secuencia activa: pause transitorio no cancela");
  expect(vs::mpvPauseClearsSequencePlaying(false, false),
         "sin intención de play: pause puede sincronizar");

  expect(!vs::pauseAfterFileLoad(true, false), "live follow no pausa");
  expect(!vs::pauseAfterFileLoad(false, true), "secuencia en play no pausa al cargar");
  expect(vs::pauseAfterFileLoad(false, false), "scrub/carga normal sí pausa");

  expect(vs::sequenceAdvanceEpsilon() > 0.0, "epsilon de avance > 0");
  expectNear(vs::clipSourceEnd(2.0, 4.0, 2.0), 10.0, 1e-9, "source end con 2x");
  expectNear(vs::timelineFromSource(1.0, 2.0, 6.0, 2.0), 3.0, 1e-9,
             "timeline from source con 2x");

  expect(vs::shouldContinueSequencePastClip(true, 4.7, 10.0),
         "clip acaba antes del span → seguir hueco");
  expect(!vs::shouldContinueSequencePastClip(true, 9.999, 10.0),
         "clip acaba en el span → no seguir");
  expect(!vs::shouldContinueSequencePastClip(false, 4.7, 10.0),
         "sin sequencePlaying → no seguir");

  expect(vs::timelineDurationsReady(0), "sin pendientes se puede exportar");
  expect(!vs::timelineDurationsReady(1), "duración placeholder bloquea export");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok sequence_playback_test\n");
  return 0;
}
