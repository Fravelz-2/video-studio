#include "ui/TimelineLane.h"
#include "ui/TimelineDrop.h"
#include "ui/EditHistory.h"
#include "ui/LruOrder.h"

#include <cstdio>
#include <cmath>

static int g_fails = 0;

static void expectTrue(bool v, const char *msg) {
  if (v)
    return;
  std::fprintf(stderr, "FAIL %s\n", msg);
  ++g_fails;
}

static void expectInt(int got, int want, const char *msg) {
  if (got == want)
    return;
  std::fprintf(stderr, "FAIL %s (got %d want %d)\n", msg, got, want);
  ++g_fails;
}

static void expectNear(double got, double want, const char *msg) {
  if (std::fabs(got - want) < 1e-9)
    return;
  std::fprintf(stderr, "FAIL %s (got %.4f want %.4f)\n", msg, got, want);
  ++g_fails;
}

static QVector<TimelineTrackRef> avTracks() {
  return {{0, QStringLiteral("video")}, {2, QStringLiteral("audio")}};
}

int main() {
  TimelineInterval a{QStringLiteral("a"), 0, 0.0, 10.0};
  TimelineInterval b{QStringLiteral("b"), 0, 5.0, 10.0};
  TimelineInterval c{QStringLiteral("c"), 0, 10.0, 5.0};
  expectTrue(timelineIntervalsOverlap(a, b), "5s overlap");
  expectTrue(!timelineIntervalsOverlap(a, c), "touching end==start is not overlap");

  QVector<TimelineInterval> occ{a};
  auto free = resolveLane(c, occ, avTracks(), QStringLiteral("video"), 0, 6, 3);
  expectInt(free.trackId, 0, "gap after a stays on track 0");
  expectTrue(!free.createdTrack, "no new track for gap");

  TimelineInterval drop{QStringLiteral("d"), 0, 2.0, 8.0};
  auto hit = resolveLane(drop, occ, avTracks(), QStringLiteral("video"), 0, 6, 3);
  expectInt(hit.trackId, 3, "overlap creates next video id");
  expectTrue(hit.createdTrack, "createdTrack");
  expectNear(hit.start, 2.0, "time unchanged when creating lane");

  TimelineInterval sameId{QStringLiteral("a"), 0, 2.0, 8.0};
  auto self = resolveLane(sameId, occ, avTracks(), QStringLiteral("video"), 0, 6, 3);
  expectInt(self.trackId, 0, "ignore self id when moving");
  expectTrue(!self.createdTrack, "moving self does not spawn");

  QVector<TimelineTrackRef> tracksWithLockedLane{
      {0, QStringLiteral("video"), false},
      {3, QStringLiteral("video"), true},
      {4, QStringLiteral("video"), false},
      {2, QStringLiteral("audio"), false},
  };
  QVector<TimelineInterval> lockedLaneOccupied{
      {QStringLiteral("preferred-blocker"), 0, 0.0, 10.0},
  };
  TimelineInterval lockedLaneDrop{QStringLiteral("locked-lane-drop"), 0, 2.0, 3.0};
  auto unlocked = resolveLane(lockedLaneDrop, lockedLaneOccupied, tracksWithLockedLane,
                              QStringLiteral("video"), 0, 6, 5);
  expectInt(unlocked.trackId, 4, "overlap skips locked alternate lane");
  expectTrue(!unlocked.createdTrack, "unlocked existing lane avoids new track");

  QVector<TimelineInterval> lockedPreferredOccupied{
      {QStringLiteral("locked-preferred-blocker"), 3, 0.0, 10.0},
  };
  auto fromLockedPreferred = resolveLane(lockedLaneDrop, lockedPreferredOccupied,
                                         tracksWithLockedLane, QStringLiteral("video"), 3, 6, 5);
  expectTrue(fromLockedPreferred.trackId != 3, "locked preferred lane is never selected");
  expectTrue(!fromLockedPreferred.createdTrack, "locked preferred uses an unlocked existing lane");

  QVector<TimelineTrackRef> full = avTracks();
  for (int i = 0; i < 5; ++i)
    full.push_back({10 + i, QStringLiteral("video")});
  QVector<TimelineInterval> packed;
  for (const TimelineTrackRef &t : full) {
    if (t.type == QLatin1String("video"))
      packed.push_back({QStringLiteral("x%1").arg(t.id), t.id, 0.0, 20.0});
  }
  TimelineInterval overflow{QStringLiteral("z"), 0, 1.0, 5.0};
  auto mag = resolveLane(overflow, packed, full, QStringLiteral("video"), 0, 6, 99);
  expectTrue(!mag.createdTrack, "at cap do not create");
  expectInt(mag.trackId, 0, "stay on preferred");
  expectNear(mag.start, 20.0, "magnet after occupant on preferred");

  QVector<TimelineInterval> nearestGap{
      {QStringLiteral("near-left"), 0, 0.0, 5.0},
      {QStringLiteral("near-right"), 0, 10.0, 10.0},
  };
  TimelineInterval nearDrop{QStringLiteral("near-drop"), 0, 12.0, 4.0};
  expectNear(magnetStartOnTrack(nearDrop, nearestGap, 0), 6.0, "magnet chooses nearest valid gap");

  QVector<TimelineInterval> tiedGap{{QStringLiteral("tie"), 0, 10.0, 2.0}};
  TimelineInterval tiedDrop{QStringLiteral("tie-drop"), 0, 10.0, 2.0};
  expectNear(magnetStartOnTrack(tiedDrop, tiedGap, 0), 12.0, "magnet tie prefers later gap");

  QVector<TimelineInterval> unordered{
      {QStringLiteral("late"), 0, 10.0, 10.0},
      {QStringLiteral("early"), 0, 0.0, 10.0},
  };
  TimelineInterval unorderedDrop{QStringLiteral("unordered-drop"), 0, 1.0, 5.0};
  const double unorderedStart = magnetStartOnTrack(unorderedDrop, unordered, 0);
  expectNear(unorderedStart, 20.0, "magnet is independent of occupied order");
  TimelineInterval unorderedResult = unorderedDrop;
  unorderedResult.start = unorderedStart;
  for (const TimelineInterval &o : unordered)
    expectTrue(!timelineIntervalsOverlap(unorderedResult, o),
               "magnet result never overlaps occupied clip");

  TimelineInterval trimMe{QStringLiteral("t"), 0, 0.0, 12.0};
  QVector<TimelineInterval> right{{QStringLiteral("n"), 0, 10.0, 4.0}};
  clampTrimToNeighbors(&trimMe, right);
  expectNear(trimMe.duration, 10.0, "trim-right clamped to neighbor");

  TimelineInterval leftTrim{QStringLiteral("left-trim"), 0, 5.0, 10.0};
  QVector<TimelineInterval> left{{QStringLiteral("left"), 0, 2.0, 6.0}};
  const double leftTrimDelta = clampTrimToNeighbors(&leftTrim, left);
  expectNear(leftTrim.start, 8.0, "trim-left starts after neighbor");
  expectNear(leftTrim.duration, 7.0, "trim-left preserves original right edge");
  expectNear(leftTrimDelta, 3.0, "trim-left reports source-in delta");

  TimelineInterval bilateralTrim{QStringLiteral("bilateral"), 0, 5.0, 10.0};
  QVector<TimelineInterval> both{
      {QStringLiteral("right-first"), 0, 12.0, 8.0},
      {QStringLiteral("left-second"), 0, 2.0, 6.0},
  };
  clampTrimToNeighbors(&bilateralTrim, both);
  expectNear(bilateralTrim.start, 8.0, "bilateral trim clamps left edge");
  expectNear(bilateralTrim.duration, 4.0, "bilateral trim clamps both edges");

  // sequenceTrackId: programa (0) gana; si vacío, primera video con clips.
  QVector<TimelineTrackRef> multiV{
      {0, QStringLiteral("video")},
      {3, QStringLiteral("video")},
      {2, QStringLiteral("audio")},
  };
  expectInt(sequenceTrackId({}, multiV), 0, "empty clips -> track 0");
  QVector<TimelineInterval> onZero{{QStringLiteral("v0"), 0, 1.0, 4.0}};
  expectInt(sequenceTrackId(onZero, multiV), 0, "clips on 0 -> track 0");
  QVector<TimelineInterval> onlyExtra{{QStringLiteral("vx"), 3, 1.0, 4.0}};
  expectInt(sequenceTrackId(onlyExtra, multiV), 3, "only extra video -> that track");
  QVector<TimelineInterval> audioOnly{{QStringLiteral("a"), 2, 0.0, 2.0}};
  expectInt(sequenceTrackId(audioOnly, multiV), 0, "audio only -> track 0");

  // Play desde hueco: next clip en pista efectiva (layout como captura).
  const int seq = sequenceTrackId(onlyExtra, multiV);
  expectInt(seq, 3, "seq track for gap jump");
  double next = -1.0;
  const double playhead = 0.0;
  for (const TimelineInterval &c : onlyExtra) {
    if (c.track != seq)
      continue;
    if (c.start > playhead + 1e-3 && (next < 0 || c.start < next))
      next = c.start;
  }
  expectNear(next, 1.0, "Play en hueco salta al clip en pista extra");

  QVector<TimelineInterval> liftSrc{
      {QStringLiteral("keep-early"), 0, 0.0, 2.0},
      {QStringLiteral("gone"), 0, 2.0, 3.0},
      {QStringLiteral("keep-late"), 0, 5.0, 2.0},
  };
  const auto lifted = liftRemoveIds(liftSrc, {QStringLiteral("gone")});
  expectInt(lifted.size(), 2, "lift drops the selected id");
  expectNear(lifted[1].start, 5.0, "lift leaves later clip where it was");
  expectTrue(lifted[0].id == QLatin1String("keep-early"), "lift keeps earlier clip");

  QVector<TimelineTrackRef> stacked{
      {0, QStringLiteral("video")},
      {3, QStringLiteral("video")},
      {2, QStringLiteral("audio")},
      {4, QStringLiteral("audio")},
  };
  std::sort(stacked.begin(), stacked.end(), timelineTrackOrderLess<TimelineTrackRef>);
  expectInt(stacked[0].id, 3, "extra video stacks above program");
  expectInt(stacked[1].id, 0, "program video is the bottom video row");
  expectInt(stacked[2].id, 2, "A1 sits under V1");
  expectInt(stacked[3].id, 4, "A2 is below A1");
  expectTrue(trackHeaderLabel(stacked, 0) == QStringLiteral("Vídeo 2"),
             "top extra video is Vídeo 2");
  expectTrue(trackHeaderLabel(stacked, 1) == QStringLiteral("Vídeo 1"), "bottom video is Vídeo 1");
  expectTrue(trackHeaderLabel(stacked, 2) == QStringLiteral("Audio 1"), "A1 label");
  expectTrue(trackHeaderLabel(stacked, 3) == QStringLiteral("Audio 2"), "A2 label");
  expectInt(firstUnlockedAudioTrack(stacked), 2, "first unlocked audio is A1");

  const LinkedAvPlan onProgram = planLinkedAv(true, true, 0, true, 2);
  expectTrue(onProgram.link && !onProgram.audioOnly, "video on V1 links A/V");
  expectInt(onProgram.videoTrack, 0, "video stays on dest");
  expectInt(onProgram.audioTrack, 2, "audio goes to unlocked A");

  const LinkedAvPlan onExtra = planLinkedAv(true, true, 3, true, 2);
  expectTrue(onExtra.link, "video on extra +V still splits audio");
  expectInt(onExtra.videoTrack, 3, "extra video dest");
  expectInt(onExtra.audioTrack, 2, "audio still on A1");

  const LinkedAvPlan audioFile = planLinkedAv(false, true, 2, false, 2);
  expectTrue(audioFile.audioOnly && !audioFile.link, "wav/mp3 is audio-only");
  expectInt(audioFile.audioTrack, 2, "audio file stays on audio dest");

  const LinkedAvPlan audioOnVideo = planLinkedAv(false, true, 0, true, 2);
  expectTrue(audioOnVideo.audioOnly && !audioOnVideo.link,
             "audio dropped on V still stays audio-only");
  expectInt(audioOnVideo.audioTrack, 2, "audio dropped on V uses unlocked A");

  const LinkedAvPlan videoSilent = planLinkedAv(true, false, 0, true, 2);
  expectTrue(!videoSilent.link && !videoSilent.audioOnly, "video without audio does not spawn +A");
  expectInt(videoSilent.videoTrack, 0, "silent video stays on dest");

  const LinkedAvPlan noAudioLane = planLinkedAv(true, true, 0, true, -1);
  expectTrue(!noAudioLane.link && noAudioLane.videoTrack == 0, "no audio lane → video only");

  const MediaStreams mp3ViaProxy = guessMediaStreams(
      QStringLiteral("/data/proxies/c442fc6a.mp4"),
      QStringLiteral("/data/uploads/c442fc6a_song.mp3"), QStringLiteral("Video by elijah.mp3"));
  expectTrue(!mp3ViaProxy.hasVideo && mp3ViaProxy.hasAudio,
             "mp3 master stays audio-only even if the proxy is .mp4");
  const LinkedAvPlan fromGuess =
      planLinkedAv(mp3ViaProxy.hasVideo, mp3ViaProxy.hasAudio, 0, true, 2);
  expectTrue(fromGuess.audioOnly && !fromGuess.link, "guessed mp3 does not create a video clip");

  const MediaStreams wav =
      guessMediaStreams(QStringLiteral("/tmp/bed.wav"), QString(), QStringLiteral("bed.wav"));
  expectTrue(!wav.hasVideo && wav.hasAudio, "wav preview is audio-only");

  const MediaStreams mp4 = guessMediaStreams(
      QStringLiteral("/tmp/clip.mp4"), QStringLiteral("/tmp/clip.mp4"), QStringLiteral("clip.mp4"));
  expectTrue(mp4.hasVideo && mp4.hasAudio, "mp4 container guesses A/V until probe says otherwise");

  expectTrue(nameLooksLikeImage(QStringLiteral("/tmp/foto.png")), "png is image");
  expectTrue(nameLooksLikeImage(QStringLiteral("Foto.JPEG")), "jpeg is image");
  expectTrue(!nameLooksLikeImage(QStringLiteral("/tmp/clip.mp4")), "mp4 is not image");
  const MediaStreams png = guessMediaStreams(
      QStringLiteral("/tmp/foto.png"), QStringLiteral("/tmp/foto.png"), QStringLiteral("foto.png"));
  expectTrue(png.hasVideo && !png.hasAudio, "png is video still without audio");
  const LinkedAvPlan pngPlan = planLinkedAv(png.hasVideo, png.hasAudio, 0, true, 2);
  expectTrue(!pngPlan.link && !pngPlan.audioOnly, "png does not spawn +A");
  expectTrue(clipLooksLikeStill(QStringLiteral("/tmp/foto.png"), QStringLiteral("/tmp/foto.png"),
                                QStringLiteral("foto.png")),
             "png clip is still");
  expectTrue(!clipLooksLikeStill(QStringLiteral("/tmp/clip.mp4"), QStringLiteral("/tmp/clip.mp4"),
                                 QStringLiteral("clip.mp4")),
             "mp4 clip is not still");
  expectTrue(!clipLooksLikeStill(QStringLiteral("/data/proxies/x.mp4"),
                                 QStringLiteral("/data/uploads/song.mp3"),
                                 QStringLiteral("song.mp3")),
             "proxied mp3 is not still");

  TimelineInterval gapDrop{QStringLiteral("lib"), 0, 10.0, 5.0};
  auto place = vs::planDrop(gapDrop, occ, avTracks(), QStringLiteral("video"), 0, 6, 3);
  expectInt(int(place.kind), int(vs::DropKind::Place), "free gap is Place");
  expectTrue(!place.createdTrack, "Place does not create");
  expectNear(place.start, 10.0, "Place keeps drop time");

  TimelineInterval overlapDrop{QStringLiteral("lib-over"), 0, 2.0, 8.0};
  auto neu = vs::planDrop(overlapDrop, occ, avTracks(), QStringLiteral("video"), 0, 6, 3);
  expectInt(int(neu.kind), int(vs::DropKind::NewTrack), "overlap under cap is NewTrack");
  expectTrue(neu.createdTrack, "NewTrack sets createdTrack");
  expectNear(neu.start, 2.0, "NewTrack keeps time");
  expectInt(neu.aimTrack, 0, "aim stays on hovered track");
  expectInt(neu.trackId, 3, "new lane id is nextTrackId");

  auto magPlan = vs::planDrop(overflow, packed, full, QStringLiteral("video"), 0, 6, 99);
  expectInt(int(magPlan.kind), int(vs::DropKind::Magnet), "cap 6 is Magnet");
  expectTrue(!magPlan.createdTrack, "Magnet does not create");
  expectNear(magPlan.start, 20.0, "Magnet uses nearest gap");

  QVector<TimelineTrackRef> lockedPreferred{
      {0, QStringLiteral("video"), true},
      {4, QStringLiteral("video"), false},
      {2, QStringLiteral("audio"), false},
  };
  TimelineInterval ontoLock{QStringLiteral("onto-lock"), 0, 2.0, 3.0};
  auto blocked = vs::planDrop(ontoLock, {}, lockedPreferred, QStringLiteral("video"), 0, 6, 5);
  expectInt(int(blocked.kind), int(vs::DropKind::Blocked), "drop on locked track is Blocked");
  expectInt(blocked.aimTrack, 0, "Blocked keeps hovered track");
  expectTrue(vs::dropPlanLabel(vs::DropKind::Blocked, true) == QStringLiteral("Pista bloqueada"),
             "Blocked copy");
  expectTrue(vs::dropPlanLabel(vs::DropKind::Magnet, true) == QStringLiteral("Sin hueco (tope 6)"),
             "Magnet copy");

  expectInt(vs::insertedTrackRow(avTracks(), {3, QStringLiteral("video"), false}), 0,
            "new video row stacks above V1");
  expectInt(vs::insertedTrackRow(avTracks(), {3, QStringLiteral("audio"), false}), 2,
            "new audio row sits under A1");

  vs::EditHistory<int> hist;
  expectTrue(!hist.canUndo() && !hist.canRedo(), "empty history");
  int cur = 1;
  hist.push(cur);
  cur = 2;
  expectTrue(hist.undo(cur), "undo to 1");
  expectInt(cur, 1, "undo restores");
  expectTrue(hist.canRedo(), "redo available");
  expectTrue(hist.redo(cur), "redo to 2");
  expectInt(cur, 2, "redo restores");
  hist.push(cur);
  cur = 3;
  hist.push(cur);
  cur = 4;
  hist.undo(cur);
  hist.push(cur);
  cur = 5;
  expectTrue(!hist.canRedo(), "push after undo clears redo");

  QQueue<QString> lru;
  vs::lruRecordKey(lru, QStringLiteral("a"));
  vs::lruRecordKey(lru, QStringLiteral("b"));
  vs::lruRecordKey(lru, QStringLiteral("a"));
  expectInt(lru.size(), 2, "lru re-touch does not duplicate");
  expectTrue(lru.head() == QLatin1String("b"), "oldest key stays head");
  expectTrue(lru.back() == QLatin1String("a"), "re-touched key is newest");

  if (g_fails) {
    std::fprintf(stderr, "%d test(s) failed\n", g_fails);
    return 1;
  }
  std::fprintf(stdout, "ok timeline_lane_test\n");
  return 0;
}
