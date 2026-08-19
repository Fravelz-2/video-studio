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
  static QString filmBaseKey(const QString &path, double sourceIn, double duration);
  static QString filmKey(const QString &path, double sourceIn, double duration, int tileCount);
  void pump();
  void runFilm(const FilmJob &job);
  void runWave(const WaveJob &job);

  QThread m_thread;
  QObject *m_worker = nullptr;
  std::shared_ptr<TimelineProcessControl> m_processControl;
  QQueue<FilmJob> m_films;
  QQueue<WaveJob> m_waves;
  QSet<QString> m_pendingFilms;
  QSet<QString> m_pendingWaves;
  QHash<QString, QVector<QPixmap>> m_filmMem;
  QHash<QString, int> m_lastFilmTileCount;
  QHash<QString, QVector<qint8>> m_waveMem;
  bool m_busy = false;
};
