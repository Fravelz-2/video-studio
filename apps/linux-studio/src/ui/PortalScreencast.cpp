#include "ui/PortalScreencast.h"

#include <QDBusArgument>
#include <QDBusConnection>
#include <QDBusMessage>
#include <QDBusObjectPath>
#include <QDBusUnixFileDescriptor>
#include <QRandomGenerator>
#include <QTimer>
#include <QVariant>

#include <unistd.h>

namespace {
static uint nodeIdFromStreamsValue(const QVariant &streamsVar) {
  const auto parseList = [](const QVariantList &streams) -> uint {
    for (const QVariant &entry : streams) {
      if (entry.canConvert<QVariantList>()) {
        const QVariantList pair = entry.toList();
        if (!pair.isEmpty()) {
          bool ok = false;
          const uint node = pair.at(0).toUInt(&ok);
          if (ok && node != 0)
            return node;
        }
        continue;
      }
      bool ok = false;
      const uint node = entry.toUInt(&ok);
      if (ok && node != 0)
        return node;
    }
    return 0;
  };

  if (streamsVar.canConvert<QVariantList>())
    return parseList(streamsVar.toList());

  if (streamsVar.canConvert<QDBusArgument>()) {
    QDBusArgument dbusArg = streamsVar.value<QDBusArgument>();
    QVariantList streams;
    dbusArg >> streams;
    return parseList(streams);
  }
  return 0;
}
} // namespace

PortalScreencast::PortalScreencast(QObject *parent) : QObject(parent) {
  m_timeout = new QTimer(this);
  m_timeout->setSingleShot(true);
  connect(m_timeout, &QTimer::timeout, this, &PortalScreencast::onTimeout);
}

PortalScreencast::~PortalScreencast() { closeSession(); }

QString PortalScreencast::senderToken() const {
  QString name = QDBusConnection::sessionBus().baseService();
  if (name.startsWith(QLatin1Char(':')))
    name.remove(0, 1);
  name.replace(QLatin1Char('.'), QLatin1Char('_'));
  return name;
}

QString PortalScreencast::newToken() {
  return QStringLiteral("vs%1").arg(QRandomGenerator::global()->generate64(), 16, 16,
                                    QLatin1Char('0'));
}

void PortalScreencast::disconnectPendingRequest() {
  if (m_pendingRequestPath.isEmpty())
    return;
  QDBusConnection::sessionBus().disconnect(
      QStringLiteral("org.freedesktop.portal.Desktop"), m_pendingRequestPath,
      QStringLiteral("org.freedesktop.portal.Request"), QStringLiteral("Response"), this,
      SLOT(onResponse(uint, QVariantMap)));
  m_pendingRequestPath.clear();
}

void PortalScreencast::fail(const QString &error) {
  m_timeout->stop();
  disconnectPendingRequest();
  m_step = Step::Idle;
  closeSession();
  emit failed(error);
}

void PortalScreencast::onTimeout() { fail(QStringLiteral("El portal no respondió a tiempo.")); }

bool PortalScreencast::beginCall(const QString &method, const QList<QVariant> &args, int timeoutMs,
                                 QString *error) {
  auto bus = QDBusConnection::sessionBus();
  if (!bus.isConnected()) {
    if (error)
      *error = QStringLiteral("No hay bus de sesión D-Bus.");
    return false;
  }

  const QString token = newToken();
  QList<QVariant> callArgs = args;
  if (callArgs.isEmpty() || callArgs.last().typeId() != QMetaType::QVariantMap) {
    if (error)
      *error = QStringLiteral("Opciones del portal inválidas.");
    return false;
  }
  QVariantMap options = callArgs.last().toMap();
  options.insert(QStringLiteral("handle_token"), token);
  callArgs.last() = options;

  disconnectPendingRequest();
  m_pendingRequestPath =
      QStringLiteral("/org/freedesktop/portal/desktop/request/%1/%2").arg(senderToken(), token);

  m_waitCode = 255;
  m_waitResults.clear();
  bus.connect(QStringLiteral("org.freedesktop.portal.Desktop"), m_pendingRequestPath,
              QStringLiteral("org.freedesktop.portal.Request"), QStringLiteral("Response"), this,
              SLOT(onResponse(uint, QVariantMap)));

  QDBusMessage msg =
      QDBusMessage::createMethodCall(QStringLiteral("org.freedesktop.portal.Desktop"),
                                     QStringLiteral("/org/freedesktop/portal/desktop"),
                                     QStringLiteral("org.freedesktop.portal.ScreenCast"), method);
  msg.setArguments(callArgs);
  // Respuesta inmediata: el portal solo devuelve el handle del Request. La espera
  // real por el usuario llega luego como señal Response.
  const QDBusMessage reply = bus.call(msg, QDBus::Block, 8000);
  if (reply.type() == QDBusMessage::ErrorMessage) {
    disconnectPendingRequest();
    if (error)
      *error = reply.errorMessage();
    return false;
  }

  m_timeout->start(timeoutMs);
  return true;
}

