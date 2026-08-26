#pragma once

#include <QtGlobal>
#include <cmath>

namespace vs {

/// Rejilla base del timeline en segundos. Todo tiempo cae aquí si no hay un
/// candidato más cercano.
constexpr double kSnapGrid = 0.1;

/// Resuelve a qué punto se pega un tiempo arrastrado.
///
/// La regla completa: se parte de la rejilla de `kSnapGrid`, y cualquier
/// candidato ofrecido (playhead, borde de clip, marcador) gana si está dentro
/// del umbral **y** más cerca que el mejor hasta ahora. Empatar no basta, así
/// el resultado no depende del orden en que el widget recorre los clips.
///
/// Está fuera de `TimelineWidget` porque es la regla de edición que decide
/// dónde acaba un clip: si falla, el usuario deja huecos de milisegundos que
/// solo se ven al exportar.
class SnapResolver {
public:
  /// `thresholdSec` es la distancia máxima para pegarse, ya convertida de
  /// píxeles a segundos por quien conoce el zoom.
  SnapResolver(double t, double thresholdSec)
      : m_t(t), m_threshold(thresholdSec), m_best(std::round(t / kSnapGrid) * kSnapGrid),
        m_bestDist(qAbs(t - m_best)) {}

  void offer(double candidate) {
    const double d = qAbs(m_t - candidate);
    if (d < m_threshold && d < m_bestDist) {
      m_best = candidate;
      m_bestDist = d;
    }
  }

  double result() const { return m_best; }

private:
  double m_t;
  double m_threshold;
  double m_best;
  double m_bestDist;
};

/// Umbral en segundos a partir del de píxeles y el zoom actual.
inline double snapThresholdSec(int snapPx, double pps) { return snapPx / qMax(1.0, pps); }

} // namespace vs
