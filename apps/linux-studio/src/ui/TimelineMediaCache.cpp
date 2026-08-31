#include "TimelineMediaCache.h"
#include "LruOrder.h"
#include "TimelineMediaKeys.h"

#include <QByteArray>
#include <QCoreApplication>
#include <QCryptographicHash>
#include <QDataStream>
#include <QDateTime>
#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QFileInfo>
#include <QHash>
#include <QImage>
#include <QMetaObject>
#include <QPixmap>
#include <QPointer>
#include <QProcess>
#include <QSaveFile>
#include <QStandardPaths>
#include <QtEndian>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstring>
#include <functional>
#include <signal.h>
#include <sys/types.h>

struct TimelineProcessControl {
  std::atomic<qint64> runningPid{0};
};

namespace {
constexpr int kMaxBuckets = 60000;
constexpr int kMaxFilmCacheKeys = 32;
/// File-wide peak arrays (one key per source path), not viewport windows.
constexpr int kMaxWaveCacheKeys = 32;
constexpr qint64 kFailedRetryCooldownMs = 4000;

bool runProcess(const std::shared_ptr<TimelineProcessControl> &control, const QString &program,
                const QStringList &arguments, qint64 timeoutMs,
                const std::function<void(const QByteArray &)> &consumeOutput = {},
                QByteArray *stderrOut = nullptr) {
  QProcess process;
  process.setProcessChannelMode(QProcess::SeparateChannels);
  QObject::connect(&process, &QProcess::stateChanged, &process,
                   [control](QProcess::ProcessState state) {
                     if (state == QProcess::NotRunning)
                       control->runningPid.store(0, std::memory_order_release);
                   });

  bool interrupted = QThread::currentThread()->isInterruptionRequested();
  if (!interrupted)
    process.start(program, arguments);

  bool started = !interrupted && process.waitForStarted(5000);
  if (started)
    control->runningPid.store(process.processId(), std::memory_order_release);
  QByteArray stderrAcc;
  QElapsedTimer timer;
  timer.start();
  while (started && process.state() != QProcess::NotRunning) {
    process.waitForReadyRead(50);
    const QByteArray output = process.readAllStandardOutput();
    if (consumeOutput && !output.isEmpty())
      consumeOutput(output);
    stderrAcc += process.readAllStandardError();

    if (QThread::currentThread()->isInterruptionRequested() || timer.elapsed() >= timeoutMs) {
      interrupted = true;
      process.kill();
      process.waitForFinished(100);
      break;
    }
  }

  const QByteArray output = process.readAllStandardOutput();
  if (consumeOutput && !output.isEmpty())
    consumeOutput(output);
  stderrAcc += process.readAllStandardError();
  if (stderrOut)
    *stderrOut = stderrAcc;
  const bool succeeded = started && !interrupted && process.exitStatus() == QProcess::NormalExit &&
                         process.exitCode() == 0;
  control->runningPid.store(0, std::memory_order_release);
  return succeeded;
}

/// Sprite horizontal con teselas de 80 px. El recuento sale de la duración, no del zoom.
QString filmstripSpritePath(const QString &root, const QString &pathHash, double sourceIn,
                            double duration, int tileCount) {
  const QString directory = QDir(root).filePath(QStringLiteral("filmstrips/%1").arg(pathHash));
  return QDir(directory).filePath(QStringLiteral("strip_%1_%2_%3.jpg")
                                      .arg(vs::timeline::timeMs(sourceIn))
                                      .arg(vs::timeline::timeMs(duration))
                                      .arg(tileCount));
}

void logFfmpegFailure(const char *kind, const QString &path, const QByteArray &stderrBytes) {
  const QString err = QString::fromUtf8(stderrBytes.trimmed().left(400));
  if (err.isEmpty())
    qWarning("TimelineMediaCache %s failed path=%s", kind, qUtf8Printable(path));
  else
    qWarning("TimelineMediaCache %s failed path=%s: %s", kind, qUtf8Printable(path),
             qUtf8Printable(err));
}

QVector<QImage> loadFilmstripSprite(const QString &sprite, int tileCount) {
  QVector<QImage> tiles = vs::timeline::sliceFilmstripSprite(sprite, tileCount);
  if (tiles.isEmpty() && QFile::exists(sprite))
    tiles = vs::timeline::sliceFilmstripSprite(sprite, 1);
  return tiles;
}

/// JPEG → QPixmap only on the GUI thread (QImage decode is fine anywhere; QPixmap is not).
QVector<QPixmap> pixmapsFromSprite(const QString &sprite, int tileCount) {
  QVector<QPixmap> pixmaps;
  if (sprite.isEmpty())
    return pixmaps;
  const QVector<QImage> tiles = loadFilmstripSprite(sprite, tileCount);
  pixmaps.reserve(tiles.size());
  for (const QImage &image : tiles) {
    if (image.isNull())
      continue;
    QPixmap px = QPixmap::fromImage(image);
    if (!px.isNull())
      pixmaps.push_back(std::move(px));
  }
  return pixmaps;
}

QString generateSingleFrameFallback(const QString &path, double sourceIn, const QString &program,
                                    const QString &sprite,
                                    const std::shared_ptr<TimelineProcessControl> &control) {
  QFile::remove(sprite);
  const QStringList arguments{
      QStringLiteral("-hide_banner"),
      QStringLiteral("-loglevel"),
      QStringLiteral("error"),
      QStringLiteral("-ss"),
      QString::number(qMax(0.0, sourceIn), 'f', 3),
      QStringLiteral("-i"),
      path,
      QStringLiteral("-frames:v"),
      QStringLiteral("1"),
      QStringLiteral("-vf"),
      QStringLiteral("scale=%1:%2:force_original_aspect_ratio=increase,crop=%1:%2")
          .arg(vs::timeline::kFilmstripTileW)
          .arg(vs::timeline::kFilmstripTileH),
      QStringLiteral("-q:v"),
      QStringLiteral("5"),
      QStringLiteral("-y"),
      sprite,
  };
  QByteArray err;
  if (!runProcess(control, program, arguments, 15000, {}, &err) || QFileInfo(sprite).size() < 32) {
    QFile::remove(sprite);
    logFfmpegFailure("filmstrip-fallback", path, err);
    return {};
  }
  return sprite;
}

QString generateFilmstripBySeeks(const QString &path, double sourceIn, double duration,
                                 int tileCount, const QString &program, const QString &sprite,
                                 const std::shared_ptr<TimelineProcessControl> &control) {
  const QVector<double> times = vs::timeline::filmstripSeekTimes(sourceIn, duration, tileCount);
  if (times.isEmpty())
    return {};
  QFile::remove(sprite);
  QStringList arguments{QStringLiteral("-hide_banner"), QStringLiteral("-loglevel"),
                        QStringLiteral("error")};
  for (double t : times) {
    arguments << QStringLiteral("-ss") << QString::number(qMax(0.0, t), 'f', 3)
              << QStringLiteral("-t") << QStringLiteral("0.5") << QStringLiteral("-i") << path;
  }
  QString filter;
  if (times.size() == 1) {
    filter = QStringLiteral("[0:v:0]scale=%1:%2:force_original_aspect_ratio=increase,"
                            "crop=%1:%2,setsar=1[out]")
                 .arg(vs::timeline::kFilmstripTileW)
                 .arg(vs::timeline::kFilmstripTileH);
  } else {
    for (int i = 0; i < times.size(); ++i) {
      filter += QStringLiteral("[%1:v:0]scale=%2:%3:force_original_aspect_ratio=increase,"
                               "crop=%2:%3,setsar=1[v%1];")
                    .arg(i)
                    .arg(vs::timeline::kFilmstripTileW)
                    .arg(vs::timeline::kFilmstripTileH);
    }
    for (int i = 0; i < times.size(); ++i)
      filter += QStringLiteral("[v%1]").arg(i);
    filter += QStringLiteral("hstack=inputs=%1[out]").arg(times.size());
  }
  arguments << QStringLiteral("-filter_complex") << filter << QStringLiteral("-map")
            << QStringLiteral("[out]") << QStringLiteral("-frames:v") << QStringLiteral("1")
            << QStringLiteral("-an") << QStringLiteral("-q:v") << QStringLiteral("5")
            << QStringLiteral("-y") << sprite;
  const qint64 timeout = qMax<qint64>(15000LL, static_cast<qint64>(times.size()) * 1500LL);
  QByteArray err;
  if (!runProcess(control, program, arguments, timeout, {}, &err) ||
      QFileInfo(sprite).size() < 32) {
    logFfmpegFailure("filmstrip-seeks", path, err);
    return {};
  }
  return sprite;
}

QString generateFilmstrip(const QString &path, double sourceIn, double duration,
                          const QString &program, const QString &root, const QString &pathHash,
                          const std::shared_ptr<TimelineProcessControl> &control) {
  const int tileCount = vs::timeline::filmstripTileCount(duration);
  if (vs::timeline::timeMs(duration) <= 10)
    return {};

  const QString sprite = filmstripSpritePath(root, pathHash, sourceIn, duration, tileCount);
  if (!QDir().mkpath(QFileInfo(sprite).absolutePath()))
    return {};

  if (QFileInfo(sprite).size() >= 32)
    return sprite;

  if (vs::timeline::filmstripShouldSeek(duration, tileCount)) {
    const QString sought =
        generateFilmstripBySeeks(path, sourceIn, duration, tileCount, program, sprite, control);
    if (!sought.isEmpty())
      return sought;
    return generateSingleFrameFallback(path, sourceIn, program, sprite, control);
  }

  const double fps = tileCount / qMax(0.05, duration);
  const double window = duration + 0.5 / fps;
  const QStringList arguments{
      QStringLiteral("-hide_banner"),
      QStringLiteral("-loglevel"),
      QStringLiteral("error"),
      QStringLiteral("-ss"),
      QString::number(qMax(0.0, sourceIn), 'f', 3),
      QStringLiteral("-t"),
      QString::number(window, 'f', 3),
      QStringLiteral("-i"),
      path,
      QStringLiteral("-vf"),
      QStringLiteral("fps=%1,scale=%2:%3:force_original_aspect_ratio=increase,"
                     "crop=%2:%3,tile=%4x1")
          .arg(QString::number(fps, 'f', 6))
          .arg(vs::timeline::kFilmstripTileW)
          .arg(vs::timeline::kFilmstripTileH)
          .arg(tileCount),
      QStringLiteral("-frames:v"),
      QStringLiteral("1"),
      QStringLiteral("-q:v"),
      QStringLiteral("5"),
      QStringLiteral("-y"),
      sprite,
  };
  const qint64 timeout = qMax<qint64>(15000LL, static_cast<qint64>(tileCount) * 2000LL);
  QByteArray err;
  if (!runProcess(control, program, arguments, timeout, {}, &err) ||
      QFileInfo(sprite).size() < 32) {
    logFfmpegFailure("filmstrip", path, err);
    return generateSingleFrameFallback(path, sourceIn, program, sprite, control);
  }
  return sprite;
}

QVector<qint8> loadPeaks(const QString &path) {
  QFile file(path);
  if (!file.open(QIODevice::ReadOnly))
    return {};

  QDataStream stream(&file);
  qint32 bucketCount = 0;
  stream >> bucketCount;
  if (stream.status() != QDataStream::Ok || bucketCount < 0 || bucketCount > kMaxBuckets)
    return {};

  const QByteArray bytes = file.read(static_cast<qint64>(bucketCount) * 2);
  if (bytes.size() != bucketCount * 2 || !file.atEnd())
    return {};

  QVector<qint8> peaks;
  peaks.reserve(bytes.size());
  for (char byte : bytes)
    peaks.push_back(static_cast<qint8>(byte));
  vs::timeline::normalizeWavePeaks(&peaks);
  return peaks;
}

void savePeaks(const QString &path, const QVector<qint8> &peaks) {
  QSaveFile file(path);
  if (!file.open(QIODevice::WriteOnly))
    return;

  QDataStream stream(&file);
  stream << static_cast<qint32>(peaks.size() / 2);
  if (!peaks.isEmpty())
    stream.writeRawData(reinterpret_cast<const char *>(peaks.constData()), peaks.size());
  if (stream.status() == QDataStream::Ok)
    file.commit();
}

struct PeakBucket {
  float minimum = 0;
  float maximum = 0;
};

class IncrementalPeaks {
public:
  void consume(const QByteArray &chunk) {
    QByteArray bytes = m_remainder;
    bytes.append(chunk);
    const qsizetype completeBytes = bytes.size() - (bytes.size() % sizeof(float));
    for (qsizetype offset = 0; offset < completeBytes; offset += sizeof(float)) {
      const auto *data = reinterpret_cast<const uchar *>(bytes.constData() + offset);
      const quint32 bits = qFromLittleEndian<quint32>(data);
      float sample = 0;
      std::memcpy(&sample, &bits, sizeof(sample));
      addSample(std::isfinite(sample) ? sample : 0.0F);
    }
    m_remainder = bytes.mid(completeBytes);
  }

