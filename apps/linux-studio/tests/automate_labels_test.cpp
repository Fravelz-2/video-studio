#include "ui/AutomateLabels.h"

#include <cstdio>

static int g_fails = 0;

static void expect(bool cond, const char *msg) {
  if (cond)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static void expectEq(const QString &got, const QString &want, const char *msg) {
  if (got == want)
    return;
  std::fprintf(stderr, "FAIL %s\n  got  %s\n  want %s\n", msg, qUtf8Printable(got),
               qUtf8Printable(want));
  ++g_fails;
}

int main() {
  expectEq(vs::presetLabelEs(QStringLiteral("talking-head-short")),
           QStringLiteral("Vídeo hablado (heurística, sin LLM)"), "vídeo hablado completo");
  expectEq(vs::presetLabelEs(QStringLiteral("talking-head-short-mvp")),
           QStringLiteral("Vídeo hablado (rápido, sin música)"), "vídeo hablado rápido");
  expectEq(vs::presetLabelEs(QStringLiteral("silence-only")), QStringLiteral("Solo silencio"),
           "silencio");
  expectEq(vs::presetLabelEs(QStringLiteral("captions-only")), QStringLiteral("Solo subtítulos"),
           "subtítulos");
  expectEq(vs::presetLabelEs(QStringLiteral("podcast-clips")),
           QStringLiteral("Clips de podcast (tramos con voz)"), "podcast");
  expectEq(vs::presetLabelEs(QStringLiteral("long-highlights")),
           QStringLiteral("Momentos destacados (tramos con voz)"), "destacados");
  expectEq(vs::presetLabelEs(QStringLiteral("unknown-preset")), QStringLiteral("unknown-preset"),
           "id desconocido pasa");

  expectEq(vs::stepLabelEs(QStringLiteral("probe")), QStringLiteral("Analizar"), "probe");
  expectEq(vs::stepLabelEs(QStringLiteral("silence-cut")), QStringLiteral("Cortar silencios"),
           "silence-cut");
  expectEq(vs::stepLabelEs(QStringLiteral("highlight-detect")), QStringLiteral("Tramos con voz"),
           "highlight-detect");
  expectEq(vs::stepLabelEs(QStringLiteral("custom-step")), QStringLiteral("custom-step"),
           "paso desconocido pasa");

  expectEq(vs::jobErrorEs(QStringLiteral("bed-music mix failed")),
           QStringLiteral("No se pudo mezclar la cama de música"), "cama");
  expectEq(vs::jobErrorEs(QStringLiteral("La tarea se interrumpió")),
           QStringLiteral("La tarea se interrumpió"), "español pasa");

  if (g_fails) {
    std::fprintf(stderr, "%d fail(s)\n", g_fails);
    return 1;
  }
  return 0;
}
