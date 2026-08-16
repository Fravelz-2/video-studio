#include "engine/EngineBridge.h"
#include "studio_engine.h"

#include <QByteArray>

static QString takeCString(char *p) {
  if (!p)
    return {};
  QString s = QString::fromUtf8(p);
  studio_engine_string_free(p);
  return s;
}

bool EngineBridge::init() { return studio_engine_init() == 0; }

QString EngineBridge::version() {
  const char *v = studio_engine_version();
  return v ? QString::fromUtf8(v) : QString();
}

QString EngineBridge::lastError() { return takeCString(studio_engine_last_error()); }

QString EngineBridge::dataRoot() { return takeCString(studio_engine_data_root()); }

QString EngineBridge::hwEncoder() { return takeCString(studio_engine_hw_encoder()); }

QString EngineBridge::createProject(const QString &name) {
  const QByteArray utf8 = name.toUtf8();
  return takeCString(studio_engine_create_project(utf8.constData()));
}
