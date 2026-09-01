#include "ui/CapturePanel.h"
#include "engine/EngineBridge.h"
#include "ui/CaptureBackend.h"
#include "ui/CapturePreviewFrame.h"
#include "ui/PortalScreencast.h"
#include "ui/Theme.h"
#include "ui/ToggleSwitch.h"

#include <QAbstractButton>
#include <QAction>
#include <QButtonGroup>
#include <QCursor>
#include <QDateTime>
#include <QDir>
#include <QFileInfo>
#include <QFrame>
#include <QFutureWatcher>
#include <QtConcurrent>
#include <QGuiApplication>
#include <QHBoxLayout>
#include <QHideEvent>
#include <QLabel>
#include <QMenu>
#include <QMessageBox>
#include <QPoint>
#include <QProcess>
#include <QPushButton>
#include <QScreen>
#include <QScrollArea>
#include <QShowEvent>
#include <QSignalBlocker>
#include <QSpinBox>
#include <QStyle>
#include <QTimer>
#include <QToolButton>
#include <QVBoxLayout>

#include <csignal>
#include <fcntl.h>
#include <unistd.h>

namespace {

/// Presupuesto de parada, igual que antes pero repartido en timers en vez de
/// waitForFinished: SIGINT/terminate -> terminate -> kill.
constexpr int kCaptureStopGraceMs = 8000;
constexpr int kCaptureTerminateGraceMs = 3000;
constexpr int kCaptureKillGraceMs = 2000;

QFrame *makeCard(QWidget *parent) {
  auto *card = new QFrame(parent);
  card->setObjectName(QStringLiteral("CaptureCard"));
  return card;
}

QPushButton *makeChip(const QString &text, int seconds, QWidget *parent) {
  auto *btn = new QPushButton(text, parent);
  btn->setObjectName(QStringLiteral("CaptureChip"));
  btn->setCheckable(true);
  btn->setProperty("countdown", seconds);
  return btn;
}

void polishButton(QWidget *w) {
  if (!w)
    return;
  w->style()->unpolish(w);
  w->style()->polish(w);
  w->update();
}

} // namespace

