#include "ui/StillStudioWindow.h"
#include "ui/EngineJson.h"
#include "ui/StillPanel.h"
#include "ui/StillWorkspace.h"
#include "ui/StillCanvas.h"
#include "ui/StillTypes.h"
#include "ui/StudioAsync.h"
#include "ui/StudioSplitter.h"
#include "ui/Theme.h"
#include "engine/EngineBridge.h"

#include <algorithm>
#include <QApplication>
#include <QCloseEvent>
#include <QDir>
#include <QFileDialog>
#include <QFileInfo>
#include <QFrame>
#include <QFutureWatcher>
#include <QImage>
#include <QLabel>
#include <QMessageBox>
#include <QPair>
#include <QPointer>
#include <QStatusBar>
#include <QtConcurrent>
#include <QUuid>
#include <QVBoxLayout>

namespace {

QWidget *wrapRegion(QWidget *inner, QWidget *parent) {
  auto *frame = new QFrame(parent);
  frame->setObjectName(QStringLiteral("StudioRegion"));
  auto *lay = new QVBoxLayout(frame);
  lay->setContentsMargins(vs::theme::regionPad, vs::theme::regionPad, vs::theme::regionPad,
                          vs::theme::regionPad);
  lay->setSpacing(0);
  lay->addWidget(inner);
  return frame;
}

} // namespace

StillStudioWindow::StillStudioWindow(QWidget *parent) : QMainWindow(parent) {
  setWindowTitle(QStringLiteral("Foto — Video Studio"));
  setWindowFlag(Qt::Window);
  setAttribute(Qt::WA_DeleteOnClose);
  resize(1280, 800);

  m_panel = new StillPanel;
  m_workspace = new StillWorkspace;

  auto *split = new StudioSplitter(Qt::Horizontal);
  auto *left = wrapRegion(m_panel, this);
  left->setMinimumWidth(vs::theme::catalogMin);
  split->addWidget(left);
  auto *center = wrapRegion(m_workspace, this);
  center->setMinimumWidth(200);
  split->addWidget(center);
  split->setStretchFactor(1, 1);
  setCentralWidget(split);

  auto *notice = new QLabel(statusBar());
  notice->setObjectName(QStringLiteral("MutedLabel"));
  m_notice = notice;
  statusBar()->addPermanentWidget(notice, 1);
  setNotice(QStringLiteral("Sesión efímera: al cerrar se pierde el trabajo no exportado."));

  connect(m_panel, &StillPanel::assetChosen, this,
          [this](const QString &id) { loadAssetDuration(id); });
  connect(m_panel, &StillPanel::grabRequested, this, [this](double t) { grabAt(t); });
  connect(m_panel, &StillPanel::cropRatioChanged, this, [this](const QString &ratio) {
    if (!m_workspace)
      return;
    vs::StillCrop c = m_workspace->canvas()->crop();
    c.ratio = ratio;
    m_workspace->canvas()->setCrop(c);
  });
  connect(m_panel, &StillPanel::lookChanged, this, [this](const vs::StillLook &look) {
    if (m_workspace)
      m_workspace->canvas()->setLook(look);
  });
  connect(m_panel, &StillPanel::addOverlayRequested, this, &StillStudioWindow::addOverlay);
  connect(m_panel, &StillPanel::removeOverlayRequested, this, &StillStudioWindow::removeOverlay);
  connect(m_panel, &StillPanel::overlayPropsChanged, this, &StillStudioWindow::applyOverlayProps);
  connect(m_workspace, &StillWorkspace::grabAtScrub, this,
          [this] { grabAt(m_workspace ? m_workspace->scrubTime() : 0.0); });
  connect(m_workspace, &StillWorkspace::scrubChanged, this, [this](double t) {
    if (m_panel)
      m_panel->setTime(t, -1.0);
  });
  connect(m_workspace, &StillWorkspace::addToMediaRequested, this, &StillStudioWindow::addToMedia);
  connect(m_workspace, &StillWorkspace::downloadRequested, this, &StillStudioWindow::download);
  if (StillCanvas *c = m_workspace->canvas()) {
    connect(c, &StillCanvas::selectionChanged, this, [this](const QString &id) {
      if (!m_panel || !m_workspace)
        return;
      for (const vs::StillOverlay &o : m_workspace->canvas()->overlays()) {
        if (o.id == id) {
          m_panel->setOverlayEditor(o, true);
          return;
        }
      }
      m_panel->setOverlayEditor({}, false);
    });
  }

  refreshAssets();
}

