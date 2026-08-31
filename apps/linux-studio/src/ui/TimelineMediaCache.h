#pragma once

#include <QHash>
#include <QObject>
#include <QPixmap>
#include <QQueue>
#include <QSet>
#include <QString>
#include <QThread>
#include <QVector>

#include <memory>

struct TimelineProcessControl;

enum class WaveformStatus { Missing, Pending, Ready, Failed };

class TimelineMediaCache : public QObject {
  Q_OBJECT

public:
  explicit TimelineMediaCache(QObject *parent = nullptr);
  ~TimelineMediaCache() override;

  void requestFilmstrip(const QString &path, double sourceIn, double duration);
  /// File-wide peaks (`duration` omitted). Windowed keys are not used by the timeline.
  void requestWaveform(const QString &path, double sourceIn = 0, double duration = 0);
  /// RAM-only; never does disk I/O (safe from paintEvent).
  QVector<QPixmap> filmstrip(const QString &path, double sourceIn, double duration) const;
  /// RAM-only; never does disk I/O (safe from paintEvent).
  QVector<qint8> waveformPeaks(const QString &path, double sourceIn = 0, double duration = 0) const;
  WaveformStatus waveformStatus(const QString &path, double sourceIn = 0,
                                double duration = 0) const;
  /// Inject tiles/peaks for tests (and optional catalog seed). Skips ffmpeg.
  void seedFilmstrip(const QString &path, double sourceIn, double duration, QVector<QPixmap> tiles);
  void seedWaveform(const QString &path, QVector<qint8> peaks);
  void markWaveformFailed(const QString &path);
  void invalidatePath(const QString &path);
  void invalidateFilmstrip(const QString &path, double sourceIn, double duration);

signals:
  void mediaReady();

private:
  struct FilmJob {
    QString path;
    double sourceIn = 0;
    double duration = 1;
  };

  struct WaveJob {
    QString path;
    double sourceIn = 0;
    double duration = 0;
    /// 0 = probe duration on the worker thread before generating peaks.
    qint64 timeoutMs = 0;
  };

  static QString ffmpegBin();
  static QString cacheRoot();
  static QString pathKey(const QString &path);
  static QString filmKey(const QString &path, double sourceIn, double duration);
  static QString waveMemKey(const QString &path, double sourceIn, double duration);
  void insertFilmstripCache(const QString &key, QVector<QPixmap> &&pixmaps);
  void insertWaveformCache(const QString &key, QVector<qint8> &&peaks);
  /// Blocking ffprobe — call only from the media worker thread.
  static qint64 probeDurationMs(const QString &path);
  void pump();

  QThread m_thread;
  QObject *m_worker = nullptr;
  std::shared_ptr<TimelineProcessControl> m_processControl;
  QQueue<FilmJob> m_films;
  QQueue<WaveJob> m_waves;
  QSet<QString> m_pendingFilms;
  QSet<QString> m_pendingWaves;
  QSet<QString> m_failedFilms;
  QSet<QString> m_failedWaves;
  QHash<QString, qint64> m_failedFilmAtMs;
  QHash<QString, qint64> m_failedWaveAtMs;
  QHash<QString, QVector<QPixmap>> m_filmMem;
  QQueue<QString> m_filmInsertionOrder;
  QHash<QString, QVector<qint8>> m_waveMem;
  QQueue<QString> m_waveInsertionOrder;
  bool m_busy = false;
};
