# Timeline: pistas sin solape + filmstrip + waveform

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** En una pista no pueden convivir dos clips en el mismo intervalo de tiempo; si el usuario suelta o mueve encima de otro, el clip nuevo va a una pista nueva del mismo tipo. Los clips de vídeo muestran un filmstrip de fotogramas; los de audio, la curva de amplitud.

**Architecture:** La regla de colisión vive en un header puro (`TimelineLane.h`) testeable sin `QWidget`. `TimelineWidget` la aplica al soltar/mover/añadir. Filmstrip y waveform se generan fuera del hilo UI con `ffmpeg` (QProcess en un worker), se cachean en disco y se pintan en `paintEvent`. No se cambia el preview (sigue siendo un archivo mpv) ni el export (pista 0 = concat; pistas extra de vídeo = overlay; extra de audio = mix).

**Tech Stack:** Qt 6 C++, FFmpeg CLI, tests header-only con Qt6::Core (mismo patrón que `timeline_span_test`).

## Global Constraints

- Trabajar en `feat/linux-native-studio` (`apps/linux-studio/`). No reintroducir stack web.
- Copy del chrome en español. Sin `QTranslator`.
- Preview = un archivo libmpv bajo el cabezal. No implementar compositor ni preview de secuencia.
- Export no cambia en este plan: concat track 0; vídeo extra = overlay; audio extra = mix. Documentar la honestidad en `docs/stack/ux-honesty.md`.
- SLA: nada pesado en el hilo UI (≤16 ms). `ffmpeg` de filmstrip/waveform en worker.
- Máximo 6 pistas por tipo (`kMaxTracksPerType`). Si no cabe una pista nueva, magnetizar el clip al hueco más cercano en la pista destino (nunca solapar).
- Trim no crea pistas: recorta contra el vecino. Solo drop / add-at-playhead / move crean pista.
- A/V vinculado: resolver vídeo y audio por separado. El `linkedId` se mantiene.
- No tocar ABI C (`studio_engine.h` / `ffi.rs`) en este plan.

---

## Por qué hoy se solapan (diagnóstico)

`TimelineWidget::mouseMoveEvent` en modo `ClipMove` solo escribe `c.start` y, si el tipo coincide, `c.track`. No hay test de solape. `dropEvent` emite `assetDropped(id, time, track)` y `MainWindow::addPathToTimeline` hace `clips.push_back` en esa pista. `paintEvent` pinta cada clip como un rectángulo sólido en la fila de su `track`; si dos clips comparten pista y tiempo, el segundo tapa al primero. El thumb actual es **un** JPEG de catálogo (80 px) pegado a la izquierda, no un filmstrip. Audio es un bloque verde sin picos.

## Enfoques descartados / elegidos

| Enfoque | Qué hace | Decisión |
| --- | --- | --- |
| A. Magnet / ripple en la misma pista | El clip chocado se desplaza o el nuevo se pega al final | No: el usuario quiere una **línea nueva**, no reordenar la existente |
| B. Overwrite (Premiere) | El nuevo recorta/borra al de debajo | No: destructivo y no pedido |
| **C. Auto-pista (elegido)** | El ocupante se queda; el entrante va a una pista nueva del mismo tipo | Sí |
| D. Filmstrip sync en paint | Extraer frames en `paintEvent` | No: rompe el SLA |
| **E. Cache async ffmpeg (elegido)** | Worker + disco + `paintEvent` solo blit | Sí |

---

## File map

- Create: `apps/linux-studio/src/ui/TimelineLane.h` — intervalos, solape, `resolveLane`, `clampTrimToNeighbors`
- Create: `apps/linux-studio/src/ui/TimelineMediaCache.h`
- Create: `apps/linux-studio/src/ui/TimelineMediaCache.cpp` — cola ffmpeg (filmstrip + peaks)
- Create: `apps/linux-studio/tests/timeline_lane_test.cpp`
- Modify: `apps/linux-studio/CMakeLists.txt` — test nuevo + fuentes de `video-studio`
- Modify: `apps/linux-studio/src/ui/TimelineWidget.h` — API `placeClipWithoutOverlap`, cache, paint
- Modify: `apps/linux-studio/src/ui/TimelineWidget.cpp` — move/drop/trim/paint
- Modify: `apps/linux-studio/src/ui/MainWindow.cpp` — `addPathToTimeline` usa resolve; pide media cache
- Modify: `docs/stack/ux-honesty.md` — regla de pista y filmstrip/waveform (preview sigue siendo un archivo)

---

### Task 1: Lógica de pista sin solape (TDD, header puro)

