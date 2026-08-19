#include "ui/PortalScreencast.h"

#include <QDBusArgument>
#include <QDBusConnection>
#include <QDBusMessage>
#include <QDBusObjectPath>
#include <QDBusUnixFileDescriptor>
#include <QEventLoop>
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

PortalScreencast::PortalScreencast(QObject *parent) : QObject(parent) {}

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

void PortalScreencast::onResponse(uint response, const QVariantMap &results) {
  m_waitCode = response;
  m_waitResults = results;
  if (m_waitLoop)
    m_waitLoop->quit();
}

bool PortalScreencast::callPortal(const QString &method, const QList<QVariant> &args, int timeoutMs,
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

  const QString reqPath =
      QStringLiteral("/org/freedesktop/portal/desktop/request/%1/%2").arg(senderToken(), token);

  m_waitCode = 255;
  m_waitResults.clear();
  bus.connect(QStringLiteral("org.freedesktop.portal.Desktop"), reqPath,
              QStringLiteral("org.freedesktop.portal.Request"), QStringLiteral("Response"), this,
              SLOT(onResponse(uint,QVariantMap)));

  QDBusMessage msg = QDBusMessage::createMethodCall(
      QStringLiteral("org.freedesktop.portal.Desktop"),
      QStringLiteral("/org/freedesktop/portal/desktop"),
      QStringLiteral("org.freedesktop.portal.ScreenCast"), method);
  msg.setArguments(callArgs);
  const QDBusMessage reply = bus.call(msg, QDBus::Block, 8000);
  if (reply.type() == QDBusMessage::ErrorMessage) {
    bus.disconnect(QStringLiteral("org.freedesktop.portal.Desktop"), reqPath,
                   QStringLiteral("org.freedesktop.portal.Request"), QStringLiteral("Response"),
                   this, SLOT(onResponse(uint,QVariantMap)));
    if (error)
      *error = reply.errorMessage();
    return false;
  }

  if (m_waitCode == 255) {
    QEventLoop loop;
    m_waitLoop = &loop;
    QTimer::singleShot(timeoutMs, &loop, &QEventLoop::quit);
    loop.exec();
    m_waitLoop = nullptr;
  }

  bus.disconnect(QStringLiteral("org.freedesktop.portal.Desktop"), reqPath,
                 QStringLiteral("org.freedesktop.portal.Request"), QStringLiteral("Response"), this,
                 SLOT(onResponse(uint,QVariantMap)));

  if (m_waitCode == 255) {
    if (error)
      *error = QStringLiteral("El portal no respondió a tiempo.");
    return false;
  }
  if (m_waitCode != 0) {
    if (error)
      *error = m_waitCode == 1 ? QStringLiteral("Captura cancelada.")
                               : QStringLiteral("El portal rechazó la captura.");
    return false;
  }
  return true;
}

bool PortalScreencast::start(QString *error) {
  closeSession();

  QVariantMap createOpts;
  createOpts.insert(QStringLiteral("session_handle_token"), newToken());
  if (!callPortal(QStringLiteral("CreateSession"), {createOpts}, 8000, error))
    return false;
  const QVariant sessionVar = m_waitResults.value(QStringLiteral("session_handle"));
  m_sessionPath = sessionVar.canConvert<QDBusObjectPath>()
                      ? sessionVar.value<QDBusObjectPath>().path()
                      : sessionVar.toString();
  if (m_sessionPath.isEmpty()) {
    if (error)
      *error = QStringLiteral("El portal no devolvió una sesión.");
    return false;
  }

  QVariantMap selectOpts;
  selectOpts.insert(QStringLiteral("types"), quint32(1));
  selectOpts.insert(QStringLiteral("multiple"), false);
  selectOpts.insert(QStringLiteral("cursor_mode"), quint32(2));
  if (!callPortal(QStringLiteral("SelectSources"),
                  {QVariant::fromValue(QDBusObjectPath(m_sessionPath)), selectOpts}, 8000, error)) {
    closeSession();
    return false;
  }

  QVariantMap startOpts;
  if (!callPortal(QStringLiteral("Start"),
                  {QVariant::fromValue(QDBusObjectPath(m_sessionPath)), QString(), startOpts},
                  180000, error)) {
    closeSession();
    return false;
  }

  const QVariant streamsVar = m_waitResults.value(QStringLiteral("streams"));
  m_nodeId = nodeIdFromStreamsValue(streamsVar);
  if (m_nodeId == 0) {
    if (error)
      *error = QStringLiteral("El portal no dio ninguna pista de vídeo.");
    closeSession();
    return false;
  }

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
    closeSession();
    return false;
  }
  const auto ufd = pwReply.arguments().at(0).value<QDBusUnixFileDescriptor>();
  if (!ufd.isValid()) {
    if (error)
      *error = QStringLiteral("Fd de PipeWire inválido.");
    closeSession();
    return false;
  }
  m_pwFd = ::dup(ufd.fileDescriptor());
  if (m_pwFd < 0) {
    if (error)
      *error = QStringLiteral("No se pudo duplicar el fd de PipeWire.");
    closeSession();
    return false;
  }
  return true;
}

void PortalScreencast::closeSession() {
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
