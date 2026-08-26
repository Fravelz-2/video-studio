#include "ui/DoctorCache.h"

#include "engine/EngineBridge.h"
#include "ui/StudioAsync.h"

#include <QApplication>
#include <QDeadlineTimer>
#include <QJsonDocument>
#include <QPointer>
#include <QVector>

namespace vs::doctor {
namespace {

constexpr int kTtlMs = 30000;

struct Waiter {
  QPointer<QObject> ctx;
  std::function<void(const QJsonObject &)> then;
};

struct State {
  QJsonObject value;
  bool hasValue = false;
  bool inFlight = false;
  QDeadlineTimer expiry{QDeadlineTimer::Forever};
  QVector<Waiter> waiters;
};

State &state() {
  static State s;
  return s;
}

void deliver(const QJsonObject &value) {
  State &s = state();
  const QVector<Waiter> waiters = s.waiters;
  s.waiters.clear();
  for (const Waiter &w : waiters) {
    if (w.ctx && w.then)
      w.then(value);
  }
}

} // namespace

QJsonObject cached() { return state().value; }

bool isFresh() {
  const State &s = state();
  return s.hasValue && !s.expiry.hasExpired();
}

void invalidate() {
  State &s = state();
  s.hasValue = false;
  s.expiry.setRemainingTime(0);
}

void refresh(QObject *ctx, std::function<void(const QJsonObject &)> then, bool force) {
  State &s = state();
  if (!force && isFresh()) {
    if (then)
      then(s.value);
    return;
  }

  if (then)
    s.waiters.push_back(Waiter{QPointer<QObject>(ctx), std::move(then)});
  if (s.inFlight)
    return;

  s.inFlight = true;
  runIo([] {
    const QJsonObject parsed =
        QJsonDocument::fromJson(EngineBridge::doctorJson().toUtf8()).object();
    QMetaObject::invokeMethod(
        qApp,
        [parsed] {
          State &st = state();
          st.value = parsed;
          st.hasValue = true;
          st.inFlight = false;
          st.expiry.setRemainingTime(kTtlMs);
          deliver(parsed);
        },
        Qt::QueuedConnection);
  });
}

} // namespace vs::doctor