CapturePanel::CapturePanel(QWidget *parent) : QWidget(parent) {
  auto *root = new QVBoxLayout(this);
  root->setContentsMargins(0, 0, 0, 0);
  root->setSpacing(0);

  auto *scroll = new QScrollArea(this);
  scroll->setWidgetResizable(true);
  scroll->setFrameShape(QFrame::NoFrame);
  auto *inner = new QWidget(scroll);
  auto *lay = new QVBoxLayout(inner);
  lay->setContentsMargins(10, 10, 10, 10);
  lay->setSpacing(10);

  auto *intro = new QLabel(
      QStringLiteral("Graba la pantalla. Al terminar se importa y se abre Auto."), inner);
  intro->setObjectName(QStringLiteral("MutedLabel"));
  intro->setWordWrap(true);
  lay->addWidget(intro);

  auto *camCard = makeCard(inner);
  auto *camLay = new QVBoxLayout(camCard);
  camLay->setContentsMargins(10, 10, 10, 10);
  camLay->setSpacing(8);
  auto *camHead = new QHBoxLayout();
  camHead->setSpacing(8);
  auto *camText = new QVBoxLayout();
  camText->setContentsMargins(0, 0, 0, 0);
  camText->setSpacing(2);
  auto *camTitle = new QLabel(QStringLiteral("Cámara"), camCard);
  camTitle->setObjectName(QStringLiteral("CaptureCardTitle"));
  m_camStatus = new QLabel(QStringLiteral("Desactivada"), camCard);
  m_camStatus->setObjectName(QStringLiteral("MutedLabel"));
  camText->addWidget(camTitle);
  camText->addWidget(m_camStatus);
  m_camToggle = new ToggleSwitch(camCard);
  m_camToggle->setToolTip(QStringLiteral("Vista previa de la webcam"));
  m_camToggle->setAccessibleName(QStringLiteral("Cámara"));
  camHead->addLayout(camText, 1);
  camHead->addWidget(m_camToggle, 0, Qt::AlignRight | Qt::AlignVCenter);
  camLay->addLayout(camHead);
  m_camPreview = new CapturePreviewFrame(CapturePreviewRole::Camera, camCard);
  camLay->addWidget(m_camPreview, 1);

  auto *screenCard = makeCard(inner);
  auto *screenLay = new QVBoxLayout(screenCard);
  screenLay->setContentsMargins(10, 10, 10, 10);
  screenLay->setSpacing(8);
  auto *screenHead = new QHBoxLayout();
  screenHead->setSpacing(8);
  auto *screenText = new QVBoxLayout();
  screenText->setContentsMargins(0, 0, 0, 0);
  screenText->setSpacing(2);
  auto *screenTitle = new QLabel(QStringLiteral("Pantalla"), screenCard);
  screenTitle->setObjectName(QStringLiteral("CaptureCardTitle"));
  m_screenStatus = new QLabel(QStringLiteral("Elige una pantalla para grabar"), screenCard);
  m_screenStatus->setObjectName(QStringLiteral("MutedLabel"));
  m_screenStatus->setWordWrap(true);
  screenText->addWidget(screenTitle);
  screenText->addWidget(m_screenStatus);
  m_pickScreen = new QPushButton(QStringLiteral("Elegir pantalla"), screenCard);
  m_pickScreen->setObjectName(QStringLiteral("CaptureGhost"));
  screenHead->addLayout(screenText, 1);
  screenHead->addWidget(m_pickScreen, 0, Qt::AlignRight | Qt::AlignTop);
  screenLay->addLayout(screenHead);
  m_screenPreview = new CapturePreviewFrame(CapturePreviewRole::Screen, screenCard);
  screenLay->addWidget(m_screenPreview, 1);
  lay->addWidget(screenCard, 2);

  auto *micCard = makeCard(inner);
  auto *micLay = new QVBoxLayout(micCard);
  micLay->setContentsMargins(10, 10, 10, 10);
  micLay->setSpacing(6);
  auto *micHead = new QHBoxLayout();
  auto *micText = new QVBoxLayout();
  micText->setContentsMargins(0, 0, 0, 0);
  micText->setSpacing(2);
  auto *micTitle = new QLabel(QStringLiteral("Micrófono"), micCard);
  micTitle->setObjectName(QStringLiteral("CaptureCardTitle"));
  m_audioHint = new QLabel(QStringLiteral("Se graba el micrófono por defecto"), micCard);
  m_audioHint->setObjectName(QStringLiteral("MutedLabel"));
  m_audioHint->setWordWrap(true);
  micText->addWidget(micTitle);
  micText->addWidget(m_audioHint);
  m_micToggle = new ToggleSwitch(micCard);
  m_micToggle->setToolTip(QStringLiteral("Grabar el micrófono en el archivo"));
  m_micToggle->setAccessibleName(QStringLiteral("Micrófono"));
  m_micToggle->setChecked(true);
  micHead->addLayout(micText, 1);
  micHead->addWidget(m_micToggle, 0, Qt::AlignRight | Qt::AlignVCenter);
  micLay->addLayout(micHead);

  auto *optBtn = new QToolButton(inner);
  optBtn->setObjectName(QStringLiteral("CaptureOptionsToggle"));
  optBtn->setText(QStringLiteral("Opciones"));
  optBtn->setCheckable(true);
  optBtn->setChecked(false);
  optBtn->setToolButtonStyle(Qt::ToolButtonTextBesideIcon);
  optBtn->setArrowType(Qt::RightArrow);
  optBtn->setAutoRaise(true);
  optBtn->setCursor(Qt::PointingHandCursor);
  optBtn->setAccessibleName(QStringLiteral("Opciones de grabación"));

  auto *optWrap = new QWidget(inner);
  optWrap->setVisible(false);
  auto *optLay = new QVBoxLayout(optWrap);
  optLay->setContentsMargins(0, 0, 0, 0);
  optLay->setSpacing(10);
  optLay->addWidget(camCard, 1);
  optLay->addWidget(micCard);

  auto *countTitle = new QLabel(QStringLiteral("Cuenta atrás"), optWrap);
  countTitle->setObjectName(QStringLiteral("CaptureCardTitle"));
  optLay->addWidget(countTitle);
  auto *chipRow = new QHBoxLayout();
  chipRow->setSpacing(6);
  m_countGroup = new QButtonGroup(this);
  m_countGroup->setExclusive(true);
  const struct {
    const char *label;
    int seconds;
  } chips[] = {{"0 s", 0}, {"3 s", 3}, {"5 s", 5}, {"10 s", 10}};
  for (const auto &chip : chips) {
    auto *btn = makeChip(QString::fromLatin1(chip.label), chip.seconds, optWrap);
    m_countGroup->addButton(btn);
    chipRow->addWidget(btn);
    if (chip.seconds == 3)
      btn->setChecked(true);
  }
  auto *custom = makeChip(QStringLiteral("Personalizado"), -1, optWrap);
  m_countGroup->addButton(custom);
  chipRow->addWidget(custom, 1);
  optLay->addLayout(chipRow);
  m_customCount = new QSpinBox(optWrap);
  m_customCount->setRange(1, 60);
  m_customCount->setValue(15);
  m_customCount->setSuffix(QStringLiteral(" s"));
  m_customCount->setVisible(false);
  m_customCount->setToolTip(QStringLiteral("Segundos de cuenta atrás"));
  optLay->addWidget(m_customCount);

  m_start = new QPushButton(inner);
  m_start->setObjectName(QStringLiteral("AccentButton"));
  m_start->setMinimumHeight(36);
  lay->addWidget(m_start);

  m_status = new QLabel(inner);
  m_status->setObjectName(QStringLiteral("MutedLabel"));
  m_status->setWordWrap(true);
  lay->addWidget(m_status);
  lay->addWidget(optBtn);
  lay->addWidget(optWrap, 1);
  connect(optBtn, &QToolButton::toggled, this, [optWrap, optBtn](bool on) {
    optWrap->setVisible(on);
    optBtn->setArrowType(on ? Qt::DownArrow : Qt::RightArrow);
  });
  lay->addStretch(0);

  scroll->setWidget(inner);
  root->addWidget(scroll, 1);

  m_proc = new QProcess(this);
  m_proc->setProcessChannelMode(QProcess::MergedChannels);
  m_portal = new PortalScreencast(this);
  m_timer = new QTimer(this);
  m_previewDelay = new QTimer(this);
  m_previewDelay->setInterval(400);
  m_countdownTimer = new QTimer(this);
  m_countdownTimer->setInterval(1000);

  connect(m_previewDelay, &QTimer::timeout, this, &CapturePanel::startScreenPreview);
  connect(m_countdownTimer, &QTimer::timeout, this, &CapturePanel::tickCountdown);
  connect(m_portal, &PortalScreencast::ready, this, &CapturePanel::onPortalReady);
  connect(m_portal, &PortalScreencast::failed, this, &CapturePanel::onPortalFailed);
  connect(m_camToggle, &QAbstractButton::toggled, this, [this](bool on) {
    m_wantCamera = on;
    setCameraEnabled(on && isVisible());
    syncCameraUi();
  });
  connect(m_micToggle, &QAbstractButton::toggled, this, [this](bool on) {
    m_wantMic = on;
    syncAudioUi();
  });
  connect(m_camPreview, &CapturePreviewFrame::cameraAvailabilityChanged, this, [this](bool ok) {
    if (m_camToggle)
      m_camToggle->setEnabled(ok);
    if (!ok) {
      m_wantCamera = false;
      if (m_camToggle && m_camToggle->isChecked()) {
        QSignalBlocker block(m_camToggle);
        m_camToggle->setChecked(false);
      }
      setCameraEnabled(false);
    }
    syncCameraUi();
  });
  const bool hasCam = m_camPreview && m_camPreview->hasCamera();
  m_wantCamera = false;
  if (m_camToggle) {
    m_camToggle->setEnabled(hasCam);
    QSignalBlocker block(m_camToggle);
    m_camToggle->setChecked(false);
  }
  syncCameraUi();

  connect(m_countGroup, &QButtonGroup::buttonClicked, this, [this](QAbstractButton *btn) {
    const int seconds = btn->property("countdown").toInt();
    setCountdownPreset(seconds, seconds < 0);
  });
  connect(m_customCount, &QSpinBox::valueChanged, this, [this](int v) {
    if (!m_customCountdown)
      return;
    m_countdownSecs = clampCaptureCountdown(v);
  });
  connect(m_pickScreen, &QPushButton::clicked, this, &CapturePanel::chooseScreen);
  connect(m_timer, &QTimer::timeout, this, [this] {
    ++m_elapsed;
    qint64 bytes = 0;
    if (!m_path.isEmpty())
      bytes = QFileInfo(m_path).size();
    if (m_status && m_proc->state() == QProcess::Running) {
      m_status->setText(
          bytes > 0 ? QStringLiteral("Grabando… %1 s · %2 KB").arg(m_elapsed).arg(bytes / 1024)
                    : QStringLiteral("Grabando… %1 s").arg(m_elapsed));
    }
    emit recordingProgress(bytes);
  });
  connect(m_start, &QPushButton::clicked, this, &CapturePanel::onPrimaryClicked);
  connect(m_proc, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished), this,
          &CapturePanel::onProcFinished);
  m_stopGuard = new QTimer(this);
  m_stopGuard->setSingleShot(true);
  connect(m_stopGuard, &QTimer::timeout, this, &CapturePanel::escalateStop);
  connect(m_proc, &QProcess::started, this, [this] {
    m_vaapiFallbackPending = false;
    m_elapsed = 0;
    setBusy(true);
    if (m_status)
      m_status->setText(QStringLiteral("Grabando… 0 s"));
    if (m_timer)
      m_timer->start(1000);
    if (m_wantCamera)
      setCameraEnabled(true);
    if (m_screenPreview)
      m_screenPreview->setRecordingActive(true);
    if (m_previewDelay)
      m_previewDelay->start();
  });
  connect(m_proc, &QProcess::errorOccurred, this, [this](QProcess::ProcessError err) {
    if (err != QProcess::FailedToStart)
      return;
    if (m_vaapiFallbackPending) {
      m_vaapiFallbackPending = false;
      preferSoftwareCaptureEncode();
      if (buildCaptureCommand(detectCaptureEncodeCaps())) {
        launchPendingCapture();
        return;
      }
    }
    onCaptureStartFailed();
  });

  {
    const auto screens = QGuiApplication::screens();
    QScreen *pick = nullptr;
    if (screens.size() == 1)
      pick = screens.first();
    else
      pick = QGuiApplication::primaryScreen();
    if (pick)
      setOutputName(pick->name(), QStringLiteral("%1 · %2×%3")
                                      .arg(pick->name())
                                      .arg(pick->size().width())
                                      .arg(pick->size().height()));
  }
  applyIdleStatus();
  syncAction();
}