  QVector<qint8> finish() {
    if (m_currentSamples > 0) {
      if (m_buckets.size() >= kMaxBuckets)
        compact();
      m_buckets.push_back(PeakBucket{m_currentMinimum, m_currentMaximum});
      m_currentSamples = 0;
    }
    if (m_buckets.isEmpty())
      return {};

    const int outputCount = std::max(64, static_cast<int>(m_buckets.size()));
    QVector<qint8> peaks;
    peaks.reserve(outputCount * 2);
    for (int i = 0; i < outputCount; ++i) {
      const qsizetype index = std::min(
          m_buckets.size() - 1,
          static_cast<qsizetype>((static_cast<qint64>(i) * m_buckets.size()) / outputCount));
      const PeakBucket &bucket = m_buckets.at(index);
      peaks.push_back(
          static_cast<qint8>(qBound(-127, static_cast<int>(bucket.minimum * 127.0F), 127)));
      peaks.push_back(
          static_cast<qint8>(qBound(-127, static_cast<int>(bucket.maximum * 127.0F), 127)));
    }
    vs::timeline::normalizeWavePeaks(&peaks);
    return peaks;
  }

private:
  void addSample(float sample) {
    if (m_currentSamples == 0) {
      if (m_buckets.size() >= kMaxBuckets)
        compact();
      m_currentMinimum = sample;
      m_currentMaximum = sample;
    } else {
      m_currentMinimum = std::min(m_currentMinimum, sample);
      m_currentMaximum = std::max(m_currentMaximum, sample);
    }

    if (++m_currentSamples == m_samplesPerBucket) {
      m_buckets.push_back(PeakBucket{m_currentMinimum, m_currentMaximum});
      m_currentSamples = 0;
    }
  }

