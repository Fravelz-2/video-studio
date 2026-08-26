#include "TimelineMediaCache.h"
#include "LruOrder.h"

#include <QByteArray>
#include <QCryptographicHash>
#include <QDataStream>
#include <QDateTime>
#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QImage>
#include <QMetaObject>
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
constexpr int kTileWidth = 80;
constexpr int kTileHeight = 58;
constexpr int kWaveSampleRate = 200;
constexpr int kMaxBuckets = 60000;
constexpr int kMaxFilmCacheKeys = 32;
constexpr int kMaxWaveCacheKeys = 32;
constexpr qint64 kFailedRetryCooldownMs = 4000;

QString numberKey(double value) {
  return QString::number(value, 'g', 17);
}

double normalizeTime(double value) {
  return std::round(value * 1000.0) / 1000.0;
}

bool runProcess(const std::shared_ptr<TimelineProcessControl> &control,
                const QString &program,
                const QStringList &arguments,
                qint64 timeoutMs,
                const std::function<void(const QByteArray &)> &consumeOutput = {}) {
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
  QElapsedTimer timer;
  timer.start();
  while (started && process.state() != QProcess::NotRunning) {
    process.waitForReadyRead(50);
    const QByteArray output = process.readAllStandardOutput();
    if (consumeOutput && !output.isEmpty())
      consumeOutput(output);
    process.readAllStandardError();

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
  process.readAllStandardError();
  const bool succeeded = started && !interrupted &&
                         process.exitStatus() == QProcess::NormalExit && process.exitCode() == 0;
  control->runningPid.store(0, std::memory_order_release);
  return succeeded;
}

/// Sprite horizontal con los `tileCount` fotogramas del clip, en un solo archivo.
QString filmstripSpritePath(const QString &root, const QString &pathHash, double sourceIn,
                            double duration, int tileCount) {
  const QString directory = QDir(root).filePath(QStringLiteral("filmstrips/%1").arg(pathHash));
  return QDir(directory).filePath(QStringLiteral("strip_%1_%2_%3.jpg")
                                      .arg(numberKey(normalizeTime(sourceIn)),
                                           numberKey(normalizeTime(duration)))
                                      .arg(tileCount));
}

QVector<QImage> sliceFilmstripSprite(const QString &spritePath, int tileCount) {
  const QImage sprite(spritePath);
  if (sprite.isNull() || sprite.height() <= 0)
    return {};
  const int columns = qMin(tileCount, sprite.width() / kTileWidth);
  if (columns <= 0)
    return {};
  QVector<QImage> tiles;
  tiles.reserve(columns);
  for (int i = 0; i < columns; ++i)
    tiles.push_back(sprite.copy(QRect(i * kTileWidth, 0, kTileWidth, sprite.height())));
  return tiles;
}

QVector<QImage> generateFilmstrip(const QString &path,
                                  double sourceIn,
                                  double duration,
                                  int tileCount,
                                  const QString &program,
                                  const QString &root,
                                  const QString &pathHash,
                                  const std::shared_ptr<TimelineProcessControl> &control) {
  const double normalizedSourceIn = normalizeTime(sourceIn);
  const double normalizedDuration = normalizeTime(duration);
  if (tileCount <= 0 || normalizedDuration <= 0.01)
    return {};

  const QString sprite =
      filmstripSpritePath(root, pathHash, sourceIn, duration, tileCount);
  if (!QDir().mkpath(QFileInfo(sprite).absolutePath()))
    return {};

  if (!QFile::exists(sprite)) {
    // Una sola pasada por clip. Antes era una invocación de ffmpeg por tile
    // (hasta 24) y con `-ss` detrás de `-i`, o sea decodificando desde el
    // principio para cada una.
    const double fps = tileCount / normalizedDuration;
    // Medio fotograma de margen para que `tile` no rellene la última celda en negro.
    const double window = normalizedDuration + 0.5 / fps;
    const QStringList arguments{
        QStringLiteral("-hide_banner"),
        QStringLiteral("-loglevel"),
        QStringLiteral("error"),
        QStringLiteral("-ss"),
        numberKey(normalizedSourceIn),
        QStringLiteral("-t"),
        numberKey(window),
        QStringLiteral("-i"),
        path,
        QStringLiteral("-vf"),
        QStringLiteral("fps=%1,scale=%2:%3:force_original_aspect_ratio=increase,"
                       "crop=%2:%3,tile=%4x1")
            .arg(QString::number(fps, 'f', 6))
            .arg(kTileWidth)
            .arg(kTileHeight)
            .arg(tileCount),
        QStringLiteral("-frames:v"),
        QStringLiteral("1"),
        QStringLiteral("-q:v"),
        QStringLiteral("5"),
        QStringLiteral("-y"),
        sprite,
    };
    const qint64 timeout = qMax<qint64>(15000LL, static_cast<qint64>(tileCount) * 2000LL);
    if (!runProcess(control, program, arguments, timeout)) {
      QFile::remove(sprite);
      return {};
    }
  }

  return sliceFilmstripSprite(sprite, tileCount);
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
  int m_samplesPerBucket = kWaveSampleRate / 100;
  int m_currentSamples = 0;
  float m_currentMinimum = 0;
  float m_currentMaximum = 0;
};

QVector<qint8> generateWaveform(const QString &path,
                                const QString &program,
                                const QString &outputPath,
                                qint64 timeoutMs,
                                const std::shared_ptr<TimelineProcessControl> &control) {
  if (QFile::exists(outputPath)) {
    QVector<qint8> cached = loadPeaks(outputPath);
    if (!cached.isEmpty())
      return cached;
    QFile::remove(outputPath);
  }

  const QStringList arguments{
      QStringLiteral("-hide_banner"),
      QStringLiteral("-loglevel"),
      QStringLiteral("error"),
      QStringLiteral("-i"),
      path,
      QStringLiteral("-vn"),
      QStringLiteral("-ac"),
      QStringLiteral("1"),
      QStringLiteral("-filter:a"),
      QStringLiteral("aresample=200"),
      QStringLiteral("-f"),
      QStringLiteral("f32le"),
      QStringLiteral("pipe:1"),
  };
  IncrementalPeaks accumulator;
  if (!runProcess(control, program, arguments, timeoutMs,
                  [&accumulator](const QByteArray &chunk) { accumulator.consume(chunk); }))
    return {};

  QVector<qint8> peaks = accumulator.finish();
  if (!peaks.isEmpty())
    savePeaks(outputPath, peaks);
  return peaks;
}
} // namespace