void CapturePanel::showEvent(QShowEvent *event) {
  QWidget::showEvent(event);
  syncLivePreview();
  if (m_wantCamera)
    setCameraEnabled(true);
  syncCameraUi();
}

void CapturePanel::hideEvent(QHideEvent *event) {
  setCameraEnabled(false);
  if (m_screenPreview)
    m_screenPreview->setLiveOutput({});
  QWidget::hideEvent(event);
}

void CapturePanel::ensureCapsProbed() {
  if (captureCapsCached() || m_capsProbeRunning)
    return;
  m_capsProbeRunning = true;
  if (m_status)
    m_status->setText(QStringLiteral("Comprobando grabadores disponibles…"));
  // El sondeo lanza ffmpeg y gst-inspect: en el hilo de UI congelaba la
  // ventana varios segundos al abrir Grabar.
  auto *watcher = new QFutureWatcher<CaptureCaps>(this);
  connect(watcher, &QFutureWatcher<CaptureCaps>::finished, this, [this, watcher] {
    setCaptureCapsCache(watcher->result());
    m_capsProbeRunning = false;
    watcher->deleteLater();
    applyIdleStatus();
  });
  watcher->setFuture(QtConcurrent::run(probeCaptureCapsBlocking));
}

void CapturePanel::applyIdleStatus() {
  if (!captureCapsCached()) {
    ensureCapsProbed();
    syncAction();
    return;
  }
  const CaptureChoice choice = chooseCaptureBackend(probeCaptureCaps());
  m_idleKind = choice.kind;
  if (m_pickScreen)
    m_pickScreen->setVisible(!backendPicksOutput() && m_idleKind != CaptureKind::None &&
                             m_idleKind != CaptureKind::X11Ffmpeg);
  if (m_status) {
    if (m_idleKind == CaptureKind::None) {
      m_status->setText(QStringLiteral("Falta wf-recorder (pacman -S wf-recorder)."));
    } else {
      const QString enc = captureEncodeLabel(m_idleKind, detectCaptureEncodeCaps());
      m_status->setText(
          enc.isEmpty() ? QStringLiteral("Listo · %1").arg(captureKindLabel(m_idleKind))
                        : QStringLiteral("Listo · %1 · %2").arg(captureKindLabel(m_idleKind), enc));
    }
  }
  syncAudioUi();
  syncCameraUi();
  syncAction();
}