  void compact() {
    QVector<PeakBucket> compacted;
    compacted.reserve((m_buckets.size() + 1) / 2);
    for (qsizetype i = 0; i < m_buckets.size(); i += 2) {
      PeakBucket bucket = m_buckets.at(i);
      if (i + 1 < m_buckets.size()) {
        bucket.minimum = std::min(bucket.minimum, m_buckets.at(i + 1).minimum);
        bucket.maximum = std::max(bucket.maximum, m_buckets.at(i + 1).maximum);
      }
      compacted.push_back(bucket);
    }
    m_buckets = std::move(compacted);
    m_samplesPerBucket *= 2;
  }

  QByteArray m_remainder;
  QVector<PeakBucket> m_buckets;
  int m_samplesPerBucket = vs::timeline::waveSamplesPerBucket();
  int m_currentSamples = 0;
  float m_currentMinimum = 0;
  float m_currentMaximum = 0;
};

QVector<qint8> generateWaveform(const QString &path, const QString &program,
                                const QString &outputPath, qint64 timeoutMs, double sourceIn,
                                double duration,
                                const std::shared_ptr<TimelineProcessControl> &control) {
  if (QFile::exists(outputPath)) {
    QVector<qint8> cached = loadPeaks(outputPath);
    if (!cached.isEmpty())
      return cached;
    QFile::remove(outputPath);
  }

  QStringList arguments{QStringLiteral("-hide_banner"), QStringLiteral("-loglevel"),
                        QStringLiteral("error")};
  if (duration > 0.05) {
    arguments << QStringLiteral("-ss") << QString::number(qMax(0.0, sourceIn), 'f', 3)
              << QStringLiteral("-t") << QString::number(duration, 'f', 3);
  }
  arguments << QStringLiteral("-i") << path << QStringLiteral("-vn") << QStringLiteral("-ac")
            << QStringLiteral("1") << QStringLiteral("-filter:a")
            << QStringLiteral("aresample=%1").arg(vs::timeline::kWaveSampleRate)
            << QStringLiteral("-f") << QStringLiteral("f32le") << QStringLiteral("pipe:1");
  IncrementalPeaks accumulator;
  QByteArray err;
  if (!runProcess(
          control, program, arguments, timeoutMs,
          [&accumulator](const QByteArray &chunk) { accumulator.consume(chunk); }, &err)) {
    logFfmpegFailure("waveform", path, err);
    return {};
  }

  QVector<qint8> peaks = accumulator.finish();
  if (!peaks.isEmpty())
    savePeaks(outputPath, peaks);
  return peaks;
}
} // namespace