void PortalScreencast::onResponse(uint response, const QVariantMap &results) {
  if (m_step == Step::Idle)
    return;
  m_timeout->stop();
  disconnectPendingRequest();
  m_waitCode = response;
  m_waitResults = results;

  if (response != 0) {
    fail(response == 1 ? QStringLiteral("Captura cancelada.")
                       : QStringLiteral("El portal rechazó la captura."));
    return;
  }

  switch (m_step) {
  case Step::CreateSession:
    advanceAfterCreateSession();
    return;
  case Step::SelectSources:
    advanceAfterSelectSources();
    return;
  case Step::Start:
    advanceAfterStart();
    return;
  case Step::Idle:
    return;
  }
}

void PortalScreencast::start() {
  closeSession();
  m_step = Step::CreateSession;

  QVariantMap createOpts;
  createOpts.insert(QStringLiteral("session_handle_token"), newToken());
  QString error;
  if (!beginCall(QStringLiteral("CreateSession"), {createOpts}, 8000, &error))
    fail(error);
}

void PortalScreencast::advanceAfterCreateSession() {
  const QVariant sessionVar = m_waitResults.value(QStringLiteral("session_handle"));
  m_sessionPath = sessionVar.canConvert<QDBusObjectPath>()
                      ? sessionVar.value<QDBusObjectPath>().path()
                      : sessionVar.toString();
  if (m_sessionPath.isEmpty()) {
    fail(QStringLiteral("El portal no devolvió una sesión."));
    return;
  }

  m_step = Step::SelectSources;
  QVariantMap selectOpts;
  selectOpts.insert(QStringLiteral("types"), quint32(1));
  selectOpts.insert(QStringLiteral("multiple"), false);
  selectOpts.insert(QStringLiteral("cursor_mode"), quint32(2));
  QString error;
  if (!beginCall(QStringLiteral("SelectSources"),
                 {QVariant::fromValue(QDBusObjectPath(m_sessionPath)), selectOpts}, 8000, &error))
    fail(error);
}

void PortalScreencast::advanceAfterSelectSources() {
  m_step = Step::Start;
  QVariantMap startOpts;
  QString error;
  // 180 s: aquí es donde el usuario elige pantalla o región en el diálogo.
  if (!beginCall(QStringLiteral("Start"),
                 {QVariant::fromValue(QDBusObjectPath(m_sessionPath)), QString(), startOpts},
                 180000, &error))
    fail(error);
}

void PortalScreencast::advanceAfterStart() {
  const QVariant streamsVar = m_waitResults.value(QStringLiteral("streams"));
  m_nodeId = nodeIdFromStreamsValue(streamsVar);
  if (m_nodeId == 0) {
    fail(QStringLiteral("El portal no dio ninguna pista de vídeo."));
    return;
  }

  QString error;
  if (!openPipeWireRemote(&error)) {
    fail(error);
    return;
  }
  m_step = Step::Idle;
  emit ready();
}

bool PortalScreencast::openPipeWireRemote(QString *error) {
  QDBusMessage pwMsg = QDBusMessage::createMethodCall(
      QStringLiteral("org.freedesktop.portal.Desktop"),
      QStringLiteral("/org/freedesktop/portal/desktop"),
      QStringLiteral("org.freedesktop.portal.ScreenCast"), QStringLiteral("OpenPipeWireRemote"));
  pwMsg.setArguments({QVariant::fromValue(QDBusObjectPath(m_sessionPath)), QVariantMap{}});
  const QDBusMessage pwReply = QDBusConnection::sessionBus().call(pwMsg, QDBus::Block, 8000);
  if (pwReply.type() == QDBusMessage::ErrorMessage || pwReply.arguments().isEmpty()) {
    if (error)
      *error = pwReply.type() == QDBusMessage::ErrorMessage
                   ? pwReply.errorMessage()
                   : QStringLiteral("OpenPipeWireRemote no devolvió un fd.");
    return false;
  }
  const auto ufd = pwReply.arguments().at(0).value<QDBusUnixFileDescriptor>();
  if (!ufd.isValid()) {
    if (error)
      *error = QStringLiteral("Fd de PipeWire inválido.");
    return false;
  }
  m_pwFd = ::dup(ufd.fileDescriptor());
  if (m_pwFd < 0) {
    if (error)
      *error = QStringLiteral("No se pudo duplicar el fd de PipeWire.");
    return false;
  }
  return true;
}

void PortalScreencast::closeSession() {
  m_timeout->stop();
  disconnectPendingRequest();
  m_step = Step::Idle;
  if (m_pwFd >= 0) {
    ::close(m_pwFd);
    m_pwFd = -1;
  }
  if (m_sessionPath.isEmpty())
    return;
  QDBusMessage msg = QDBusMessage::createMethodCall(
      QStringLiteral("org.freedesktop.portal.Desktop"), m_sessionPath,
      QStringLiteral("org.freedesktop.portal.Session"), QStringLiteral("Close"));
  QDBusConnection::sessionBus().call(msg, QDBus::Block, 2000);
  m_sessionPath.clear();
  m_nodeId = 0;
}