void StillStudioWindow::setNotice(const QString &text) {
  if (m_notice)
    m_notice->setText(text);
}

void StillStudioWindow::refreshAssets() {
  if (!m_panel)
    return;
  QVector<QPair<QString, QString>> rows;
  for (const vs::engine::Asset &a : vs::engine::parseAssets(EngineBridge::listAssetsJson()))
    rows.push_back({a.id, a.displayName()});
  m_panel->setAssets(rows);
  loadAssetDuration(m_panel->selectedAsset());
}

void StillStudioWindow::loadAssetDuration(const QString &assetId) {
  if (assetId.isEmpty())
    return;
  const quint64 seq = ++m_durationSeq;
  QPointer<StillStudioWindow> self(this);
  runIo([self, assetId, seq] {
    const double dur = EngineBridge::assetDuration(assetId);
    QMetaObject::invokeMethod(
        qApp,
        [self, dur, seq] {
          // A newer pick already superseded this probe.
          if (!self || seq != self->m_durationSeq)
            return;
          self->applyAssetDuration(dur);
        },
        Qt::QueuedConnection);
  });
}

void StillStudioWindow::applyAssetDuration(double durationSec) {
  const double dur = durationSec > 0 ? durationSec : 60.0;
  if (m_workspace)
    m_workspace->setScrubRange(dur);
  if (m_panel)
    m_panel->setTime(m_panel->timeSec(), dur);
}

void StillStudioWindow::grabAt(double atSec) {
  if (!m_panel || !m_workspace)
    return;
  const QString assetId = m_panel->selectedAsset();
  if (assetId.isEmpty()) {
    setNotice(QStringLiteral("Elige una fuente en Foto"));
    return;
  }
  m_workspace->setScrubTime(atSec);
  m_panel->setTime(atSec, -1.0);
  setNotice(QStringLiteral("Capturando fotograma…"));

  const quint64 seq = ++m_grabSeq;
  auto *watcher = new QFutureWatcher<QPair<QString, QImage>>(this);
  connect(watcher, &QFutureWatcher<QPair<QString, QImage>>::finished, this,
          [this, watcher, seq, atSec] {
            const QPair<QString, QImage> res = watcher->result();
            watcher->deleteLater();
            if (seq != m_grabSeq)
              return;
            if (res.first.isEmpty()) {
              setNotice(EngineBridge::lastError());
              return;
            }
            if (res.second.isNull()) {
              setNotice(QStringLiteral("No se pudo cargar el fotograma"));
              return;
            }
            if (!m_workspace)
              return;
            m_workspace->canvas()->setBaseImage(res.second);
            m_workspace->setExportEnabled(true);
            setNotice(QStringLiteral("Fotograma capturado a %1 s").arg(atSec, 0, 'f', 2));
          });
  watcher->setFuture(QtConcurrent::run([assetId, atSec] {
    const QString path = EngineBridge::extractFrame(assetId, atSec);
    return qMakePair(path, path.isEmpty() ? QImage() : QImage(path));
  }));
}

void StillStudioWindow::addOverlay(const QString &kind) {
  if (!m_workspace)
    return;
  StillCanvas *c = m_workspace->canvas();
  if (c->baseImage().isNull()) {
    setNotice(QStringLiteral("Captura un fotograma primero"));
    return;
  }
  auto overlays = c->overlays();
  vs::StillOverlay o;
  o.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
  o.kind = kind;
  if (kind == QLatin1String("text")) {
    o.text = QStringLiteral("Texto");
    o.rect = QRectF(0.2, 0.35, 0.6, 0.15);
    o.fill = QStringLiteral("#ffffff");
  } else if (kind.startsWith(QLatin1String("mask_"))) {
    o.rect = QRectF(0.15, 0.1, 0.7, 0.8);
    o.fill = QStringLiteral("#ffffff");
    o.opacity = 1.0;
  } else {
    o.rect = QRectF(0.25, 0.25, 0.5, 0.4);
    o.fill = QStringLiteral("#a78bfa");
    o.opacity = 0.45;
  }
  overlays.push_back(o);
  c->setOverlays(overlays);
  c->setSelectedOverlay(o.id);
  if (m_panel)
    m_panel->setOverlayEditor(o, true);
}

