#pragma once

#include <QJsonObject>
#include <QObject>
#include <functional>

/// Cache del `doctor` del engine.
///
/// `EngineBridge::doctorJson()` lanza ffmpeg, ffprobe, imports de Python y la
/// detección de encoder HW en serie: decenas de segundos en el peor caso. Nunca
/// debe llamarse desde el hilo de UI, y menos en un refresco periódico.
namespace vs::doctor {

/// Última respuesta conocida. Objeto vacío si aún no se ha sondeado nunca.
QJsonObject cached();

/// Hay un resultado y no ha caducado.
bool isFresh();

/// Olvida el resultado: usar tras instalar sidecars.
void invalidate();

/// Sondea en el pool de I/O y llama a `then` en el hilo de UI.
///
/// Con cache fresco y `force` a false, `then` se invoca de inmediato sin sondear.
/// Las peticiones concurrentes se agrupan en un único sondeo. `then` no se llama
/// si `ctx` se destruye antes de que llegue el resultado.
void refresh(QObject *ctx, std::function<void(const QJsonObject &)> then, bool force = false);

} // namespace vs::doctor
