#pragma once

#include <QRunnable>
#include <QThreadPool>
#include <utility>

/// Pool acotado para I/O en segundo plano (sondas, thumbs, escaneos).
/// El límite sustituye a `std::thread(...).detach()` sin tope.
inline QThreadPool *studioIoPool() {
  static QThreadPool pool;
  static const bool configured = [] {
    pool.setMaxThreadCount(4);
    return true;
  }();
  Q_UNUSED(configured);
  return &pool;
}

template <typename F>
inline void runIo(F &&fn) {
  studioIoPool()->start(QRunnable::create(std::forward<F>(fn)));
}
