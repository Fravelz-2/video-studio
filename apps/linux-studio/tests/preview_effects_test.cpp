#include "ui/PreviewEffects.h"

#include <cstdio>

static int g_fails = 0;

static void expect(bool cond, const char *msg) {
  if (cond)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static void expectNear(double a, double b, double eps, const char *msg) {
  const double d = a > b ? a - b : b - a;
  expect(d <= eps, msg);
}

int main() {
  expectNear(vs::kXfadeSecs, 0.5, 1e-12, "xfade secs");

  expect(vs::outgoingTransitionId(QStringList{QStringLiteral("anim-in"), QStringLiteral("fade")}) ==
             QLatin1String("fade"),
         "prefers fade id");
  expect(vs::outgoingTransitionId(QStringList{QStringLiteral("wipe")}) == QLatin1String("wipe"),
         "wipe");
  expect(vs::outgoingTransitionId(QStringList{QStringLiteral("anim-out")}).isEmpty(),
         "no transition");

  expectNear(vs::transitionOutAlpha(1.0), 1.0, 1e-12, "before window");
  expectNear(vs::transitionOutAlpha(0.25), 0.5, 1e-12, "mid fade");
  expectNear(vs::transitionOutAlpha(0.0), 0.0, 1e-12, "at end");

  expectNear(vs::titleAnimAlpha(0.0, 10.0, true, false), 0.0, 1e-12, "anim in start");
  expectNear(vs::titleAnimAlpha(0.25, 10.0, true, false), 0.5, 1e-12, "anim in mid");
  expectNear(vs::titleAnimAlpha(1.0, 10.0, true, false), 1.0, 1e-12, "anim in done");
  expectNear(vs::titleAnimAlpha(9.75, 10.0, false, true), 0.5, 1e-12, "anim out mid");
  expectNear(vs::titleAnimAlpha(5.0, 10.0, true, true), 1.0, 1e-12, "both mid");

  expectNear(vs::transitionFadeSourceStart(2.0, 4.0, 1.0), 5.5, 1e-12, "fade src start 1x");
  expectNear(vs::transitionFadeSourceStart(1.0, 2.0, 2.0), 4.0, 1e-12, "fade src start 2x");

  {
    ClipMask m;
    m.enabled = true;
    m.kind = QStringLiteral("ellipse");
    const QString vf = vs::clipMaskVf(m);
    expect(vf.contains(QLatin1String("geq=lum=")), "mask geq");
    expect(vf.contains(QLatin1String("hypot")), "ellipse hypot");
  }
  {
    ClipMask off;
    expect(vs::clipMaskVf(off).isEmpty(), "mask off empty");
  }

  expectNear(vs::clipAudioGain(1.0, 5.0, 1.0, 0.0, 0.0), 1.0, 1e-12, "unity mid clip");
  expectNear(vs::clipAudioGain(1.0, 5.0, 0.5, 0.0, 0.0), 0.5, 1e-12, "volume scales");
  expectNear(vs::clipAudioGain(0.0, 4.0, 1.0, 1.0, 0.0), 0.0, 1e-12, "fade in start silent");
  expectNear(vs::clipAudioGain(0.5, 4.0, 1.0, 1.0, 0.0), 0.5, 1e-12, "fade in mid");
  expectNear(vs::clipAudioGain(1.0, 4.0, 1.0, 1.0, 0.0), 1.0, 1e-12, "fade in done");
  expectNear(vs::clipAudioGain(3.5, 4.0, 1.0, 0.0, 1.0), 0.5, 1e-12, "fade out mid");
  expectNear(vs::clipAudioGain(4.0, 4.0, 1.0, 0.0, 1.0), 0.0, 1e-12, "fade out end");
  expectNear(vs::clipAudioGain(-0.1, 4.0, 1.0, 0.0, 0.0), 0.0, 1e-12, "before clip silent");
  expectNear(vs::clipAudioGain(4.1, 4.0, 1.0, 0.0, 0.0), 0.0, 1e-12, "after clip silent");

  {
    TimelineClip video;
    video.id = QStringLiteral("v");
    video.path = QStringLiteral("/tmp/v.mp4");
    video.track = 0;
    video.start = 0;
    video.duration = 10;
    video.volume = 1.0;
    TimelineClip bed;
    bed.id = QStringLiteral("a");
    bed.path = QStringLiteral("/tmp/bed.wav");
    bed.track = 2;
    bed.start = 2;
    bed.sourceIn = 1;
    bed.duration = 4;
    bed.volume = 0.5;
    TimelineClip sameAsVideo;
    sameAsVideo.id = QStringLiteral("linked-a");
    sameAsVideo.path = QStringLiteral("/tmp/v.mp4");
    sameAsVideo.track = 2;
    sameAsVideo.start = 0;
    sameAsVideo.duration = 10;
    QVector<TimelineTrack> tracks{{0, QStringLiteral("video"), false, false},
                                  {2, QStringLiteral("audio"), false, false}};
    const auto none =
        vs::extraAudioCuesAt(1.0, 1.0, {video, sameAsVideo}, tracks, QStringLiteral("/tmp/v.mp4"));
    expect(none.isEmpty(), "skip extra whose path is the video master");
    const auto cues =
        vs::extraAudioCuesAt(3.0, 3.0, {video, bed}, tracks, QStringLiteral("/tmp/v.mp4"));
    expect(cues.size() == 1, "one bed overlapping");
    if (!cues.isEmpty()) {
      expect(cues[0].path == QLatin1String("/tmp/bed.wav"), "bed path");
      expectNear(cues[0].sourceTime, 2.0, 1e-12, "sourceIn + (t-start)");
      expectNear(cues[0].delay, -1.0, 1e-12, "delay = sourceTime - videoSourceTime");
      expectNear(cues[0].gain, 0.5, 1e-12, "clip volume");
    }
    tracks[1].muted = true;
    expect(vs::extraAudioCuesAt(3.0, 3.0, {video, bed}, tracks, QStringLiteral("/tmp/v.mp4"))
               .isEmpty(),
           "muted audio track omitted");
    tracks[1].muted = false;
    const auto gapCues = vs::extraAudioCuesAt(3.0, 0.0, {bed}, tracks, QString());
    expect(gapCues.size() == 1, "hueco: bed no se omite con videoPath vacío");
    if (!gapCues.isEmpty()) {
      expect(gapCues[0].path == QLatin1String("/tmp/bed.wav"), "hueco bed path");
      expectNear(gapCues[0].sourceTime, 2.0, 1e-12, "hueco source time");
    }
    const auto bgSkip =
        vs::extraAudioCuesAt(3.0, 0.0, {bed}, tracks, QStringLiteral("/tmp/bg-loop.mp4"));
    expect(bgSkip.size() == 1, "fondo vídeo no oculta un bed distinto");
    TimelineClip bed2;
    bed2.id = QStringLiteral("a2");
    bed2.path = QStringLiteral("/tmp/bed2.wav");
    bed2.track = 3;
    bed2.start = 0;
    bed2.sourceIn = 0;
    bed2.duration = 8;
    bed2.volume = 1.0;
    QVector<TimelineTrack> twoA{{0, QStringLiteral("video"), false, false},
                                {2, QStringLiteral("audio"), false, false},
                                {3, QStringLiteral("audio"), false, false}};
    const auto both =
        vs::extraAudioCuesAt(3.0, 3.0, {video, bed, bed2}, twoA, QStringLiteral("/tmp/v.mp4"));
    expect(both.size() == 2, "two overlapping +A tracks both mix");
    TimelineClip linkedMaster;
    linkedMaster.id = QStringLiteral("linked-master");
    linkedMaster.path = QStringLiteral("/proxies/v.mp4");
    linkedMaster.masterPath = QStringLiteral("/tmp/v.mp4");
    linkedMaster.track = 2;
    linkedMaster.start = 0;
    linkedMaster.duration = 10;
    expect(
        vs::extraAudioCuesAt(1.0, 1.0, {video, linkedMaster}, tracks, QStringLiteral("/tmp/v.mp4"))
            .isEmpty(),
        "linked A/V via masterPath is not double-mixed");
  }

  expect(vs::extraAudioMixSig(QStringLiteral("/tmp/bed.wav"), 0.5, 1.0) ==
             vs::extraAudioMixSig(QStringLiteral("/tmp/bed.wav"), 0.504, 1.001),
         "mix sig rounds gains (not source time)");
  expect(vs::extraAudioMixSig(QStringLiteral("/a"), 1.0, 1.0) !=
             vs::extraAudioMixSig(QStringLiteral("/b"), 1.0, 1.0),
         "mix sig includes path");
  expect(!vs::extraAudioSourceJumped(1.00, 1.03), "play tick is not a seek");
  expect(!vs::extraAudioSourceJumped(1.00, 1.40), "slow poll still play");
  expect(vs::extraAudioSourceJumped(1.00, 2.00), "forward seek jumps");
  expect(vs::extraAudioSourceJumped(5.00, 1.00), "backward seek jumps");
  expect(!vs::previewDownscaleMaster(QStringLiteral("/tmp/bed.mp3")),
         "mp3 no lleva vf=scale (rompe el AO)");
  expect(!vs::previewDownscaleMaster(QStringLiteral("/home/u/song.wav")), "wav tampoco");
  expect(vs::previewDownscaleMaster(QStringLiteral("/tmp/clip.mp4")),
         "master de vídeo sí se escala a 540p");
  expect(!vs::previewDownscaleMaster(QStringLiteral("/data/proxies/a1.mp4")),
         "proxy de studio no se vuelve a escalar");
  expect(vs::previewVideoFilterChain(QString(), false).isEmpty(),
         "sin downscale, vf vacío se queda vacío");
  expect(vs::previewVideoFilterChain(QString(), true) == QLatin1String("scale=-2:540"),
         "master de vídeo vacío aún escala");

  expect(vs::extraAudioLavfiGraph({}, 1.0).contains(QLatin1String("amix=inputs=1")),
         "no extras: mix 1");
  {
    vs::ExtraAudioCue a;
    a.path = QStringLiteral("/a.wav");
    a.sourceTime = 1.5;
    a.delay = 0.0;
    a.gain = 0.5;
    vs::ExtraAudioCue b;
    b.path = QStringLiteral("/b.wav");
    b.sourceTime = 0.0;
    b.delay = -1.5;
    b.gain = 1.0;
    const QString g = vs::extraAudioLavfiGraph({a, b}, 0.8);
    expect(g.contains(QLatin1String("aid2")), "second extra");
    expect(g.contains(QLatin1String("aid3")), "third aid is extra 2");
    expect(g.contains(QLatin1String("amix=inputs=3")), "primary + 2 extras");
    expect(g.contains(QLatin1String("normalize=0")), "amix keeps full track levels");
    expect(g.contains(QLatin1String("aresample=48000")), "same rate before amix");
    expect(g.contains(QLatin1String("adelay=1500|1500")), "align extra PTS to video clock");
  }
  {
    vs::ExtraAudioCue z;
    z.path = QStringLiteral("/a.wav");
    z.sourceTime = 0;
    z.delay = 0;
    const QString g0 = vs::extraAudioLavfiGraph({z}, 1.0);
    expect(!g0.contains(QLatin1String("adelay=")), "t=0 does not delay extras");
    expect(g0.contains(QLatin1String("normalize=0")), "t=0 still mixes at full level");
  }

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok preview_effects_test\n");
  return 0;
}