bool CapturePanel::backendPicksOutput() const {
  return m_idleKind == CaptureKind::PipeWireFfmpeg || m_idleKind == CaptureKind::PortalGst;
}

QString CapturePanel::actionSourceReady() const {
  if (m_idleKind == CaptureKind::None)
    return {};
  if (backendPicksOutput() || m_idleKind == CaptureKind::X11Ffmpeg)
    return QStringLiteral("display");
  return m_outputName;
}

void CapturePanel::syncAction() {
  if (!m_start)
    return;
  const bool hasSource = !actionSourceReady().isEmpty();
  m_start->setText(capturePrimaryActionText(m_phase, hasSource));
  const bool danger = m_phase == CaptureUiPhase::Recording;
  m_start->setObjectName(danger ? QStringLiteral("DangerButton") : QStringLiteral("AccentButton"));
  polishButton(m_start);
  const bool canStart = m_idleKind != CaptureKind::None;
  m_start->setEnabled(m_phase != CaptureUiPhase::Idle || canStart);
  if (m_pickScreen)
    m_pickScreen->setEnabled(m_phase == CaptureUiPhase::Idle);
  if (m_countGroup) {
    const bool idle = m_phase == CaptureUiPhase::Idle;
    for (auto *b : m_countGroup->buttons())
      b->setEnabled(idle);
  }
  if (m_customCount)
    m_customCount->setEnabled(m_phase == CaptureUiPhase::Idle);
  if (m_camToggle)
    m_camToggle->setEnabled(m_camPreview && m_camPreview->hasCamera());
  if (m_awaitingPortal)
    m_start->setEnabled(false);
}