**Files:**
- Create: `apps/linux-studio/src/ui/TimelineLane.h`
- Create: `apps/linux-studio/tests/timeline_lane_test.cpp`
- Modify: `apps/linux-studio/CMakeLists.txt` (añadir el test al final, junto a `timeline_span_test`)

**Interfaces:**
- Consumes: nada
- Produces:
  - `struct TimelineInterval { QString id; int track; double start; double duration; };`
  - `struct TimelineTrackRef { int id; QString type; };`
  - `struct LaneResolve { int trackId; bool createdTrack; double start; };`
  - `bool timelineIntervalsOverlap(const TimelineInterval &a, const TimelineInterval &b, double eps = 1e-3)`
  - `LaneResolve resolveLane(const TimelineInterval &incoming, const QVector<TimelineInterval> &occupied, const QVector<TimelineTrackRef> &tracks, const QString &type, int preferredTrackId, int maxPerType, int nextTrackId)`
  - `void clampTrimToNeighbors(TimelineInterval *clip, const QVector<TimelineInterval> &occupied)` — muta `start`/`duration` para no solapar vecinos de la misma pista. No toca `track`.

- [ ] **Step 1: Write the failing test**

Crear `apps/linux-studio/tests/timeline_lane_test.cpp`:

```cpp
#include "ui/TimelineLane.h"

#include <cstdio>
#include <cmath>

static int g_fails = 0;

static void expectTrue(bool v, const char *msg) {
  if (v)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static void expectInt(int got, int want, const char *msg) {
  if (got == want)
    return;
  std::fprintf(stderr, "FAIL %s (got %d want %d)\n", msg, got, want);
  ++g_fails;
}

static void expectNear(double got, double want, const char *msg) {
  if (std::fabs(got - want) < 1e-9)
    return;
  std::fprintf(stderr, "FAIL %s (got %.4f want %.4f)\n", msg, got, want);
  ++g_fails;
}

static QVector<TimelineTrackRef> avTracks() {
  return {{0, QStringLiteral("video")}, {2, QStringLiteral("audio")}};
}

int main() {
  TimelineInterval a{QStringLiteral("a"), 0, 0.0, 10.0};
  TimelineInterval b{QStringLiteral("b"), 0, 5.0, 10.0};
  TimelineInterval c{QStringLiteral("c"), 0, 10.0, 5.0};
  expectTrue(timelineIntervalsOverlap(a, b), "5s overlap");
  expectTrue(!timelineIntervalsOverlap(a, c), "touching end==start is not overlap");

  QVector<TimelineInterval> occ{a};
  auto free = resolveLane(c, occ, avTracks(), QStringLiteral("video"), 0, 6, 3);
  expectInt(free.trackId, 0, "gap after a stays on track 0");
  expectTrue(!free.createdTrack, "no new track for gap");

  TimelineInterval drop{QStringLiteral("d"), 0, 2.0, 8.0};
  auto hit = resolveLane(drop, occ, avTracks(), QStringLiteral("video"), 0, 6, 3);
  expectInt(hit.trackId, 3, "overlap creates next video id");
  expectTrue(hit.createdTrack, "createdTrack");
  expectNear(hit.start, 2.0, "time unchanged when creating lane");

  TimelineInterval sameId{QStringLiteral("a"), 0, 2.0, 8.0};
  auto self = resolveLane(sameId, occ, avTracks(), QStringLiteral("video"), 0, 6, 3);
  expectInt(self.trackId, 0, "ignore self id when moving");
  expectTrue(!self.createdTrack, "moving self does not spawn");

  QVector<TimelineTrackRef> full = avTracks();
  for (int i = 0; i < 5; ++i)
    full.push_back({10 + i, QStringLiteral("video")});
  QVector<TimelineInterval> packed;
  for (const TimelineTrackRef &t : full) {
    if (t.type == QLatin1String("video"))
      packed.push_back({QStringLiteral("x%1").arg(t.id), t.id, 0.0, 20.0});
  }
  TimelineInterval overflow{QStringLiteral("z"), 0, 1.0, 5.0};
  auto mag = resolveLane(overflow, packed, full, QStringLiteral("video"), 0, 6, 99);
  expectTrue(!mag.createdTrack, "at cap do not create");
  expectInt(mag.trackId, 0, "stay on preferred");
  expectNear(mag.start, 20.0, "magnet after occupant on preferred");

  TimelineInterval trimMe{QStringLiteral("t"), 0, 0.0, 12.0};
  QVector<TimelineInterval> right{{QStringLiteral("n"), 0, 10.0, 4.0}};
  clampTrimToNeighbors(&trimMe, right);
  expectNear(trimMe.duration, 10.0, "trim-right clamped to neighbor");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok timeline_lane_test\n");
  return 0;
}
```