TimelineMediaCache::TimelineMediaCache(QObject *parent)
    : QObject(parent), m_worker(new QObject),
      m_processControl(std::make_shared<TimelineProcessControl>()) {
  m_worker->moveToThread(&m_thread);
  connect(&m_thread, &QThread::finished, m_worker, &QObject::deleteLater);
  m_thread.start();
}

TimelineMediaCache::~TimelineMediaCache() {
  m_thread.requestInterruption();
  const qint64 runningPid = m_processControl->runningPid.load(std::memory_order_acquire);
  if (runningPid > 0)
    ::kill(static_cast<pid_t>(runningPid), SIGKILL);
  m_thread.quit();
  m_thread.wait();
  m_worker = nullptr;
}

void TimelineMediaCache::requestFilmstrip(const QString &path, double sourceIn, double duration) {
  if (path.isEmpty() || duration <= 0.01)
    return;

  FilmJob job{path, sourceIn, duration};
  const QString key = filmKey(path, sourceIn, duration);
  const qint64 nowMs = QDateTime::currentMSecsSinceEpoch();
  if (m_failedFilms.contains(key)) {
    const qint64 failedAt = m_failedFilmAtMs.value(key, 0);
    if (failedAt > 0 && nowMs - failedAt < kFailedRetryCooldownMs)
      return;
    m_failedFilms.remove(key);
    m_failedFilmAtMs.remove(key);
  }
  if (m_filmMem.contains(key) || m_pendingFilms.contains(key))
    return;

  // Disk load + ffmpeg run on the worker thread (never block the UI / paint).
  m_pendingFilms.insert(key);
  m_films.enqueue(std::move(job));
  pump();
}