void CapturePanel::onPrimaryClicked() {
  switch (m_phase) {
  case CaptureUiPhase::Counting:
    cancelCountdown();
    applyIdleStatus();
    return;
  case CaptureUiPhase::Recording:
    stopCapture();
    return;
  case CaptureUiPhase::Idle:
    break;
  }
  if (actionSourceReady().isEmpty()) {
    chooseScreen();
    return;
  }
  beginCountdownOrRecord();
}

void CapturePanel::setCountdownPreset(int seconds, bool custom) {
  m_customCountdown = custom;
  if (m_customCount)
    m_customCount->setVisible(custom);
  if (custom)
    m_countdownSecs = clampCaptureCountdown(m_customCount ? m_customCount->value() : 15);
  else
    m_countdownSecs = clampCaptureCountdown(seconds);
}

void CapturePanel::beginCountdownOrRecord() {
  if (m_proc->state() != QProcess::NotRunning || m_phase != CaptureUiPhase::Idle)
    return;
  const int seconds = m_customCountdown
                          ? clampCaptureCountdown(m_customCount ? m_customCount->value() : 15)
                          : m_countdownSecs;
  if (seconds <= 0) {
    startCapture();
    return;
  }
  m_countdownLeft = seconds;
  m_phase = CaptureUiPhase::Counting;
  if (m_screenPreview)
    m_screenPreview->setCountdown(m_countdownLeft);
  if (m_status)
    m_status->setText(QStringLiteral("Cuenta atrás… %1 s").arg(m_countdownLeft));
  if (m_countdownTimer)
    m_countdownTimer->start();
  syncAction();
}

void CapturePanel::tickCountdown() {
  --m_countdownLeft;
  if (m_countdownLeft <= 0) {
    if (m_countdownTimer)
      m_countdownTimer->stop();
    if (m_screenPreview)
      m_screenPreview->setCountdown(-1);
    m_phase = CaptureUiPhase::Idle;
    startCapture();
    return;
  }
  if (m_screenPreview)
    m_screenPreview->setCountdown(m_countdownLeft);
  if (m_status)
    m_status->setText(QStringLiteral("Cuenta atrás… %1 s").arg(m_countdownLeft));
}

void CapturePanel::cancelCountdown() {
  if (m_countdownTimer)
    m_countdownTimer->stop();
  m_countdownLeft = 0;
  if (m_screenPreview)
    m_screenPreview->setCountdown(-1);
  if (m_phase == CaptureUiPhase::Counting)
    m_phase = CaptureUiPhase::Idle;
  syncAction();
}

void CapturePanel::chooseScreen() {
  if (m_phase != CaptureUiPhase::Idle)
    return;
  if (backendPicksOutput())
    return;
  QMenu menu(this);
  const auto screens = QGuiApplication::screens();
  if (screens.isEmpty()) {
    QMessageBox::warning(this, QStringLiteral("Grabar"),
                         QStringLiteral("No hay pantallas visibles."));
    return;
  }
  for (QScreen *screen : screens) {
    if (!screen)
      continue;
    const QString label = QStringLiteral("%1 · %2×%3")
                              .arg(screen->name())
                              .arg(screen->size().width())
                              .arg(screen->size().height());
    QAction *act = menu.addAction(label);
    act->setCheckable(true);
    const QString name = screen->name();
    act->setChecked(name == m_outputName);
    connect(act, &QAction::triggered, this, [this, name, label] { setOutputName(name, label); });
  }
  menu.exec(m_pickScreen ? m_pickScreen->mapToGlobal(QPoint(0, m_pickScreen->height()))
                         : QCursor::pos());
}

void CapturePanel::setOutputName(const QString &name, const QString &label) {
  m_outputName = name;
  m_outputLabel = label;
  if (m_screenStatus)
    m_screenStatus->setText(label.isEmpty() ? QStringLiteral("Elige una pantalla para grabar")
                                            : label);
  if (m_screenPreview && m_phase == CaptureUiPhase::Idle && !m_screenPreview->hasLiveFrame())
    m_screenPreview->setIdleCopy(QStringLiteral("Grabación de pantalla"),
                                 label.isEmpty() ? QStringLiteral("Sin fuente seleccionada")
                                                 : label);
  syncLivePreview();
  syncAction();
}

void CapturePanel::syncLivePreview() {
  if (!m_screenPreview)
    return;
  if (isVisible() && !m_outputName.isEmpty() && captureScreenLivePreviewActive(m_phase))
    m_screenPreview->setLiveOutput(m_outputName);
  else
    m_screenPreview->setLiveOutput({});
}