Añadir al final de `apps/linux-studio/CMakeLists.txt`:

```cmake
add_executable(timeline_lane_test
  tests/timeline_lane_test.cpp
)
target_include_directories(timeline_lane_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(timeline_lane_test PRIVATE Qt6::Core)
add_test(NAME timeline_lane_test COMMAND timeline_lane_test)
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/linux-studio
cmake --build build-debug --target timeline_lane_test
./build-debug/timeline_lane_test
```

Expected: compile error `ui/TimelineLane.h: No such file or directory`.

- [ ] **Step 3: Write minimal implementation**

Crear `apps/linux-studio/src/ui/TimelineLane.h`:

```cpp
#pragma once

#include <QString>
#include <QVector>
#include <QtGlobal>

struct TimelineInterval {
  QString id;
  int track = 0;
  double start = 0;
  double duration = 1;
};

struct TimelineTrackRef {
  int id = 0;
  QString type = QStringLiteral("video");
};

struct LaneResolve {
  int trackId = 0;
  bool createdTrack = false;
  double start = 0;
};

inline bool timelineIntervalsOverlap(const TimelineInterval &a, const TimelineInterval &b,
                                     double eps = 1e-3) {
  if (a.track != b.track)
    return false;
  const double a1 = a.start + a.duration;
  const double b1 = b.start + b.duration;
  return a.start + eps < b1 && b.start + eps < a1;
}

inline int countTracksOfType(const QVector<TimelineTrackRef> &tracks, const QString &type) {
  int n = 0;
  for (const TimelineTrackRef &t : tracks) {
    if (t.type == type)
      ++n;
  }
  return n;
}

inline bool trackFreeFor(const TimelineInterval &incoming, const QVector<TimelineInterval> &occupied,
                         int trackId) {
  TimelineInterval probe = incoming;
  probe.track = trackId;
  for (const TimelineInterval &o : occupied) {
    if (!incoming.id.isEmpty() && o.id == incoming.id)
      continue;
    if (timelineIntervalsOverlap(probe, o))
      return false;
  }
  return true;
}

inline double magnetStartOnTrack(const TimelineInterval &incoming,
                                 const QVector<TimelineInterval> &occupied, int trackId) {
  double magnet = incoming.start;
  for (const TimelineInterval &o : occupied) {
    if (!incoming.id.isEmpty() && o.id == incoming.id)
      continue;
    if (o.track != trackId)
      continue;
    TimelineInterval probe = incoming;
    probe.track = trackId;
    probe.start = magnet;
    if (timelineIntervalsOverlap(probe, o))
      magnet = qMax(magnet, o.start + o.duration);
  }
  return magnet;
}

inline LaneResolve resolveLane(const TimelineInterval &incoming,
                               const QVector<TimelineInterval> &occupied,
                               const QVector<TimelineTrackRef> &tracks, const QString &type,
                               int preferredTrackId, int maxPerType, int nextTrackId) {
  LaneResolve r;
  r.start = incoming.start;
  r.trackId = preferredTrackId;
  if (trackFreeFor(incoming, occupied, preferredTrackId))
    return r;
  for (const TimelineTrackRef &t : tracks) {
    if (t.type != type || t.id == preferredTrackId)
      continue;
    if (trackFreeFor(incoming, occupied, t.id)) {
      r.trackId = t.id;
      return r;
    }
  }
  if (countTracksOfType(tracks, type) < maxPerType) {
    r.trackId = nextTrackId;
    r.createdTrack = true;
    return r;
  }
  r.trackId = preferredTrackId;
  r.start = magnetStartOnTrack(incoming, occupied, preferredTrackId);
  return r;
}

inline void clampTrimToNeighbors(TimelineInterval *clip, const QVector<TimelineInterval> &occupied) {
  if (!clip)
    return;
  const double end = clip->start + clip->duration;
  for (const TimelineInterval &o : occupied) {
    if (o.id == clip->id || o.track != clip->track)
      continue;
    const double oEnd = o.start + o.duration;
    if (oEnd <= clip->start + 1e-3 && oEnd > clip->start - clip->duration)
      clip->start = qMax(clip->start, oEnd);
    if (o.start >= clip->start - 1e-3 && o.start < end)
      clip->duration = qMin(clip->duration, qMax(0.05, o.start - clip->start));
  }
}
```

