#include "ui/ClipProxyBind.h"

#include <cstdio>

static int g_fails = 0;

static void expect(bool cond, const char *msg) {
  if (cond)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static vs::engine::Asset asset(const QString &id, const QString &master, const QString &proxy) {
  vs::engine::Asset a;
  a.id = id;
  a.masterPath = master;
  a.path = master;
  a.proxyPath = proxy;
  return a;
}

static TimelineClip clipAt(const QString &id, const QString &path, const QString &master) {
  TimelineClip c;
  c.id = id;
  c.path = path;
  c.masterPath = master;
  return c;
}

static void testBindsWhenProxyReady() {
  const QVector<vs::engine::Asset> assets{asset(QStringLiteral("a1"), QStringLiteral("/m/clip.mp4"),
                                                QStringLiteral("/proxies/a1.mp4"))};
  TimelineClip c =
      clipAt(QStringLiteral("c1"), QStringLiteral("/m/clip.mp4"), QStringLiteral("/m/clip.mp4"));
  expect(vs::timeline::bindClipToProxy(c, assets), "bind rewrites path");
  expect(c.path == QLatin1String("/proxies/a1.mp4"), "path is proxy");
  expect(c.masterPath == QLatin1String("/m/clip.mp4"), "master stays");
}

static void testNoBindWithoutProxy() {
  const QVector<vs::engine::Asset> assets{
      asset(QStringLiteral("a2"), QStringLiteral("/m/foto.png"), QString())};
  TimelineClip c =
      clipAt(QStringLiteral("c2"), QStringLiteral("/m/foto.png"), QStringLiteral("/m/foto.png"));
  expect(!vs::timeline::bindClipToProxy(c, assets), "no proxy means no bind");
  expect(c.path == QLatin1String("/m/foto.png"), "path unchanged");
}

static void testEmptyProxyPathNeverBinds() {
  vs::engine::Asset a = asset(QStringLiteral("a3"), QStringLiteral("/m/x.mp4"), QString());
  expect(!a.hasProxy(), "empty proxy is not hasProxy");
  TimelineClip c;
  c.path = QStringLiteral("/m/x.mp4");
  c.masterPath = QStringLiteral("/m/x.mp4");
  expect(!vs::timeline::bindClipToProxy(c, {a}), "empty proxyPath does not bind");
}

static void testAlreadyOnProxyIsNoop() {
  const QVector<vs::engine::Asset> assets{asset(QStringLiteral("a1"), QStringLiteral("/m/clip.mp4"),
                                                QStringLiteral("/proxies/a1.mp4"))};
  TimelineClip c = clipAt(QStringLiteral("c1"), QStringLiteral("/proxies/a1.mp4"),
                          QStringLiteral("/m/clip.mp4"));
  expect(!vs::timeline::bindClipToProxy(c, assets), "already on proxy");
}

static void testMatchByPathWhenMasterEmpty() {
  const QVector<vs::engine::Asset> assets{asset(QStringLiteral("a1"), QStringLiteral("/m/clip.mp4"),
                                                QStringLiteral("/proxies/a1.mp4"))};
  TimelineClip c = clipAt(QStringLiteral("c1"), QStringLiteral("/m/clip.mp4"), QString());
  expect(vs::timeline::bindClipToProxy(c, assets), "matches via path");
  expect(c.masterPath == QLatin1String("/m/clip.mp4"), "fills master from asset");
  expect(c.path == QLatin1String("/proxies/a1.mp4"), "path is proxy");
}

static void testLinkedAudioAndVideo() {
  const QVector<vs::engine::Asset> assets{asset(QStringLiteral("a1"), QStringLiteral("/m/clip.mp4"),
                                                QStringLiteral("/proxies/a1.mp4"))};
  QVector<TimelineClip> clips{
      clipAt(QStringLiteral("v"), QStringLiteral("/m/clip.mp4"), QStringLiteral("/m/clip.mp4")),
      clipAt(QStringLiteral("a"), QStringLiteral("/m/clip.mp4"), QStringLiteral("/m/clip.mp4"))};
  clips[1].track = 2;
  expect(vs::timeline::bindClipsToProxies(clips, assets) == 2, "both clips bind");
  expect(clips[0].path == QLatin1String("/proxies/a1.mp4"), "video proxy");
  expect(clips[1].path == QLatin1String("/proxies/a1.mp4"), "audio proxy");
}

static void testUnknownClipUntouched() {
  const QVector<vs::engine::Asset> assets{asset(QStringLiteral("a1"), QStringLiteral("/m/clip.mp4"),
                                                QStringLiteral("/proxies/a1.mp4"))};
  TimelineClip c = clipAt(QStringLiteral("other"), QStringLiteral("/tmp/drop.mp4"),
                          QStringLiteral("/tmp/drop.mp4"));
  expect(!vs::timeline::bindClipToProxy(c, assets), "unrelated clip");
  expect(c.path == QLatin1String("/tmp/drop.mp4"), "path stays");
}

static void testDropClipsMatchingDeletedAsset() {
  vs::engine::Asset gone =
      asset(QStringLiteral("a1"), QStringLiteral("/m/clip.mp4"), QStringLiteral("/proxies/a1.mp4"));
  gone.sourcePath = QStringLiteral("/home/u/Videos/clip.mp4");
  const vs::engine::Asset keep = asset(QStringLiteral("a2"), QStringLiteral("/m/other.mp4"),
                                       QStringLiteral("/proxies/a2.mp4"));
  QVector<TimelineClip> clips{
      clipAt(QStringLiteral("v"), QStringLiteral("/proxies/a1.mp4"), QStringLiteral("/m/clip.mp4")),
      clipAt(QStringLiteral("a"), QStringLiteral("/proxies/a1.mp4"), QStringLiteral("/m/clip.mp4")),
      clipAt(QStringLiteral("src"), QStringLiteral("/home/u/Videos/clip.mp4"),
             QStringLiteral("/home/u/Videos/clip.mp4")),
      clipAt(QStringLiteral("keep"), QStringLiteral("/m/other.mp4"),
             QStringLiteral("/m/other.mp4"))};
  clips[1].track = 2;
  expect(vs::timeline::clipUsesAsset(clips[0], gone), "proxy path uses deleted asset");
  expect(vs::timeline::clipUsesAsset(clips[2], gone), "source path uses deleted asset");
  expect(!vs::timeline::clipUsesAsset(clips[3], gone), "other master stays");

  const QVector<TimelineClip> next = vs::timeline::withoutClipsForAssets(clips, {gone});
  expect(next.size() == 1, "drops every clip of the deleted asset");
  expect(next[0].id == QLatin1String("keep"), "keeps unrelated clip");
  expect(vs::timeline::withoutClipsForAssets(clips, {}).size() == 4,
         "empty delete list is a no-op");
  expect(!vs::timeline::clipUsesAsset(clipAt(QStringLiteral("empty"), QString(), QString()), keep),
         "empty clip path does not match");
}

int main() {
  testBindsWhenProxyReady();
  testNoBindWithoutProxy();
  testEmptyProxyPathNeverBinds();
  testAlreadyOnProxyIsNoop();
  testMatchByPathWhenMasterEmpty();
  testLinkedAudioAndVideo();
  testUnknownClipUntouched();
  testDropClipsMatchingDeletedAsset();
  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok clip_proxy_bind_test\n");
  return 0;
}
