#pragma once

#include <QString>

namespace vs {

/// Chrome label for an Automate preset id. Unknown ids pass through (tests, logs).
inline QString presetLabelEs(const QString &preset) {
  if (preset == QLatin1String("talking-head-short"))
    return QStringLiteral("Vídeo hablado (heurística, sin LLM)");
  if (preset == QLatin1String("talking-head-short-mvp"))
    return QStringLiteral("Vídeo hablado (rápido, sin música)");
  if (preset == QLatin1String("silence-only"))
    return QStringLiteral("Solo silencio");
  if (preset == QLatin1String("captions-only"))
    return QStringLiteral("Solo subtítulos");
  if (preset == QLatin1String("podcast-clips"))
    return QStringLiteral("Clips de podcast (tramos con voz)");
  if (preset == QLatin1String("long-highlights"))
    return QStringLiteral("Momentos destacados (tramos con voz)");
  return preset;
}

/// Chrome label for a pipeline step id (`probe` → Analizar).
inline QString stepLabelEs(const QString &step) {
  if (step == QLatin1String("probe"))
    return QStringLiteral("Analizar");
  if (step == QLatin1String("silence-cut"))
    return QStringLiteral("Cortar silencios");
  if (step == QLatin1String("transcribe"))
    return QStringLiteral("Transcribir");
  if (step == QLatin1String("fit-vertical"))
    return QStringLiteral("Ajustar vertical");
  if (step == QLatin1String("burn-captions"))
    return QStringLiteral("Quemar subtítulos");
  if (step == QLatin1String("thumbnail"))
    return QStringLiteral("Miniatura");
  if (step == QLatin1String("export"))
    return QStringLiteral("Exportar");
  if (step == QLatin1String("noise-reduce"))
    return QStringLiteral("Reducir ruido");
  if (step == QLatin1String("auto-zoom"))
    return QStringLiteral("Zoom fijo 1.06×");
  if (step == QLatin1String("bed-music"))
    return QStringLiteral("Cama de música");
  if (step == QLatin1String("copywriting"))
    return QStringLiteral("Copy heurístico");
  if (step == QLatin1String("highlight-detect"))
    return QStringLiteral("Tramos con voz");
  if (step == QLatin1String("clip-batch"))
    return QStringLiteral("Recortar clips");
  return step;
}

/// Map leftover English engine errors; already-Spanish strings pass through.
inline QString jobErrorEs(const QString &error) {
  if (error.contains(QLatin1String("bed-music mix failed")))
    return QStringLiteral("No se pudo mezclar la cama de música");
  if (error.contains(QLatin1String("thumbnail failed")))
    return QStringLiteral("No se pudo generar la miniatura");
  if (error.contains(QLatin1String("clip export failed")))
    return QStringLiteral("Falló el recorte del clip");
  if (error.contains(QLatin1String("whisper spawn")))
    return QStringLiteral("No se pudo arrancar Whisper");
  if (error.contains(QLatin1String("transcribe failed")))
    return QStringLiteral("La transcripción falló");
  if (error.contains(QLatin1String("concat failed")))
    return QStringLiteral("Falló el concat de la exportación");
  if (error.contains(QLatin1String("segment trim failed")))
    return QStringLiteral("Falló el recorte del segmento");
  if (error.contains(QLatin1String("export failed")) ||
      error.contains(QLatin1String("export studio")))
    return QStringLiteral("La exportación falló");
  if (error.contains(QLatin1String("background gap")))
    return QStringLiteral("No se pudo rellenar el hueco de fondo");
  return error;
}

} // namespace vs