El clamp de trim-left en el snippet de arriba es deliberadamente simple: solo recorta `duration` contra el vecino a la derecha (cubre el test). En Task 2 se usará así: al terminar TrimRight/TrimLeft, construir `TimelineInterval` del clip, llamar `clampTrimToNeighbors`, escribir `start`/`duration` de vuelta (y el par vinculado).

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/linux-studio
cmake --build build-debug --target timeline_lane_test
./build-debug/timeline_lane_test
```

Expected: `ok timeline_lane_test`

- [ ] **Step 5: Commit**

```bash
git add apps/linux-studio/src/ui/TimelineLane.h \
        apps/linux-studio/tests/timeline_lane_test.cpp \
        apps/linux-studio/CMakeLists.txt
git commit -m "$(cat <<'EOF'
feat(linux-studio): resolver pista sin solape en header testeable

EOF
)"
```

---

### Task 2: Aplicar resolveLane en move, drop y add

**Files:**
- Modify: `apps/linux-studio/src/ui/TimelineWidget.h`
- Modify: `apps/linux-studio/src/ui/TimelineWidget.cpp`
- Modify: `apps/linux-studio/src/ui/MainWindow.cpp` (`addPathToTimeline`)

**Interfaces:**
- Consumes: `resolveLane`, `clampTrimToNeighbors`, `TimelineInterval` de Task 1
- Produces:
  - `void TimelineWidget::applyLaneResolve(const QString &clipId, int preferredTrack, double start)` — muta clip (+ linked) y puede `addTrack`
  - Helpers privados: `QVector<TimelineInterval> intervalsExcept(const QString &id) const`, `QVector<TimelineTrackRef> trackRefs() const`

- [ ] **Step 1: Add helpers on TimelineWidget**

En `TimelineWidget.h`, incluir `"ui/TimelineLane.h"` y declarar:

```cpp
  void applyLaneResolve(const QString &clipId, int preferredTrack, double start);

private:
  QVector<TimelineInterval> intervalsExcept(const QString &id) const;
  QVector<TimelineTrackRef> trackRefs() const;
```

En `TimelineWidget.cpp`:

```cpp
QVector<TimelineInterval> TimelineWidget::intervalsExcept(const QString &id) const {
  QVector<TimelineInterval> out;
  for (const TimelineClip &c : m_clips) {
    if (c.id == id)
      continue;
    out.push_back({c.id, c.track, c.start, c.duration});
  }
  return out;
}

QVector<TimelineTrackRef> TimelineWidget::trackRefs() const {
  QVector<TimelineTrackRef> out;
  for (const TimelineTrack &t : m_tracks)
    out.push_back({t.id, t.type});
  return out;
}

void TimelineWidget::applyLaneResolve(const QString &clipId, int preferredTrack, double start) {
  TimelineClip *clip = nullptr;
  for (TimelineClip &c : m_clips) {
    if (c.id == clipId)
      clip = &c;
  }
  if (!clip)
    return;
  const QString ty = trackType(preferredTrack >= 0 ? preferredTrack : clip->track);
  TimelineInterval incoming{clip->id, clip->track, start, clip->duration};
  const LaneResolve r = resolveLane(incoming, intervalsExcept(clip->id), trackRefs(), ty,
                                    preferredTrack >= 0 ? preferredTrack : clip->track,
                                    kMaxTracksPerType, nextTrackId());
  if (r.createdTrack)
    addTrack(ty);
  clip->track = r.trackId;
  clip->start = r.start;
  if (clip->linkedId.isEmpty())
    return;
  for (TimelineClip &o : m_clips) {
    if (o.id != clip->linkedId)
      continue;
    TimelineInterval ain{o.id, o.track, r.start, o.duration};
    const LaneResolve ar = resolveLane(ain, intervalsExcept(o.id), trackRefs(), trackType(o.track),
                                       o.track, kMaxTracksPerType, nextTrackId());
    if (ar.createdTrack)
      addTrack(trackType(o.track));
    o.track = ar.trackId;
    o.start = ar.start;
    break;
  }
}
```

Cuidado: `addTrack` ya hace `pushUndo`. `applyLaneResolve` se llama **después** de un `pushUndo` de move/drop, así que `addTrack` no debe volver a pushear. Cambiar `addTrack` para aceptar un flag o extraer `addTrackNoUndo` usado internamente:

```cpp
void TimelineWidget::addTrack(const QString &type) { addTrackInternal(type, true); }