void CapturePanel::syncCameraUi() {
  if (!m_camStatus)
    return;
  if (!m_camPreview || !m_camPreview->hasCamera()) {
    m_camStatus->setText(QStringLiteral("Sin webcam"));
    return;
  }
  const CaptureKind kind = m_idleKind;
  const bool overlay = m_wantCamera && captureCameraOverlaySupported(kind) &&
                       !captureCameraDevice().isEmpty() && !detectCaptureEncodeCaps().vaapi;
  if (m_wantCamera && overlay)
    m_camStatus->setText(QStringLiteral("En vivo · entra en el archivo"));
  else if (m_wantCamera)
    m_camStatus->setText(QStringLiteral("En vivo · solo vista previa"));
  else
    m_camStatus->setText(QStringLiteral("Desactivada"));
  if (m_camToggle && m_camToggle->isChecked() != m_wantCamera) {
    QSignalBlocker block(m_camToggle);
    m_camToggle->setChecked(m_wantCamera);
  }
}

void CapturePanel::syncAudioUi() {
  if (!m_audioHint)
    return;
  const CaptureKind kind = m_idleKind;
  if (!captureKindRecordsAudio(kind) && kind != CaptureKind::None) {
    m_audioHint->setText(QStringLiteral("Este modo no graba sonido"));
    vs::theme::setTone(m_audioHint, "danger");
    if (m_micToggle)
      m_micToggle->setEnabled(false);
    return;
  }
  if (m_micToggle)
    m_micToggle->setEnabled(kind != CaptureKind::None);
  if (m_wantMic && captureKindRecordsAudio(kind)) {
    m_audioHint->setText(QStringLiteral("El micrófono entra en el archivo"));
    vs::theme::setTone(m_audioHint, "ok");
  } else {
    m_audioHint->setText(QStringLiteral("Sin sonido en el archivo"));
    vs::theme::setTone(m_audioHint, nullptr);
  }
}

void CapturePanel::setBusy(bool recording) {
  m_phase = recording ? CaptureUiPhase::Recording : CaptureUiPhase::Idle;
  if (!recording && m_screenPreview)
    m_screenPreview->setCountdown(-1);
  syncLivePreview();
  syncAction();
}

void CapturePanel::startScreenPreview() {
  if (m_path.isEmpty() || !m_screenPreview)
    return;
  const QFileInfo info(m_path);
  if (!info.exists() || !captureFileReadyForPreview(info.size()))
    return;
  if (m_previewDelay)
    m_previewDelay->stop();
  m_screenPreview->startScreenPreview(m_path);
}

void CapturePanel::stopScreenPreview() {
  if (m_previewDelay)
    m_previewDelay->stop();
  if (m_screenPreview)
    m_screenPreview->stopScreenPreview();
}

void CapturePanel::setCameraEnabled(bool on) {
  if (!m_camPreview)
    return;
  m_camPreview->setCameraEnabled(on);
  syncCameraUi();
}

