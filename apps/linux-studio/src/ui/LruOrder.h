#pragma once

#include <QQueue>
#include <QString>

namespace vs {

/// Record `key` as most-recent. Re-touching does not duplicate the queue entry.
inline void lruRecordKey(QQueue<QString> &order, const QString &key) {
  order.removeAll(key);
  order.enqueue(key);
}

} // namespace vs