void TimelineWidget::addTrackInternal(const QString &type, bool undo) {
  if (type != QLatin1String("video") && type != QLatin1String("audio"))
    return;
  if (trackCountOfType(type) >= kMaxTracksPerType)
    return;
  if (undo)
    pushUndo();
  TimelineTrack t;
  t.id = nextTrackId();
  t.type = type;
  QVector<TimelineTrack> next = m_tracks;
  next.push_back(t);
  setTracks(next);
  emit tracksChanged();
}
```

`applyLaneResolve` llama `addTrackInternal(ty, false)`.

- [ ] **Step 2: ClipMove — resolver al soltar, no en cada pixel**

En `mouseMoveEvent` (ClipMove): **dejar** el preview visual en la pista bajo el cursor (comportamiento actual), para que el usuario vea dónde apunta.

En `mouseReleaseEvent`, si `m_dragMode == ClipMove` y hay `m_dragId`:

```cpp
  if (m_dragMode == DragMode::ClipMove && !m_dragId.isEmpty()) {
    int preferred = -1;
    double start = 0;
    for (const TimelineClip &c : m_clips) {
      if (c.id == m_dragId) {
        preferred = c.track;
        start = c.start;
        break;
      }
    }
    applyLaneResolve(m_dragId, preferred, start);
  }
```

Hacer esto **antes** de limpiar `m_dragMode` / `m_dragId`.

- [ ] **Step 3: Trim — clamp, no pista nueva**

Al final de TrimLeft / TrimRight (en `mouseReleaseEvent`, mismo bloque `emitClips`), para el clip recortado y su linked:

```cpp
  TimelineInterval iv{c.id, c.track, c.start, c.duration};
  clampTrimToNeighbors(&iv, intervalsExcept(c.id));
  c.start = iv.start;
  c.duration = iv.duration;
```

- [ ] **Step 4: addPathToTimeline — no empujar a una pista ocupada**

En `MainWindow::addPathToTimeline`, **después** de construir `c` (y el audio vinculado si `linkAv`), en vez de `clips.push_back` ciego:

1. `m_timeline->setClips` con los clips existentes.
2. Empujar el vídeo, `applyLaneResolve(vidId, dest, c.start)`.
3. Si hay audio vinculado, `applyLaneResolve(audId, 2, c.start)` — `applyLaneResolve` ya resuelve el linked si se llama sobre el vídeo con `linkedId` set **antes** de pushear ambos.

Orden concreto:

```cpp
  auto clips = m_timeline->clips();
  // ... construir c y audio con linkedId cruzado ...
  clips.push_back(c);
  if (linkAv)
    clips.push_back(audio);
  m_timeline->setClips(clips);
  m_timeline->applyLaneResolve(c.id, dest, c.start);
```

`applyLaneResolve` del vídeo ya mueve el audio vinculado.

Drop desde biblioteca ya pasa `track` vía `assetDropped` → este mismo `addPathToTimeline`. No hace falta otro hook en `dropEvent`.

«Añadir en el cabezal» usa el mismo `addPathToTimeline` con `startTime = playhead`. Cubierto.

- [ ] **Step 5: Build + test**

```bash
cd apps/linux-studio
cmake --build build-debug --target timeline_lane_test video-studio
./build-debug/timeline_lane_test
```

Expected: `ok timeline_lane_test` y el binario enlaza.

Manual: dos `video*.mp4` en pista Vídeo, arrastrar el segundo encima del primero → aparece **Vídeo 2** con el clip movido; el primero no se mueve. Soltar de la biblioteca encima de un clip → misma regla. Recortar hacia un vecino → se para en el borde.

- [ ] **Step 6: Commit**

```bash
git add apps/linux-studio/src/ui/TimelineWidget.h \
        apps/linux-studio/src/ui/TimelineWidget.cpp \
        apps/linux-studio/src/ui/MainWindow.cpp
git commit -m "$(cat <<'EOF'
feat(linux-studio): al solapar, crear pista en vez de apilar clips

EOF
)"
```

---

### Task 3: Cache async de filmstrip y peaks (sin pintar aún)

**Files:**
- Create: `apps/linux-studio/src/ui/TimelineMediaCache.h`
- Create: `apps/linux-studio/src/ui/TimelineMediaCache.cpp`
- Modify: `apps/linux-studio/CMakeLists.txt` (añadir los dos archivos a `video-studio`)

**Interfaces:**
- Consumes: FFmpeg en PATH (`FFMPEG_PATH` si está set, si no `ffmpeg`)
- Produces:
  - `class TimelineMediaCache : public QObject`
  - `void requestFilmstrip(const QString &path, double sourceIn, double duration, int tileCount)`
  - `void requestWaveform(const QString &path)`
  - `QVector<QPixmap> filmstrip(const QString &path, double sourceIn, double duration) const` — vacío si no listo
  - `QVector<qint8> waveformPeaks(const QString &path) const` — vacío si no listo; pares min/max -127..127, ~100 buckets/s de media, tope 60 000 pares
  - `void mediaReady()` — signal para `TimelineWidget::update()`
  - Disco: `QStandardPaths::AppDataLocation` + `/filmstrips/<sha1(path)>/` y `/waveforms/<sha1(path)>.peaks`

- [ ] **Step 1: Header**

`TimelineMediaCache.h`:

```cpp
#pragma once

