#pragma once

#include <QObject>
#include <QString>
#include <QVariantMap>

class QTimer;

/// xdg-desktop-portal ScreenCast → fd + node de PipeWire.
///
/// Asíncrono a propósito: el paso `Start` espera a que el usuario elija pantalla
/// en el diálogo del portal, y eso puede tardar minutos. Bloquear ahí congelaba
/// la ventana entera.
class PortalScreencast : public QObject {
  Q_OBJECT
public:
  explicit PortalScreencast(QObject *parent = nullptr);
  ~PortalScreencast() override;

  /// Arranca la negociación. Termina en `ready()` o en `failed()`, nunca en ambas.
  void start();
  bool isNegotiating() const { return m_step != Step::Idle; }
  int pipewireFd() const { return m_pwFd; }
  uint nodeId() const { return m_nodeId; }
  void closeSession();

signals:
  void ready();
  void failed(const QString &error);

private slots:
  void onResponse(uint response, const QVariantMap &results);

private:
  enum class Step { Idle, CreateSession, SelectSources, Start };

  /// Despacha `method` y deja la continuación en manos de `onResponse`.
  bool beginCall(const QString &method, const QList<QVariant> &args, int timeoutMs,
                 QString *error);
  void disconnectPendingRequest();
  void onTimeout();
  void fail(const QString &error);
  void advanceAfterCreateSession();
  void advanceAfterSelectSources();
  void advanceAfterStart();
  /// `OpenPipeWireRemote`: respuesta inmediata del portal, sin diálogo de usuario.
  bool openPipeWireRemote(QString *error);
  QString senderToken() const;
  static QString newToken();

  QString m_sessionPath;
  QString m_pendingRequestPath;
  int m_pwFd = -1;
  uint m_nodeId = 0;
  uint m_waitCode = 255;
  QVariantMap m_waitResults;
  Step m_step = Step::Idle;
  QTimer *m_timeout = nullptr;
};