void StillStudioWindow::removeOverlay() {
  if (!m_workspace)
    return;
  StillCanvas *c = m_workspace->canvas();
  const QString id = c->selectedOverlay();
  if (id.isEmpty())
    return;
  auto overlays = c->overlays();
  overlays.erase(std::remove_if(overlays.begin(), overlays.end(),
                                [&](const vs::StillOverlay &o) { return o.id == id; }),
                 overlays.end());
  c->setOverlays(overlays);
  c->setSelectedOverlay({});
  if (m_panel)
    m_panel->setOverlayEditor({}, false);
}

void StillStudioWindow::applyOverlayProps() {
  if (!m_panel || !m_workspace)
    return;
  StillCanvas *c = m_workspace->canvas();
  const QString id = c->selectedOverlay();
  if (id.isEmpty())
    return;
  const vs::StillOverlay edited = m_panel->overlayFromEditor();
  auto overlays = c->overlays();
  for (vs::StillOverlay &o : overlays) {
    if (o.id != id)
      continue;
    if (o.kind == QLatin1String("text")) {
      o.text = edited.text;
      o.style = edited.style;
    }
    o.fill = edited.fill;
    o.opacity = edited.opacity;
    break;
  }
  c->setOverlays(overlays);
}

void StillStudioWindow::addToMedia() {
  if (!m_workspace)
    return;
  const QImage baked = m_workspace->canvas()->bake();
  if (baked.isNull()) {
    setNotice(QStringLiteral("Nada que exportar"));
    return;
  }
  const QString dir = QDir(EngineBridge::dataRoot()).filePath(QStringLiteral("tmp"));
  QDir().mkpath(dir);
  const QString out =
      QDir(dir).filePath(QStringLiteral("still-%1.png")
                             .arg(QUuid::createUuid().toString(QUuid::WithoutBraces).left(8)));
  if (!baked.save(out, "PNG")) {
    setNotice(QStringLiteral("No se pudo guardar el PNG"));
    return;
  }
  const QString result = EngineBridge::importFile(out, true);
  if (result.isEmpty()) {
    setNotice(EngineBridge::lastError());
    return;
  }
  refreshAssets();
  emit mediaAdded();
  setNotice(QStringLiteral("Imagen añadida a Medios"));
}

void StillStudioWindow::download() {
  if (!m_workspace)
    return;
  const QImage baked = m_workspace->canvas()->bake();
  if (baked.isNull()) {
    setNotice(QStringLiteral("Nada que descargar"));
    return;
  }
  const QString path =
      QFileDialog::getSaveFileName(this, QStringLiteral("Descargar imagen"),
                                   QDir::home().filePath(QStringLiteral("miniatura.png")),
                                   QStringLiteral("PNG (*.png);;JPEG (*.jpg *.jpeg)"));
  if (path.isEmpty())
    return;
  const char *fmt = path.endsWith(QLatin1String(".jpg"), Qt::CaseInsensitive) ||
                            path.endsWith(QLatin1String(".jpeg"), Qt::CaseInsensitive)
                        ? "JPEG"
                        : "PNG";
  if (!baked.save(path, fmt)) {
    setNotice(QStringLiteral("No se pudo guardar"));
    return;
  }
  setNotice(QStringLiteral("Guardado: %1").arg(QFileInfo(path).fileName()));
}

void StillStudioWindow::closeEvent(QCloseEvent *event) {
  const auto ans = QMessageBox::question(
      this, QStringLiteral("Foto"),
      QStringLiteral("Esta sesión no se guarda en el proyecto. ¿Cerrar el editor de fotos?"),
      QMessageBox::Yes | QMessageBox::No, QMessageBox::No);
  if (ans != QMessageBox::Yes) {
    event->ignore();
    return;
  }
  QMainWindow::closeEvent(event);
}