void TimelineMediaCache::requestWaveform(const QString &path, double sourceIn, double duration) {
  if (path.isEmpty())
    return;

  const QString key = waveMemKey(path, sourceIn, duration);
  const qint64 nowMs = QDateTime::currentMSecsSinceEpoch();
  if (m_failedWaves.contains(key)) {
    const qint64 failedAt = m_failedWaveAtMs.value(key, 0);
    if (failedAt > 0 && nowMs - failedAt < kFailedRetryCooldownMs)
      return;
    m_failedWaves.remove(key);
    m_failedWaveAtMs.remove(key);
  }
  if (m_waveMem.contains(key) || m_pendingWaves.contains(key))
    return;

  m_pendingWaves.insert(key);
  m_waves.enqueue(WaveJob{path, sourceIn, duration, 0});
  pump();
}

QVector<QPixmap> TimelineMediaCache::filmstrip(const QString &path, double sourceIn,
                                               double duration) const {
  return m_filmMem.value(filmKey(path, sourceIn, duration));
}

QVector<qint8> TimelineMediaCache::waveformPeaks(const QString &path, double sourceIn,
                                                 double duration) const {
  return m_waveMem.value(waveMemKey(path, sourceIn, duration));
}

WaveformStatus TimelineMediaCache::waveformStatus(const QString &path, double sourceIn,
                                                  double duration) const {
  const QString key = waveMemKey(path, sourceIn, duration);
  if (m_waveMem.contains(key) && !m_waveMem.value(key).isEmpty())
    return WaveformStatus::Ready;
  if (m_failedWaves.contains(key))
    return WaveformStatus::Failed;
  if (m_pendingWaves.contains(key))
    return WaveformStatus::Pending;
  return WaveformStatus::Missing;
}

