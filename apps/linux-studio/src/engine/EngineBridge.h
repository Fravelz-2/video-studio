#pragma once

#include <QString>

/// Thin C++ wrapper around studio_engine C ABI (Rust).
class EngineBridge {
public:
  static bool init();
  static QString version();
  static QString lastError();
  static QString dataRoot();
  static QString hwEncoder();
  static QString createProject(const QString &name);
};