TimelineMediaCache::TimelineMediaCache(QObject *parent)
    : QObject(parent),
      m_worker(new QObject),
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

void TimelineMediaCache::requestFilmstrip(const QString &path,
                                          double sourceIn,
                                          double duration,
                                          int tileCount) {
  if (path.isEmpty() || duration <= 0 || tileCount <= 0)
    return;

  FilmJob job{path, sourceIn, duration, std::min(tileCount, 24)};
  const QString baseKey = filmBaseKey(path, sourceIn, duration);
  const QString key = filmKey(path, sourceIn, duration, job.tileCount);
  m_lastFilmTileCount.insert(baseKey, job.tileCount);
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

void TimelineMediaCache::requestWaveform(const QString &path) {
  if (path.isEmpty())
    return;

  const QString key = pathKey(path);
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
  m_waves.enqueue(WaveJob{path, 0});
  pump();
}

QVector<QPixmap> TimelineMediaCache::filmstrip(const QString &path,
                                               double sourceIn,
                                               double duration) const {
  const QString baseKey = filmBaseKey(path, sourceIn, duration);
  const int requestedTileCount = m_lastFilmTileCount.value(baseKey);
  if (requestedTileCount > 0) {
    const QString requestedKey = filmKey(path, sourceIn, duration, requestedTileCount);
    if (m_filmMem.contains(requestedKey))
      return m_filmMem.value(requestedKey);
  }

  for (int tileCount = 24; tileCount > 0; --tileCount) {
    const QString key = filmKey(path, sourceIn, duration, tileCount);
    if (m_filmMem.contains(key))
      return m_filmMem.value(key);
  }
  return {};
}

QVector<qint8> TimelineMediaCache::waveformPeaks(const QString &path) const {
  return m_waveMem.value(pathKey(path));
}

void TimelineMediaCache::invalidatePath(const QString &path) {
  if (path.isEmpty())
    return;

  const QString pathPrefix = path + QLatin1Char('|');
  const QString waveKey = pathKey(path);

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

  QStringList baseKeys;
  for (auto it = m_lastFilmTileCount.constBegin(); it != m_lastFilmTileCount.constEnd(); ++it) {
    if (it.key().startsWith(pathPrefix))
      baseKeys.append(it.key());
  }
  for (const QString &key : baseKeys)
    m_lastFilmTileCount.remove(key);

  m_waveMem.remove(waveKey);
  m_waveInsertionOrder.removeAll(waveKey);
  m_failedWaves.remove(waveKey);
  m_failedWaveAtMs.remove(waveKey);
  m_pendingWaves.remove(waveKey);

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

void TimelineMediaCache::invalidateFilmstrip(const QString &path,
                                           double sourceIn,
                                           double duration) {
  if (path.isEmpty())
    return;
  const QString baseKey = filmBaseKey(path, sourceIn, duration);
  for (int tileCount = 1; tileCount <= 24; ++tileCount) {
    const QString key = filmKey(path, sourceIn, duration, tileCount);
    m_filmMem.remove(key);
    m_failedFilms.remove(key);
    m_failedFilmAtMs.remove(key);
    m_pendingFilms.remove(key);
  }
  m_lastFilmTileCount.remove(baseKey);
}

QString TimelineMediaCache::ffmpegBin() {
  const QString configured = qEnvironmentVariable("FFMPEG_PATH");
  return configured.isEmpty() ? QStringLiteral("ffmpeg") : configured;
}

QString TimelineMediaCache::cacheRoot() {
  return QStandardPaths::writableLocation(QStandardPaths::AppDataLocation);
}

QString TimelineMediaCache::pathKey(const QString &path) {
  return QString::fromLatin1(
      QCryptographicHash::hash(path.toUtf8(), QCryptographicHash::Sha1).toHex());
}

QString TimelineMediaCache::filmBaseKey(const QString &path, double sourceIn, double duration) {
  return QStringLiteral("%1|%2|%3")
      .arg(path, numberKey(normalizeTime(sourceIn)), numberKey(normalizeTime(duration)));
}

QString TimelineMediaCache::filmKey(const QString &path,
                                    double sourceIn,
                                    double duration,
                                    int tileCount) {
  return QStringLiteral("%1|%2").arg(filmBaseKey(path, sourceIn, duration)).arg(tileCount);
}

void TimelineMediaCache::insertFilmstripCache(const QString &key, QVector<QPixmap> &&pixmaps) {
  if (pixmaps.isEmpty())
    return;
  m_filmMem.insert(key, std::move(pixmaps));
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
             {QStringLiteral("-v"),
              QStringLiteral("error"),
              QStringLiteral("-show_entries"),
              QStringLiteral("format=duration"),
              QStringLiteral("-of"),
              QStringLiteral("default=noprint_wrappers=1:nokey=1"),
              path});
  if (!proc.waitForStarted(1200) || !proc.waitForFinished(3000) ||
      proc.exitStatus() != QProcess::NormalExit || proc.exitCode() != 0) {
    return 15000;
  }
  bool ok = false;
  const double durationSec = QString::fromUtf8(proc.readAllStandardOutput()).trimmed().toDouble(&ok);
  if (!ok || durationSec <= 0.0)
    return 15000;
  return qBound<qint64>(15000LL, static_cast<qint64>(durationSec * 500.0), 120000LL);
}

bool TimelineMediaCache::tryLoadFilmstripFromDisk(const QString &path,
                                                  double sourceIn,
                                                  double duration,
                                                  int tileCount) {
  if (path.isEmpty() || tileCount <= 0)
    return false;
  const QString key = filmKey(path, sourceIn, duration, tileCount);
  if (m_filmMem.contains(key))
    return true;
  const QString sprite =
      filmstripSpritePath(cacheRoot(), pathKey(path), sourceIn, duration, tileCount);
  const QVector<QImage> tiles = sliceFilmstripSprite(sprite, tileCount);
  if (tiles.isEmpty())
    return false;
  QVector<QPixmap> pixmaps;
  pixmaps.reserve(tiles.size());
  for (const QImage &tile : tiles)
    pixmaps.push_back(QPixmap::fromImage(tile));
  insertFilmstripCache(key, std::move(pixmaps));
  return m_filmMem.contains(key);
}

bool TimelineMediaCache::tryLoadWaveformFromDisk(const QString &path) {
  if (path.isEmpty())
    return false;
  const QString key = pathKey(path);
  if (m_waveMem.contains(key))
    return true;
  const QString fp =
      QDir(cacheRoot()).filePath(QStringLiteral("waveforms/%1.peaks").arg(key));
  QVector<qint8> peaks = loadPeaks(fp);
  if (peaks.isEmpty())
    return false;
  insertWaveformCache(key, std::move(peaks));
  return true;
}

void TimelineMediaCache::pump() {
  if (m_busy)
    return;
  if (!m_films.isEmpty()) {
    m_busy = true;
    const FilmJob job = m_films.dequeue();
    const std::shared_ptr<TimelineProcessControl> control = m_processControl;
    const QPointer<TimelineMediaCache> self(this);
    QMetaObject::invokeMethod(
        m_worker,
        [self, job, control] {
          const QString key = filmKey(job.path, job.sourceIn, job.duration, job.tileCount);
          const QString program = ffmpegBin();
          const QString root = cacheRoot();
          const QString pathHash = pathKey(job.path);
          QVector<QImage> images = generateFilmstrip(
              job.path, job.sourceIn, job.duration, job.tileCount, program, root, pathHash, control);
          if (!self)
            return;
          QMetaObject::invokeMethod(
              self,
              [self, key, images = std::move(images)]() mutable {
                if (!self)
                  return;
                QVector<QPixmap> pixmaps;
                pixmaps.reserve(images.size());
                for (const QImage &image : images)
                  pixmaps.push_back(QPixmap::fromImage(image));
                if (!pixmaps.isEmpty()) {
                  self->insertFilmstripCache(key, std::move(pixmaps));
                } else {
                  self->m_failedFilms.insert(key);
                  self->m_failedFilmAtMs.insert(key, QDateTime::currentMSecsSinceEpoch());
                }
                self->m_pendingFilms.remove(key);
                self->m_busy = false;
                if (!self->m_failedFilms.contains(key))
                  emit self->mediaReady();
                self->pump();
              },
              Qt::QueuedConnection);
        },
        Qt::QueuedConnection);
  } else if (!m_waves.isEmpty()) {
    m_busy = true;
    const WaveJob job = m_waves.dequeue();
    const std::shared_ptr<TimelineProcessControl> control = m_processControl;
    const QPointer<TimelineMediaCache> self(this);
    QMetaObject::invokeMethod(
        m_worker,
        [self, job, control] {
          const QString key = pathKey(job.path);
          const QString program = ffmpegBin();
          const QString directory = QDir(cacheRoot()).filePath(QStringLiteral("waveforms"));
          QVector<qint8> peaks;
          if (QDir().mkpath(directory)) {
            const QString outputPath =
                QDir(directory).filePath(key + QStringLiteral(".peaks"));
            // Prefer disk cache; otherwise probe duration on this worker thread.
            if (QFile::exists(outputPath)) {
              peaks = loadPeaks(outputPath);
              if (peaks.isEmpty())
                QFile::remove(outputPath);
            }
            if (peaks.isEmpty()) {
              qint64 timeoutMs = job.timeoutMs;
              if (timeoutMs <= 0)
                timeoutMs = probeDurationMs(job.path);
              peaks = generateWaveform(job.path, program, outputPath, timeoutMs, control);
            }
          }
          if (!self)
            return;
          QMetaObject::invokeMethod(
              self,
              [self, key, peaks = std::move(peaks)]() mutable {
                if (!self)
                  return;
                if (!peaks.isEmpty())
                  self->insertWaveformCache(key, std::move(peaks));
                else {
                  self->m_failedWaves.insert(key);
                  self->m_failedWaveAtMs.insert(key, QDateTime::currentMSecsSinceEpoch());
                }
                self->m_pendingWaves.remove(key);
                self->m_busy = false;
                if (!self->m_failedWaves.contains(key))
                  emit self->mediaReady();
                self->pump();
              },
              Qt::QueuedConnection);
        },
        Qt::QueuedConnection);
  }
}