void TimelineMediaCache::seedFilmstrip(const QString &path, double sourceIn, double duration,
                                       QVector<QPixmap> tiles) {
  insertFilmstripCache(filmKey(path, sourceIn, duration), std::move(tiles));
}

void TimelineMediaCache::seedWaveform(const QString &path, QVector<qint8> peaks) {
  const QString key = waveMemKey(path, 0, 0);
  m_failedWaves.remove(key);
  m_failedWaveAtMs.remove(key);
  insertWaveformCache(key, std::move(peaks));
}

void TimelineMediaCache::markWaveformFailed(const QString &path) {
  const QString key = waveMemKey(path, 0, 0);
  m_waveMem.remove(key);
  m_failedWaves.insert(key);
  m_failedWaveAtMs.insert(key, QDateTime::currentMSecsSinceEpoch());
}

void TimelineMediaCache::invalidatePath(const QString &path) {
  if (path.isEmpty())
    return;

  const QString pathPrefix = path + QLatin1Char('|');
  const QString wavePrefix = pathKey(path);

  QStringList filmKeys;
  for (auto it = m_filmMem.constBegin(); it != m_filmMem.constEnd(); ++it) {
    if (it.key().startsWith(pathPrefix))
      filmKeys.append(it.key());
  }
  for (const QString &key : filmKeys) {
    m_filmMem.remove(key);
    m_failedFilms.remove(key);
    m_failedFilmAtMs.remove(key);
    m_pendingFilms.remove(key);
  }

  QStringList waveKeys;
  for (auto it = m_waveMem.constBegin(); it != m_waveMem.constEnd(); ++it) {
    if (it.key() == wavePrefix || it.key().startsWith(wavePrefix + QLatin1Char('|')))
      waveKeys.append(it.key());
  }
  for (const QString &key : waveKeys) {
    m_waveMem.remove(key);
    m_waveInsertionOrder.removeAll(key);
  }
  QStringList failedWaveKeys;
  for (const QString &key : m_failedWaves) {
    if (key == wavePrefix || key.startsWith(wavePrefix + QLatin1Char('|')))
      failedWaveKeys.append(key);
  }
  for (const QString &key : failedWaveKeys) {
    m_failedWaves.remove(key);
    m_failedWaveAtMs.remove(key);
  }
  QStringList pendingWaveKeys;
  for (const QString &key : m_pendingWaves) {
    if (key == wavePrefix || key.startsWith(wavePrefix + QLatin1Char('|')))
      pendingWaveKeys.append(key);
  }
  for (const QString &key : pendingWaveKeys)
    m_pendingWaves.remove(key);

  QQueue<FilmJob> keptFilms;
  while (!m_films.isEmpty()) {
    const FilmJob job = m_films.dequeue();
    if (job.path != path)
      keptFilms.enqueue(job);
  }
  m_films = std::move(keptFilms);

  QQueue<WaveJob> keptWaves;
  while (!m_waves.isEmpty()) {
    const WaveJob job = m_waves.dequeue();
    if (job.path != path)
      keptWaves.enqueue(job);
  }
  m_waves = std::move(keptWaves);
}

void TimelineMediaCache::invalidateFilmstrip(const QString &path, double sourceIn,
                                             double duration) {
  if (path.isEmpty())
    return;
  const QString key = filmKey(path, sourceIn, duration);
  m_filmMem.remove(key);
  m_failedFilms.remove(key);
  m_failedFilmAtMs.remove(key);
  m_pendingFilms.remove(key);
}

QString TimelineMediaCache::ffmpegBin() {
  const QString configured = qEnvironmentVariable("FFMPEG_PATH");
  return configured.isEmpty() ? QStringLiteral("ffmpeg") : configured;
}