#include <QHash>
#include <QObject>
#include <QPixmap>
#include <QQueue>
#include <QString>
#include <QThread>
#include <QVector>

class TimelineMediaCache : public QObject {
  Q_OBJECT
public:
  explicit TimelineMediaCache(QObject *parent = nullptr);
  ~TimelineMediaCache() override;

  void requestFilmstrip(const QString &path, double sourceIn, double duration, int tileCount);
  void requestWaveform(const QString &path);
  QVector<QPixmap> filmstrip(const QString &path, double sourceIn, double duration) const;
  QVector<qint8> waveformPeaks(const QString &path) const;

signals:
  void mediaReady();

private:
  struct FilmJob {
    QString path;
    double sourceIn = 0;
    double duration = 1;
    int tileCount = 1;
  };
  struct WaveJob {
    QString path;
  };

  static QString ffmpegBin();
  static QString cacheRoot();
  static QString pathKey(const QString &path);
  QString filmKey(const QString &path, double sourceIn, double duration) const;
  void pump();
  void runFilm(const FilmJob &job);
  void runWave(const WaveJob &job);

  QThread m_thread;
  QQueue<FilmJob> m_films;
  QQueue<WaveJob> m_waves;
  QHash<QString, QVector<QPixmap>> m_filmMem;
  QHash<QString, QVector<qint8>> m_waveMem;
  bool m_busy = false;
};
```

El worker corre **en `m_thread`**: mover el objeto a ese hilo y usar `QMetaObject::invokeMethod(this, ...)` desde el UI para encolar. `runFilm`/`runWave` usan `QProcess` (blocking en el worker está bien). Al terminar, copiar resultado a `m_filmMem`/`m_waveMem` con un queued connection de vuelta al hilo UI y `emit mediaReady()`.

- [ ] **Step 2: Filmstrip ffmpeg**

Un tile por fotograma. `tileW = 80`, altura `clipBodyH-2` (58). Comando por tile (N pequeño, típ. `ceil(clipWidth/80)`, cap 24):

```
ffmpeg -hide_banner -loglevel error -ss {sourceIn + i * duration / tileCount} -i {path}
  -frames:v 1 -vf scale=80:58:force_original_aspect_ratio=increase,crop=80:58
  -q:v 5 {cache}/f_{sourceIn}_{duration}_{i}.jpg
```

Si el JPEG ya existe, no lanzar ffmpeg. Cargar `QPixmap` en memoria.

Preferir `path` tal cual (proxy si el clip ya apunta al proxy). No bloquear el UI: `QProcess::waitForFinished(15000)` solo en el worker.

- [ ] **Step 3: Waveform ffmpeg**

```
ffmpeg -hide_banner -loglevel error -i {path} -vn -ac 1 -filter:a aresample=200 -f f32le pipe:1
```

Leer stdout en bloques, reducir a buckets: `bucketCount = min(60000, max(64, int(mediaSeconds * 100)))`. Por bucket guardar `min` y `max` como `qint8` (`qBound(-127, int(v * 127), 127)`). Escribir `{cache}/waveforms/{key}.peaks` como blob binario (int32 count + bytes). Si el archivo existe, cargarlo y no relanzar ffmpeg.

Si ffmpeg falla (sin audio), dejar peaks vacío; el paint cae al bloque verde.

- [ ] **Step 4: Wire CMake**

Añadir `src/ui/TimelineMediaCache.cpp` y `src/ui/TimelineMediaCache.h` a `add_executable(video-studio ...)`.

- [ ] **Step 5: Build**

```bash
cd apps/linux-studio
cmake --build build-debug --target video-studio
```

Expected: compile OK. Aún no se ve nada en la timeline.

- [ ] **Step 6: Commit**

```bash
git add apps/linux-studio/src/ui/TimelineMediaCache.cpp \
        apps/linux-studio/src/ui/TimelineMediaCache.h \
        apps/linux-studio/CMakeLists.txt
