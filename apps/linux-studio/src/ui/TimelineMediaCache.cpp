#include "TimelineMediaCache.h"

#include <QByteArray>
#include <QCryptographicHash>
#include <QDataStream>
#include <QDir>
#include <QFile>
#include <QImage>
#include <QMetaObject>
#include <QPointer>
#include <QProcess>
#include <QSaveFile>
#include <QStandardPaths>
#include <QtEndian>

#include <algorithm>
#include <cmath>
#include <cstring>

namespace {
constexpr int kTileWidth = 80;
constexpr int kTileHeight = 58;
constexpr int kWaveSampleRate = 200;
constexpr int kMaxBuckets = 60000;

QString numberKey(double value) {
  return QString::number(value, 'g', 17);
}

bool runProcess(const QString &program, const QStringList &arguments, QByteArray *standardOutput = nullptr) {
  QProcess process;
  process.setProcessChannelMode(QProcess::SeparateChannels);
  process.start(program, arguments);
  if (!process.waitForStarted(5000))
    return false;
  if (!process.waitForFinished(15000)) {
    process.kill();
    process.waitForFinished(2000);
    return false;
  }
  if (standardOutput)
    *standardOutput = process.readAllStandardOutput();
  return process.exitStatus() == QProcess::NormalExit && process.exitCode() == 0;
}

QVector<QImage> generateFilmstrip(const QString &path,
                                  double sourceIn,
                                  double duration,
                                  int tileCount,
                                  const QString &program,
                                  const QString &root,
                                  const QString &pathHash) {
  const QString directory = QDir(root).filePath(QStringLiteral("filmstrips/%1").arg(pathHash));
  if (!QDir().mkpath(directory))
    return {};

  QVector<QImage> images;
  images.reserve(tileCount);
  const QString sourceKey = numberKey(sourceIn);
  const QString durationKey = numberKey(duration);

  for (int i = 0; i < tileCount; ++i) {
    const QString output = QDir(directory).filePath(
        QStringLiteral("f_%1_%2_%3.jpg").arg(sourceKey, durationKey).arg(i));
    if (!QFile::exists(output)) {
      const double timestamp = sourceIn + (i * duration / tileCount);
      const QStringList arguments{
          QStringLiteral("-hide_banner"),
          QStringLiteral("-loglevel"),
          QStringLiteral("error"),
          QStringLiteral("-ss"),
          numberKey(timestamp),
          QStringLiteral("-i"),
          path,
          QStringLiteral("-frames:v"),
          QStringLiteral("1"),
          QStringLiteral("-vf"),
          QStringLiteral("scale=80:58:force_original_aspect_ratio=increase,crop=80:58"),
          QStringLiteral("-q:v"),
          QStringLiteral("5"),
          output,
      };
      if (!runProcess(program, arguments)) {
        QFile::remove(output);
        return {};
      }
    }

    QImage image(output);
    if (image.isNull())
      return {};
    images.push_back(std::move(image));
  }
  return images;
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

QVector<float> decodeFloatSamples(const QByteArray &bytes) {
  const qsizetype sampleCount = bytes.size() / static_cast<qsizetype>(sizeof(float));
  QVector<float> samples;
  samples.reserve(sampleCount);
  for (qsizetype i = 0; i < sampleCount; ++i) {
    const auto *data = reinterpret_cast<const uchar *>(bytes.constData() + i * sizeof(float));
    const quint32 bits = qFromLittleEndian<quint32>(data);
    float sample = 0;
    std::memcpy(&sample, &bits, sizeof(sample));
    samples.push_back(std::isfinite(sample) ? sample : 0.0F);
  }
  return samples;
}

QVector<qint8> reducePeaks(const QVector<float> &samples) {
  if (samples.isEmpty())
    return {};

  const double mediaSeconds = static_cast<double>(samples.size()) / kWaveSampleRate;
  const int bucketCount =
      std::min(kMaxBuckets, std::max(64, static_cast<int>(mediaSeconds * 100.0)));
  QVector<qint8> peaks;
  peaks.reserve(bucketCount * 2);

  for (int bucket = 0; bucket < bucketCount; ++bucket) {
    const qsizetype begin = static_cast<qsizetype>(
        (static_cast<qint64>(bucket) * samples.size()) / bucketCount);
    qsizetype end = static_cast<qsizetype>(
        (static_cast<qint64>(bucket + 1) * samples.size()) / bucketCount);
    end = std::max(begin + 1, end);
    end = std::min(end, samples.size());

    float minimum = samples.at(std::min(begin, samples.size() - 1));
    float maximum = minimum;
    for (qsizetype i = begin + 1; i < end; ++i) {
      minimum = std::min(minimum, samples.at(i));
      maximum = std::max(maximum, samples.at(i));
    }
    peaks.push_back(static_cast<qint8>(qBound(-127, static_cast<int>(minimum * 127.0F), 127)));
    peaks.push_back(static_cast<qint8>(qBound(-127, static_cast<int>(maximum * 127.0F), 127)));
  }
  return peaks;
}

QVector<qint8> generateWaveform(const QString &path,
                                const QString &program,
                                const QString &outputPath) {
  if (QFile::exists(outputPath))
    return loadPeaks(outputPath);

  QByteArray bytes;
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
  if (!runProcess(program, arguments, &bytes))
    return {};

  QVector<qint8> peaks = reducePeaks(decodeFloatSamples(bytes));
  if (!peaks.isEmpty())
    savePeaks(outputPath, peaks);
  return peaks;
}
} // namespace

TimelineMediaCache::TimelineMediaCache(QObject *parent) : QObject(parent), m_worker(new QObject) {
  m_worker->moveToThread(&m_thread);
  connect(&m_thread, &QThread::finished, m_worker, &QObject::deleteLater);
  m_thread.start();
}

TimelineMediaCache::~TimelineMediaCache() {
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
  const QString key = filmKey(path, sourceIn, duration);
  if (m_filmMem.contains(key) || m_pendingFilms.contains(key))
    return;

  m_pendingFilms.insert(key);
  m_films.enqueue(std::move(job));
  pump();
}

void TimelineMediaCache::requestWaveform(const QString &path) {
  if (path.isEmpty())
    return;

  const QString key = pathKey(path);
  if (m_waveMem.contains(key) || m_pendingWaves.contains(key))
    return;

  m_pendingWaves.insert(key);
  m_waves.enqueue(WaveJob{path});
  pump();
}

QVector<QPixmap> TimelineMediaCache::filmstrip(const QString &path,
                                               double sourceIn,
                                               double duration) const {
  return m_filmMem.value(filmKey(path, sourceIn, duration));
}

QVector<qint8> TimelineMediaCache::waveformPeaks(const QString &path) const {
  return m_waveMem.value(pathKey(path));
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

QString TimelineMediaCache::filmKey(const QString &path, double sourceIn, double duration) const {
  return QStringLiteral("%1|%2|%3").arg(path, numberKey(sourceIn), numberKey(duration));
}

void TimelineMediaCache::pump() {
  if (m_busy)
    return;
  if (!m_films.isEmpty()) {
    m_busy = true;
    runFilm(m_films.dequeue());
  } else if (!m_waves.isEmpty()) {
    m_busy = true;
    runWave(m_waves.dequeue());
  }
}

void TimelineMediaCache::runFilm(const FilmJob &job) {
  const QString key = filmKey(job.path, job.sourceIn, job.duration);
  const QString program = ffmpegBin();
  const QString root = cacheRoot();
  const QString pathHash = pathKey(job.path);
  const QPointer<TimelineMediaCache> self(this);

  QMetaObject::invokeMethod(
      m_worker,
      [self, job, key, program, root, pathHash] {
        QVector<QImage> images = generateFilmstrip(
            job.path, job.sourceIn, job.duration, job.tileCount, program, root, pathHash);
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
              self->m_filmMem.insert(key, std::move(pixmaps));
              self->m_pendingFilms.remove(key);
              self->m_busy = false;
              emit self->mediaReady();
              self->pump();
            },
            Qt::QueuedConnection);
      },
      Qt::QueuedConnection);
}

void TimelineMediaCache::runWave(const WaveJob &job) {
  const QString key = pathKey(job.path);
  const QString program = ffmpegBin();
  const QString directory = QDir(cacheRoot()).filePath(QStringLiteral("waveforms"));
  QDir().mkpath(directory);
  const QString outputPath = QDir(directory).filePath(key + QStringLiteral(".peaks"));
  const QPointer<TimelineMediaCache> self(this);

  QMetaObject::invokeMethod(
      m_worker,
      [self, job, key, program, outputPath] {
        QVector<qint8> peaks = generateWaveform(job.path, program, outputPath);
        if (!self)
          return;
        QMetaObject::invokeMethod(
            self,
            [self, key, peaks = std::move(peaks)]() mutable {
              if (!self)
                return;
              self->m_waveMem.insert(key, std::move(peaks));
              self->m_pendingWaves.remove(key);
              self->m_busy = false;
              emit self->mediaReady();
              self->pump();
            },
            Qt::QueuedConnection);
      },
      Qt::QueuedConnection);
}