QString TimelineMediaCache::cacheRoot() {
  return QStandardPaths::writableLocation(QStandardPaths::AppDataLocation);
}

QString TimelineMediaCache::pathKey(const QString &path) {
  // `waveformPeaks` llama aquí desde `paintEvent`, una vez por clip de audio y
  // por repintado, así que el SHA-1 se pagaba en cada frame del scroll. El
  // resultado solo depende de la ruta, y los hilos de trabajo también entran
  // aquí: `thread_local` evita el mutex sin compartir estado.
  thread_local QHash<QString, QString> memo;
  auto it = memo.constFind(path);
  if (it != memo.constEnd())
    return it.value();
  const QString key = QString::fromLatin1(
      QCryptographicHash::hash(path.toUtf8(), QCryptographicHash::Sha1).toHex());
  // Un proyecto no llega a mil rutas distintas; si pasa, se vacía y se rehace
  // antes que crecer sin límite en una sesión larga.
  if (memo.size() > 1024)
    memo.clear();
  memo.insert(path, key);
  return key;
}

QString TimelineMediaCache::filmKey(const QString &path, double sourceIn, double duration) {
  return vs::timeline::filmBaseKey(path, sourceIn, duration);
}

QString TimelineMediaCache::waveMemKey(const QString &path, double sourceIn, double duration) {
  const QString base = pathKey(path);
  // UI always requests duration=0 (one peak file per source). Windowed keys are
  // leftover disk files and tests; they must not be the paint lookup.
  if (duration <= 0.05)
    return base;
  return QStringLiteral("%1|%2|%3")
      .arg(base)
      .arg(vs::timeline::timeMs(sourceIn))
      .arg(vs::timeline::timeMs(duration));
}

void TimelineMediaCache::insertFilmstripCache(const QString &key, QVector<QPixmap> &&pixmaps) {
  QVector<QPixmap> kept;
  kept.reserve(pixmaps.size());
  for (QPixmap &px : pixmaps) {
    if (!px.isNull())
      kept.push_back(std::move(px));
  }
  if (kept.isEmpty())
    return;
  m_filmMem.insert(key, std::move(kept));
  vs::lruRecordKey(m_filmInsertionOrder, key);
  while (m_filmMem.size() > kMaxFilmCacheKeys && !m_filmInsertionOrder.isEmpty()) {
    const QString oldest = m_filmInsertionOrder.dequeue();
    m_filmMem.remove(oldest);
  }
}

void TimelineMediaCache::insertWaveformCache(const QString &key, QVector<qint8> &&peaks) {
  if (peaks.isEmpty())
    return;
  m_waveMem.insert(key, std::move(peaks));
  vs::lruRecordKey(m_waveInsertionOrder, key);
  while (m_waveMem.size() > kMaxWaveCacheKeys && !m_waveInsertionOrder.isEmpty()) {
    const QString oldest = m_waveInsertionOrder.dequeue();
    m_waveMem.remove(oldest);
  }
}

qint64 TimelineMediaCache::probeDurationMs(const QString &path) {
  if (path.isEmpty())
    return 15000;
  QProcess proc;
  const QString ffprobe = qEnvironmentVariable("FFPROBE_PATH", QStringLiteral("ffprobe"));
  proc.start(ffprobe,
             {QStringLiteral("-v"), QStringLiteral("error"), QStringLiteral("-show_entries"),
              QStringLiteral("format=duration"), QStringLiteral("-of"),
              QStringLiteral("default=noprint_wrappers=1:nokey=1"), path});
  if (!proc.waitForStarted(1200) || !proc.waitForFinished(3000) ||
      proc.exitStatus() != QProcess::NormalExit || proc.exitCode() != 0) {
    return 15000;
  }
  bool ok = false;
  const double durationSec =
      QString::fromUtf8(proc.readAllStandardOutput()).trimmed().toDouble(&ok);
  if (!ok || durationSec <= 0.0)
    return 15000;
  return qBound<qint64>(15000LL, static_cast<qint64>(durationSec * 500.0), 120000LL);
}