bool CapturePanel::buildCaptureCommand(const CaptureEncodeCaps &enc) {
  m_pendingArgs.clear();
  m_pendingInheritFd = -1;
  const bool mic = m_wantMic && captureKindRecordsAudio(m_kind);
  const QString cam = (m_wantCamera && captureCameraOverlaySupported(m_kind) && !enc.vaapi)
                          ? captureCameraDevice()
                          : QString();
  const bool overlay = !cam.isEmpty();
  switch (m_kind) {
  case CaptureKind::WfRecorder:
  case CaptureKind::WlScreenrec:
    appendCaptureOutputArgs(m_kind, &m_pendingArgs, m_outputName);
    appendCaptureEncodeArgs(m_kind, enc, &m_pendingArgs);
    appendCaptureAudioArgs(m_kind, mic, &m_pendingArgs);
    m_pendingArgs << QStringLiteral("-f") << m_path;
    return true;
  case CaptureKind::GpuScreenRecorder:
    appendCaptureOutputArgs(m_kind, &m_pendingArgs, m_outputName);
    appendCaptureAudioArgs(m_kind, mic, &m_pendingArgs);
    m_pendingArgs << QStringLiteral("-o") << m_path;
    return true;
  case CaptureKind::PipeWireFfmpeg:
    m_pendingArgs = {QStringLiteral("-y"), QStringLiteral("-f"), QStringLiteral("pipewire"),
                     QStringLiteral("-i"), QStringLiteral("0")};
    if (overlay)
      appendCaptureCameraInput(cam, &m_pendingArgs);
    appendCaptureAudioArgs(m_kind, mic, &m_pendingArgs);
    appendCaptureCameraMaps(m_kind, overlay, mic, enc, &m_pendingArgs);
    appendCaptureEncodeArgs(m_kind, enc, &m_pendingArgs);
    appendCaptureAudioEncodeArgs(m_kind, mic, &m_pendingArgs);
    m_pendingArgs << QStringLiteral("-f") << captureFfmpegMuxer(m_kind) << m_path;
    return true;
  case CaptureKind::X11Ffmpeg: {
    QString display = qEnvironmentVariable("DISPLAY");
    if (display.isEmpty())
      display = QStringLiteral(":0");
    m_pendingArgs = {QStringLiteral("-y"), QStringLiteral("-f"), QStringLiteral("x11grab"),
                     QStringLiteral("-i"), display};
    if (overlay)
      appendCaptureCameraInput(cam, &m_pendingArgs);
    appendCaptureAudioArgs(m_kind, mic, &m_pendingArgs);
    appendCaptureCameraMaps(m_kind, overlay, mic, enc, &m_pendingArgs);
    appendCaptureEncodeArgs(m_kind, enc, &m_pendingArgs);
    appendCaptureAudioEncodeArgs(m_kind, mic, &m_pendingArgs);
    m_pendingArgs << QStringLiteral("-f") << captureFfmpegMuxer(m_kind) << m_path;
    return true;
  }
  case CaptureKind::PortalGst:
    m_pendingInheritFd = m_portal->pipewireFd();
    m_pendingArgs = {QStringLiteral("-e"),
                     QStringLiteral("pipewiresrc"),
                     QStringLiteral("fd=3"),
                     QStringLiteral("do-timestamp=true"),
                     QStringLiteral("path=%1").arg(m_portal->nodeId()),
                     QStringLiteral("!"),
                     QStringLiteral("videoconvert"),
                     QStringLiteral("!"),
                     QStringLiteral("theoraenc"),
                     QStringLiteral("!"),
                     QStringLiteral("oggmux"),
                     QStringLiteral("!"),
                     QStringLiteral("filesink"),
                     QStringLiteral("location=%1").arg(m_path)};
    return true;
  case CaptureKind::None:
    return false;
  }
  return false;
}

void CapturePanel::applyPendingUnixFds() {
  if (m_pendingInheritFd >= 0) {
    const int fd = m_pendingInheritFd;
    m_proc->setChildProcessModifier([fd] {
      if (dup2(fd, 3) < 0)
        return;
      fcntl(3, F_SETFD, 0);
#if QT_VERSION < QT_VERSION_CHECK(6, 6, 0)
      const long n = sysconf(_SC_OPEN_MAX);
      const int hi = (n > 4 && n < 1024) ? static_cast<int>(n) : 256;
      for (int i = 4; i < hi; ++i)
        (void)::close(i);
#endif
    });
#if QT_VERSION >= QT_VERSION_CHECK(6, 6, 0)
    QProcess::UnixProcessParameters params;
    params.flags = QProcess::UnixProcessFlag::CloseFileDescriptors;
    params.lowestFileDescriptorToClose = 4;
    m_proc->setUnixProcessParameters(params);
#endif
  } else {
    m_proc->setChildProcessModifier({});
#if QT_VERSION >= QT_VERSION_CHECK(6, 6, 0)
    m_proc->setUnixProcessParameters(QProcess::UnixProcessFlags{});
#endif
  }
}

void CapturePanel::launchPendingCapture() {
  applyPendingUnixFds();
  // Arranque asíncrono: started / errorOccurred deciden el resultado. Bloquear
  // aquí con waitForStarted congelaba la ventana hasta 8 s.
  m_proc->start(m_pendingProgram, m_pendingArgs);
}

void CapturePanel::onCaptureStartFailed() {
  if (m_timer)
    m_timer->stop();
  if (m_stopGuard)
    m_stopGuard->stop();
  const QString err = QString::fromUtf8(m_proc->readAll()).trimmed();
  QMessageBox::warning(
      this, QStringLiteral("Grabar"),
      QStringLiteral("No se pudo iniciar %1.\n%2")
          .arg(m_pendingProgram,
               err.isEmpty() ? QStringLiteral("Instala wf-recorder si puedes.") : err));
  if (m_portal)
    m_portal->closeSession();
  stopScreenPreview();
  setBusy(false);
  applyIdleStatus();
  m_path.clear();
  m_kind = CaptureKind::None;
}

