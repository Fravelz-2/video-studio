#pragma once

#include <QObject>
#include <QString>
#include <QVariantMap>

/// xdg-desktop-portal ScreenCast → fd + node de PipeWire.
class PortalScreencast : public QObject {
  Q_OBJECT
public:
  explicit PortalScreencast(QObject *parent = nullptr);
  ~PortalScreencast() override;

  bool start(QString *error);
  int pipewireFd() const { return m_pwFd; }
  uint nodeId() const { return m_nodeId; }
  void closeSession();

private slots:
  void onResponse(uint response, const QVariantMap &results);

private:
  bool callPortal(const QString &method, const QList<QVariant> &args, int timeoutMs,
                  QString *error);
  QString senderToken() const;
  static QString newToken();

  QString m_sessionPath;
  int m_pwFd = -1;
  uint m_nodeId = 0;
  uint m_waitCode = 255;
  QVariantMap m_waitResults;
  class QEventLoop *m_waitLoop = nullptr;
};