void TimelineMediaCache::pump() {
  if (m_busy)
    return;
  const bool haveFilm = !m_films.isEmpty();
  const bool haveWave = !m_waves.isEmpty();
  if (!haveFilm && !haveWave)
    return;

  const bool takeWave = haveWave && !haveFilm;
  m_busy = true;
  const std::shared_ptr<TimelineProcessControl> control = m_processControl;
  const QPointer<TimelineMediaCache> ui(this);

  if (takeWave) {
    const WaveJob job = m_waves.dequeue();
    QMetaObject::invokeMethod(
        m_worker,
        [ui, job, control] {
          const QString key = waveMemKey(job.path, job.sourceIn, job.duration);
          const QString program = ffmpegBin();
          const QString directory = QDir(cacheRoot()).filePath(QStringLiteral("waveforms"));
          QVector<qint8> peaks;
          if (QDir().mkpath(directory)) {
            QString fileName =
                key + QStringLiteral(".p%1.peaks").arg(vs::timeline::kWavePeaksVersion);
            fileName.replace(QLatin1Char('|'), QLatin1Char('_'));
            const QString outputPath = QDir(directory).filePath(fileName);
            if (QFile::exists(outputPath)) {
              peaks = loadPeaks(outputPath);
              if (peaks.isEmpty())
                QFile::remove(outputPath);
            }
            if (peaks.isEmpty()) {
              qint64 timeoutMs = job.timeoutMs;
              if (timeoutMs <= 0) {
                const qint64 probed = job.duration > 0.05 ? 0 : probeDurationMs(job.path);
                timeoutMs = vs::timeline::waveformTimeoutMs(QFileInfo(job.path).size(), probed,
                                                            job.duration);
              }
              peaks = generateWaveform(job.path, program, outputPath, timeoutMs, job.sourceIn,
                                       job.duration, control);
            }
          }
          // Do not inspect QPointer on the worker: it is not thread-safe and a false
          // null skips this callback, leaving m_busy set and starving the queue.
          QMetaObject::invokeMethod(
              qApp,
              [ui, key, peaks = std::move(peaks)]() mutable {
                if (!ui)
                  return;
                if (!peaks.isEmpty())
                  ui->insertWaveformCache(key, std::move(peaks));
                else {
                  ui->m_failedWaves.insert(key);
                  ui->m_failedWaveAtMs.insert(key, QDateTime::currentMSecsSinceEpoch());
                }
                ui->m_pendingWaves.remove(key);
                ui->m_busy = false;
                if (!ui->m_failedWaves.contains(key))
                  emit ui->mediaReady();
                ui->pump();
              },
              Qt::QueuedConnection);
        },
        Qt::QueuedConnection);
    return;
  }

  const FilmJob job = m_films.dequeue();
  QMetaObject::invokeMethod(
      m_worker,
      [ui, job, control] {
        const QString key = filmKey(job.path, job.sourceIn, job.duration);
        const int tileCount = vs::timeline::filmstripTileCount(job.duration);
        const QString sprite = generateFilmstrip(job.path, job.sourceIn, job.duration, ffmpegBin(),
                                                 cacheRoot(), pathKey(job.path), control);
        QMetaObject::invokeMethod(
            qApp,
            [ui, key, sprite, tileCount]() {
              if (!ui)
                return;
              QVector<QPixmap> pixmaps;
              if (!sprite.isEmpty()) {
                pixmaps = pixmapsFromSprite(sprite, tileCount);
                if (pixmaps.isEmpty())
                  QFile::remove(sprite);
              }
              if (!pixmaps.isEmpty())
                ui->insertFilmstripCache(key, std::move(pixmaps));
              else {
                ui->m_failedFilms.insert(key);
                ui->m_failedFilmAtMs.insert(key, QDateTime::currentMSecsSinceEpoch());
              }
              ui->m_pendingFilms.remove(key);
              ui->m_busy = false;
              if (!ui->m_failedFilms.contains(key))
                emit ui->mediaReady();
              ui->pump();
            },
            Qt::QueuedConnection);
      },
      Qt::QueuedConnection);
}