void CapturePanel::startCapture() {
  if (m_proc->state() != QProcess::NotRunning || m_awaitingPortal)
    return;

  const CaptureChoice choice = chooseCaptureBackend(probeCaptureCaps());
  if (choice.kind == CaptureKind::None) {
    QMessageBox::warning(this, QStringLiteral("Grabar"), captureMissingHint());
    applyIdleStatus();
    return;
  }

  const QString root = EngineBridge::dataRoot();
  QDir().mkpath(root + QStringLiteral("/uploads/capture"));
  const QString stamp = QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd_hhmmss"));
  const QString ext = captureOutputExtension(choice.kind);
  m_path = root + QStringLiteral("/uploads/capture/rec_") + stamp + ext;
  m_kind = choice.kind;
  m_pendingProgram = choice.program;

  const CaptureEncodeCaps enc = detectCaptureEncodeCaps();
  m_vaapiFallbackPending =
      enc.vaapi && captureEncodeLabel(m_kind, enc) == QStringLiteral("h264_vaapi");

  m_pendingEnc = enc;

  if (m_kind == CaptureKind::PortalGst) {
    // El portal abre un diálogo del sistema: continuamos en onPortalReady.
    if (m_status)
      m_status->setText(QStringLiteral("Elige la pantalla o región…"));
    m_awaitingPortal = true;
    syncAction();
    m_portal->start();
    return;
  }
  if (m_kind == CaptureKind::PipeWireFfmpeg) {
    if (m_status)
      m_status->setText(QStringLiteral("Esperando permiso del portal…"));
  }

  launchBuiltCapture();
}

void CapturePanel::launchBuiltCapture() {
  if (!buildCaptureCommand(m_pendingEnc)) {
    m_path.clear();
    m_kind = CaptureKind::None;
    syncAction();
    return;
  }
  launchPendingCapture();
}

void CapturePanel::onPortalReady() {
  if (!m_awaitingPortal)
    return;
  m_awaitingPortal = false;
  launchBuiltCapture();
}

void CapturePanel::onPortalFailed(const QString &error) {
  if (!m_awaitingPortal)
    return;
  m_awaitingPortal = false;
  m_path.clear();
  m_kind = CaptureKind::None;
  QMessageBox::warning(this, QStringLiteral("Grabar"),
                       error.isEmpty() ? QStringLiteral("No se pudo abrir el portal de captura.")
                                       : error);
  applyIdleStatus();
}

void CapturePanel::stopCapture() {
  if (m_proc->state() == QProcess::NotRunning)
    return;
  if (m_stopGuard && m_stopGuard->isActive())
    return;
  if (m_status)
    m_status->setText(QStringLiteral("Cerrando la grabación…"));
  if (m_kind == CaptureKind::PortalGst) {
    // gst necesita SIGINT para cerrar el contenedor ogg; terminate lo trunca.
    const qint64 pid = m_proc->processId();
    if (pid > 0)
      ::kill(static_cast<pid_t>(pid), SIGINT);
    m_stopStage = 0;
  } else {
    m_proc->terminate();
    m_stopStage = 1;
  }
  if (m_stopGuard)
    m_stopGuard->start(kCaptureStopGraceMs);
}

void CapturePanel::escalateStop() {
  if (!m_stopGuard)
    return;
  if (m_proc->state() == QProcess::NotRunning) {
    m_stopGuard->stop();
    return;
  }
  switch (m_stopStage) {
  case 0:
    m_proc->terminate();
    m_stopStage = 1;
    m_stopGuard->start(kCaptureTerminateGraceMs);
    return;
  case 1:
    m_proc->kill();
    m_stopStage = 2;
    m_stopGuard->start(kCaptureKillGraceMs);
    return;
  default:
    // Ya se envió SIGKILL: no queda escalón, que finished haga la limpieza.
    m_stopGuard->stop();
    return;
  }
}

void CapturePanel::onProcFinished(int, QProcess::ExitStatus) {
  if (m_timer)
    m_timer->stop();
  if (m_stopGuard)
    m_stopGuard->stop();
  m_stopStage = 0;
  m_vaapiFallbackPending = false;
  stopScreenPreview();
  setBusy(false);
  m_elapsed = 0;
  const QString log = QString::fromUtf8(m_proc->readAll()).trimmed();
  if (m_portal)
    m_portal->closeSession();
  if (QFileInfo::exists(m_path) && QFileInfo(m_path).size() > 0) {
    m_lastPath = m_path;
    emit recordingFinished(m_path);
    applyIdleStatus();
  } else if (!m_path.isEmpty()) {
    QString msg = QStringLiteral("La grabación no produjo un archivo válido.");
    if (!log.isEmpty())
      msg += QStringLiteral("\n\n") + log.right(600);
    QMessageBox::warning(this, QStringLiteral("Grabar"), msg);
    applyIdleStatus();
  } else
    applyIdleStatus();
  m_path.clear();
  m_kind = CaptureKind::None;
  if (m_screenPreview)
    m_screenPreview->setIdleCopy(QStringLiteral("Grabación de pantalla"),
                                 m_outputLabel.isEmpty() ? QStringLiteral("Sin fuente seleccionada")
                                                         : m_outputLabel);
}
