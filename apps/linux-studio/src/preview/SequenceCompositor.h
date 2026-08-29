#pragma once

#include "ui/CompositionResolve.h"
#include "ui/ProjectSession.h"

#include <QImage>
#include <QPixmap>
#include <QWidget>

class DecoderSlot;
class TimelineMediaCache;

/// Sequence-mode compositor: xfade and PiP extras (filmstrip frames). Base video is libmpv.
class SequenceCompositor : public QWidget {
  Q_OBJECT
public:
  explicit SequenceCompositor(QWidget *parent = nullptr);
  void setCache(TimelineMediaCache *cache);
  void setResolved(const vs::ResolvedFrame &frame, const QVector<TimelineClip> &clips);
  void setLook(const ProjectLook &look);
  void setBackground(const ProjectBackground &bg, const QPixmap &image);
  void setEnabledCompositor(bool on);
  /// When true, skip the opaque well and the base video layer so libmpv shows through.
  void setLiveBaseFromPlayer(bool on);

protected:
  void paintEvent(QPaintEvent *event) override;

private:
  QRect layerRect(const ClipTransform &xf) const;
  QImage layerImage(const vs::ResolvedLayer &layer, const QVector<TimelineClip> &clips);

  vs::ResolvedFrame m_frame;
  QVector<TimelineClip> m_clips;
  DecoderSlot *m_slot = nullptr;
  ProjectBackground m_bg;
  ProjectLook m_look;
  QPixmap m_bgImage;
  bool m_on = false;
  bool m_liveBase = false;
};