git commit -m "$(cat <<'EOF'
feat(linux-studio): cache async de filmstrip y picos de audio

EOF
)"
```

---

### Task 4: Pintar filmstrip en clips de vídeo

**Files:**
- Modify: `apps/linux-studio/src/ui/TimelineWidget.h` — `TimelineMediaCache *m_media = nullptr;`
- Modify: `apps/linux-studio/src/ui/TimelineWidget.cpp` — ctor, `paintEvent`, `setClips`
- Modify: `apps/linux-studio/src/ui/Theme.h` — `constexpr int filmstripTileW = 80;`

**Interfaces:**
- Consumes: `TimelineMediaCache::requestFilmstrip` / `filmstrip`
- Produces: clips de vídeo rellenos de teselas; el label se pinta encima con sombra

- [ ] **Step 1: Poseer el cache en TimelineWidget**

En el ctor:

```cpp
  m_media = new TimelineMediaCache(this);
  connect(m_media, &TimelineMediaCache::mediaReady, this, qOverload<>(&QWidget::update));
```

En `setClips` y al final de `paintEvent` (solo clips visibles), pedir trabajo:

```cpp
  const int tiles = qBound(1, (w + vs::theme::filmstripTileW - 1) / vs::theme::filmstripTileW, 24);
  m_media->requestFilmstrip(c.path, c.sourceIn, c.duration, tiles);
```

No pedir en cada frame si ya hay job: `requestFilmstrip` debe no-op si la clave (`path|sourceIn|duration|tiles`) ya está en vuelo o en cache.

- [ ] **Step 2: Reemplazar el blit de un solo thumb**

Sustituir en `paintEvent` el bloque:

```cpp
    if (ty == QLatin1String("video")) {
      const QPixmap thumb = m_thumbs.value(c.path);
      if (!thumb.isNull() && w > 24)
        p.drawPixmap(QRect(x + 1, y + 1, qMin(w - 2, thumb.width()), h - 2), thumb);
    }
```

por:

```cpp
    if (ty == QLatin1String("video") && w > 24) {
      const QVector<QPixmap> tiles = m_media->filmstrip(c.path, c.sourceIn, c.duration);
      if (!tiles.isEmpty()) {
        const int tw = vs::theme::filmstripTileW;
        for (int i = 0; i < tiles.size(); ++i) {
          const int tx = x + 1 + i * tw;
          if (tx >= x + w - 1)
            break;
          const int dw = qMin(tw, x + w - 1 - tx);
          p.drawPixmap(QRect(tx, y + 1, dw, h - 2), tiles[i],
                       QRect(0, 0, dw, tiles[i].height()));
        }
      } else {
        const QPixmap thumb = m_thumbs.value(c.path);
        if (!thumb.isNull())
          p.drawPixmap(QRect(x + 1, y + 1, qMin(w - 2, thumb.width()), h - 2), thumb);
      }
    }
```

El label: rellenar un rect oscuro semitransparente detrás del texto (`QColor(0,0,0,140)`, altura ~16 px abajo o arriba del clip) para que se lea sobre el filmstrip.

Mantener `setClipThumb` / `m_thumbs` como placeholder hasta que llegue el filmstrip.

- [ ] **Step 3: Build + manual**

```bash
cd apps/linux-studio
cmake --build build-debug --target video-studio
```

Manual: clip de ~10 s a ~40 pps → varias teselas distintas a lo largo del bloque, no un solo JPEG a la izquierda. Zoom in/out pide otro `tileCount`; cache en disco evita re-ffmpeg si `sourceIn/duration` coinciden.

- [ ] **Step 4: Commit**

```bash
git add apps/linux-studio/src/ui/TimelineWidget.h \
        apps/linux-studio/src/ui/TimelineWidget.cpp \
        apps/linux-studio/src/ui/Theme.h
git commit -m "$(cat <<'EOF'
feat(linux-studio): filmstrip de fotogramas en clips de vídeo

EOF
)"
```

---

### Task 5: Pintar waveform en clips de audio

**Files:**
- Modify: `apps/linux-studio/src/ui/TimelineWidget.cpp` (`paintEvent`)
- Modify: `apps/linux-studio/src/ui/Theme.h` — color de la curva: reutilizar `audio()` (`#2dd4a0`)

**Interfaces:**
- Consumes: `requestWaveform` / `waveformPeaks`
- Produces: barras min/max en el rect del clip de audio, mapeadas a `sourceIn..sourceIn+duration`

- [ ] **Step 1: Request + paint**

En el mismo bucle de clips visibles, si `ty != video`:

```cpp
  m_media->requestWaveform(c.path);
```

Pintar **después** del fill `audioSoft()`:

```cpp
    if (ty != QLatin1String("video") && w > 8) {
      const QVector<qint8> pk = m_media->waveformPeaks(c.path);
      if (pk.size() >= 4) {
        const int pairs = pk.size() / 2;
        const double mediaDur = c.mediaDuration > 0.05 ? c.mediaDuration : c.duration;
        const int i0 = qBound(0, int(c.sourceIn / mediaDur * pairs), pairs - 1);
        const int i1 = qBound(i0 + 1, int((c.sourceIn + c.duration) / mediaDur * pairs), pairs);
        p.setPen(QPen(vs::theme::audio(), 1));
        const int mid = y + h / 2;
        const int amp = qMax(2, h / 2 - 4);
        for (int xpx = x + 1; xpx < x + w - 1; ++xpx) {
          const double u = double(xpx - x) / double(w);
          const int idx = i0 + int(u * (i1 - i0));
          const int lo = pk[idx * 2];
          const int hi = pk[idx * 2 + 1];
          const int y0 = mid - hi * amp / 127;
          const int y1 = mid - lo * amp / 127;
          p.drawLine(xpx, y0, xpx, y1);
        }
      }
    }
```

Si `w` es grande, este bucle es O(width). Width de un clip visible cabe en el SLA. No muestrear por encima de `w`.

Label de audio: misma sombra que el vídeo.

- [ ] **Step 2: Build + verify tests**

```bash
cd apps/linux-studio
cmake --build build-debug --target timeline_lane_test timeline_span_test video-studio
./build-debug/timeline_lane_test
./build-debug/timeline_span_test
```

Expected: `ok timeline_lane_test` y `ok timeline_span_test`.

Manual: pista Audio muestra curva (silencio ≈ línea, habla ≈ lóbulos). Trim izquierdo desplaza la ventana de picos (`sourceIn`). Sin audio en el archivo → bloque verde, sin crash.

- [ ] **Step 3: Commit**

```bash
git add apps/linux-studio/src/ui/TimelineWidget.cpp \
        apps/linux-studio/src/ui/Theme.h
git commit -m "$(cat <<'EOF'
feat(linux-studio): curva de amplitud en clips de audio

EOF
)"
```

---

### Task 6: Honestidad UX + verificación

**Files:**
- Modify: `docs/stack/ux-honesty.md` sección Timeline

- [ ] **Step 1: Documentar la regla**

Sustituir el párrafo «Dos filas visibles…» por:

- Una pista = un carril. Dos clips de la misma pista no pueden solaparse en tiempo.
- Soltar o mover encima de un ocupante crea una pista nueva del mismo tipo (tope 6). Si no cabe, el clip se magnetiza al final del ocupante. El ocupante no se mueve.
- Trim se para en el vecino; no crea pistas.
- Vídeo extra en export = overlay sobre concat de pista 0. Audio extra = mix. La vista previa sigue siendo **un** archivo mpv (clip bajo el cabezal), no la pila.
- Clips de vídeo: filmstrip de fotogramas (ffmpeg async). Audio: waveform de picos. Placeholder de catálogo hasta que llega la cache.

- [ ] **Step 2: Verificación final**

```bash
cd apps/linux-studio
cmake --build build-debug
ctest --test-dir build-debug --output-on-failure
```

Expected: `timeline_lane_test` y `timeline_span_test` PASS (el resto de tests existentes también).

Checklist manual:

1. Arrastrar clip B encima de A en Vídeo → nace Vídeo 2 con B; A intacto.
2. Drop desde Proyecto encima de un clip → misma regla.
3. Mover B a un hueco de la pista de A → se queda en esa pista.
4. Recortar A hacia B → se detiene en el borde de B.
5. Filmstrip rellena el bloque de vídeo (no un solo thumb).
6. Audio muestra curva; trim mueve la ventana.
7. Preview no cambia: un archivo. Export pista 0 concat; Vídeo 2 overlay.

- [ ] **Step 3: Commit**

```bash
git add docs/stack/ux-honesty.md
git commit -m "$(cat <<'EOF'
docs: regla de pistas sin solape y media en la timeline

EOF
)"
```

---

## Fuera de alcance

- Preview de secuencia / compositor en mpv.
- Cambiar el grafo de export (concat, overlay, mix ya existen).
- Waveform estilo DAW con zoom de samples, meters VU, o edición de volumen por clip.
- Miniaturas animadas / hover-scrub del clip.
- Más de 6 pistas por tipo.
