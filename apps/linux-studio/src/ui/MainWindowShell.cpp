#include "ui/MainWindow.h"
#include "ui/MainWindowHelpers.h"
#include "ui/AutomatePanel.h"
#include "ui/TimelineWidget.h"
#include "ui/TimelineRangeStrip.h"
#include "ui/CanvasOverlay.h"
#include "ui/InspectorPanel.h"
#include "ui/StudioSidePanels.h"
#include "ui/ProjectsDialog.h"
#include "ui/ExportDialog.h"
#include "ui/ExportWorker.h"
#include "ui/PreviewHost.h"
#include "ui/TransportBar.h"
#include "ui/StudioStatusBar.h"
#include "ui/MediaLibraryPanel.h"
#include "ui/CapturePanel.h"
#include "ui/MotionPanel.h"
#include "ui/StillPanel.h"
#include "ui/StillWorkspace.h"
#include "ui/StillCanvas.h"
#include "ui/StillTypes.h"
#include "ui/RailButton.h"
#include "ui/IconButton.h"
#include "ui/IconHelper.h"
#include "ui/Theme.h"
#include "engine/EngineBridge.h"
#include "preview/MpvWidget.h"
#include "ui/ProjectSession.h"
#include "ui/SequencePlayback.h"

#include <cmath>
#include <QApplication>
#include <QAbstractButton>
#include <QAction>
#include <QActionGroup>
#include <QButtonGroup>
#include <QCloseEvent>
#include <QDesktopServices>
#include <QDir>
#include <QDoubleSpinBox>
#include <QFutureWatcher>
#include <QtConcurrent>
#include <QDragEnterEvent>
#include <QDropEvent>
#include <QEvent>
#include <QFile>
#include <QFileDialog>
#include <QFileInfo>
#include <QFrame>
#include <QHBoxLayout>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QKeyEvent>
#include <QLabel>
#include <QRectF>
#include <QAbstractSpinBox>
#include <QLineEdit>
#include <QPlainTextEdit>
#include <QTextEdit>
#include <QPointer>
#include <QMenuBar>
#include <QMessageBox>
#include <QProcess>
#include <QCoreApplication>
#include <QTemporaryFile>
#include <QSettings>
#include <QMimeData>
#include <QPushButton>
#include <QScrollArea>
#include <QSizePolicy>
#include <QSignalBlocker>
#include <QSlider>
#include <QSplitter>
#include <QStackedWidget>
#include <QStatusBar>
#include <QStyle>
#include <QTimer>
#include <QToolButton>
#include <QThread>
#include <QVBoxLayout>
#include <QComboBox>
#include <QDialog>
#include <QGridLayout>
#include <QMenu>
#include <QWidget>
#include <QUuid>
#include <QPixmap>
#include <QSvgWidget>
#include <QtGlobal>
#include <QImage>
#include <algorithm>
#include <thread>

QWidget *MainWindow::wrapRegion(QWidget *inner) {
  auto *frame = new QFrame(this);
  frame->setObjectName(QStringLiteral("StudioRegion"));
  auto *lay = new QVBoxLayout(frame);
  lay->setContentsMargins(vs::theme::regionPad, vs::theme::regionPad, vs::theme::regionPad,
                          vs::theme::regionPad);
  lay->setSpacing(0);
  lay->addWidget(inner);
  return frame;
}

void MainWindow::setRailActive(int index) {
  for (int i = 0; i < m_railButtons.size(); ++i)
    m_railButtons[i]->setActive(i == index);
}

void MainWindow::buildMenus() {
  auto *file = menuBar()->addMenu(QStringLiteral("Archivo"));
  auto *actNew = file->addAction(QStringLiteral("Nuevo proyecto…"), this, &MainWindow::onNewProject);
  actNew->setShortcut(QKeySequence::New);
  auto *actOpen = file->addAction(QStringLiteral("Abrir proyecto…"), this, &MainWindow::onOpenProject);
  actOpen->setShortcut(QKeySequence(Qt::CTRL | Qt::SHIFT | Qt::Key_O));
  auto *actImport = file->addAction(QStringLiteral("Importar…"), this, &MainWindow::onImport);
  actImport->setShortcuts({QKeySequence::Open, QKeySequence(Qt::CTRL | Qt::Key_I)});
  auto *actSave = file->addAction(QStringLiteral("Guardar"), this, &MainWindow::onSave);
  actSave->setShortcut(QKeySequence::Save);
  auto *actExport = file->addAction(QStringLiteral("Exportar…"), this, &MainWindow::onExport);
  actExport->setShortcut(QKeySequence(Qt::CTRL | Qt::Key_E));
  file->addSeparator();
  file->addAction(QStringLiteral("Salir"), this, &QWidget::close)->setShortcut(QKeySequence::Quit);

  auto *edit = menuBar()->addMenu(QStringLiteral("Editar"));
  m_actUndo = edit->addAction(QStringLiteral("Deshacer"));
  m_actUndo->setShortcut(QKeySequence::Undo);
  connect(m_actUndo, &QAction::triggered, this, &MainWindow::onUndo);
  m_actRedo = edit->addAction(QStringLiteral("Rehacer"));
  m_actRedo->setShortcut(QKeySequence::Redo);
  connect(m_actRedo, &QAction::triggered, this, &MainWindow::onRedo);
  edit->addSeparator();
  auto *actCopy = edit->addAction(QStringLiteral("Copiar"));
  actCopy->setShortcut(QKeySequence::Copy);
  connect(actCopy, &QAction::triggered, this, [this] {
    if (m_timeline)
      m_timeline->copySelected();
  });
  auto *actPaste = edit->addAction(QStringLiteral("Pegar en el cabezal"));
  actPaste->setShortcut(QKeySequence::Paste);
  connect(actPaste, &QAction::triggered, this, [this] {
    if (!m_timeline)
      return;
    if (m_timeline->pasteAtPlayhead())
      markDirty();
  });
  auto *actDup = edit->addAction(QStringLiteral("Duplicar"));
  actDup->setShortcut(QKeySequence(Qt::CTRL | Qt::Key_D));
  connect(actDup, &QAction::triggered, this, [this] {
    if (!m_timeline)
      return;
    m_timeline->duplicateSelected();
    markDirty();
  });
  edit->addSeparator();
  auto *actPlay = edit->addAction(QStringLiteral("Reproducir / Pausa"));
  actPlay->setShortcut(Qt::Key_Space);
  connect(actPlay, &QAction::triggered, this, &MainWindow::onPlayPause);
  auto *actJogBack = edit->addAction(QStringLiteral("Retroceder 1 s"));
  actJogBack->setShortcut(Qt::Key_J);
  connect(actJogBack, &QAction::triggered, this, [this] { skipTimeline(-1.0); });
  auto *actPause = edit->addAction(QStringLiteral("Pausa"));
  actPause->setShortcut(Qt::Key_K);
  connect(actPause, &QAction::triggered, this, [this] {
    m_sequencePlaying = false;
    stopEmptySequencePlayback();
    if (m_preview)
      m_preview->setPaused(true);
    updatePlayIcon(false);
  });
  auto *actPlayOnly = edit->addAction(QStringLiteral("Reproducir"));
  actPlayOnly->setShortcut(Qt::Key_L);
  connect(actPlayOnly, &QAction::triggered, this, [this] {
    onPlayPause();
  });
  edit->addSeparator();
  auto *actSelect = edit->addAction(QStringLiteral("Herramienta seleccionar"));
  actSelect->setShortcut(Qt::Key_V);
  connect(actSelect, &QAction::triggered, this, [this] { applyTimelineTool(0); });
  auto *actRazor = edit->addAction(QStringLiteral("Herramienta cuchilla"));
  actRazor->setShortcut(Qt::Key_B);
  connect(actRazor, &QAction::triggered, this, [this] { applyTimelineTool(1); });
  auto *actEscSelect = edit->addAction(QStringLiteral("Volver a seleccionar"));
  actEscSelect->setShortcut(Qt::Key_Escape);
  connect(actEscSelect, &QAction::triggered, this, [this] { applyTimelineTool(0); });
  auto *actSplit = edit->addAction(QStringLiteral("Cortar en el cabezal"));
  actSplit->setShortcut(Qt::Key_S);
  connect(actSplit, &QAction::triggered, this, [this] {
    if (m_timeline)
      m_timeline->splitAtPlayhead();
  });
  auto *actRipple = edit->addAction(QStringLiteral("Borrar clip (ripple)"));
  actRipple->setShortcut(Qt::Key_Delete);
  connect(actRipple, &QAction::triggered, this, [this] {
    if (!m_timeline)
      return;
    m_timeline->rippleDeleteSelected();
    markDirty();
  });
  auto *actMarker = edit->addAction(QStringLiteral("Añadir marcador"));
  actMarker->setShortcut(Qt::Key_M);
  connect(actMarker, &QAction::triggered, this, &MainWindow::addMarkerAtPlayhead);
  auto *actNextMark = edit->addAction(QStringLiteral("Siguiente marcador"));
  actNextMark->setShortcut(QKeySequence(Qt::SHIFT | Qt::Key_M));
  connect(actNextMark, &QAction::triggered, this, [this] { seekRelativeMarker(1); });
  auto *actPrevMark = edit->addAction(QStringLiteral("Marcador anterior"));
  actPrevMark->setShortcut(QKeySequence(Qt::CTRL | Qt::Key_M));
  connect(actPrevMark, &QAction::triggered, this, [this] { seekRelativeMarker(-1); });
  auto *actIn = edit->addAction(QStringLiteral("Marcar entrada (zona de trabajo)"));
  actIn->setShortcut(Qt::Key_I);
  connect(actIn, &QAction::triggered, this, [this] {
    if (m_timeline)
      m_timeline->markWorkIn();
  });
  auto *actOut = edit->addAction(QStringLiteral("Marcar salida (zona de trabajo)"));
  actOut->setShortcut(Qt::Key_O);
  connect(actOut, &QAction::triggered, this, [this] {
    if (m_timeline)
      m_timeline->markWorkOut();
  });
  updateUndoRedoActions();

  auto *view = menuBar()->addMenu(QStringLiteral("Ver"));
  view->addAction(QStringLiteral("Medios"), this, [this] { showModule(mainwindow_detail::RailMedios); })
      ->setShortcut(Qt::Key_1);
  view->addAction(QStringLiteral("Fondo"), this, [this] { showModule(mainwindow_detail::RailFondo); })
      ->setShortcut(Qt::Key_2);
  view->addAction(QStringLiteral("Textos"), this, [this] { showModule(mainwindow_detail::RailTextos); })
      ->setShortcut(Qt::Key_3);
  view->addAction(QStringLiteral("Efectos"), this, [this] { showModule(mainwindow_detail::RailEfectos); })
      ->setShortcut(Qt::Key_4);
  view->addAction(QStringLiteral("Grabar"), this, [this] { showModule(mainwindow_detail::RailGrabar); })
      ->setShortcut(Qt::Key_5);
  view->addAction(QStringLiteral("Automatizar"), this, [this] { showModule(mainwindow_detail::RailAuto); })
      ->setShortcut(Qt::Key_6);
  view->addAction(QStringLiteral("Foto"), this, [this] { showModule(mainwindow_detail::RailFoto); })
      ->setShortcut(Qt::Key_7);

  auto *panelsMenu = view->addMenu(QStringLiteral("Paneles"));
  m_actCatalog = panelsMenu->addAction(QStringLiteral("Panel izquierdo"));
  m_actCatalog->setCheckable(true);
  m_actCatalog->setChecked(true);
  connect(m_actCatalog, &QAction::triggered, this, [this] {
    togglePanel(m_mediaPanel, m_actCatalog);
  });

  m_actInspectorPanel = panelsMenu->addAction(QStringLiteral("Inspector"));
  m_actInspectorPanel->setCheckable(true);
  m_actInspectorPanel->setChecked(true);
  connect(m_actInspectorPanel, &QAction::triggered, this, [this] {
    togglePanel(m_rightPanel, m_actInspectorPanel);
  });

  m_actTimeline = panelsMenu->addAction(QStringLiteral("Línea de tiempo"));
  m_actTimeline->setCheckable(true);
  m_actTimeline->setChecked(true);
  connect(m_actTimeline, &QAction::triggered, this, [this] {
    togglePanel(m_timelinePanel, m_actTimeline);
  });

  view->addSeparator();
  auto *aspectMenu = view->addMenu(QStringLiteral("Proporción"));
  m_aspectGroup = new QActionGroup(this);
  m_aspectGroup->setExclusive(true);
  const struct {
    const char *id;
    const char *label;
  } aspectOpts[] = {{"16:9", "16:9 horizontal"}, {"9:16", "9:16 vertical"}, {"1:1", "1:1 cuadrado"}};
  for (const auto &opt : aspectOpts) {
    auto *act = aspectMenu->addAction(QString::fromUtf8(opt.label));
    act->setCheckable(true);
    act->setData(QString::fromUtf8(opt.id));
    m_aspectGroup->addAction(act);
    connect(act, &QAction::triggered, this, [this, aspect = QString::fromUtf8(opt.id)] {
      setProjectAspect(aspect);
    });
  }
  if (QAction *first = m_aspectGroup->actions().value(0))
    first->setChecked(true);

  view->addSeparator();
  auto *fullScreen = view->addAction(QStringLiteral("Pantalla completa"));
  fullScreen->setShortcut(QKeySequence(Qt::Key_F11));
  connect(fullScreen, &QAction::triggered, this, &MainWindow::toggleFullscreen);

  auto *help = menuBar()->addMenu(QStringLiteral("Ayuda"));
  help->addAction(QStringLiteral("Doctor (entorno)"), this, &MainWindow::onDoctor);
  auto *actShortcuts = help->addAction(QStringLiteral("Atajos (?)"), this,
                                       &MainWindow::showShortcutsDialog);
  actShortcuts->setShortcuts(
      {QKeySequence(Qt::Key_Question), QKeySequence(Qt::CTRL | Qt::Key_Slash)});
  help->addAction(QStringLiteral("Acerca de"), this, &MainWindow::onAbout);
}

void MainWindow::showShortcutsDialog() {
  auto *dlg = new QDialog(this);
  dlg->setWindowTitle(QStringLiteral("Atajos"));
  dlg->setModal(true);
  auto *grid = new QGridLayout(dlg);
  grid->setContentsMargins(16, 16, 16, 16);
  grid->setHorizontalSpacing(24);
  grid->setVerticalSpacing(6);
  const QStringList rows = {
      QStringLiteral("Espacio"), QStringLiteral("Reproducir / pausa"),
      QStringLiteral("J / K / L"), QStringLiteral("−1 s / pausa / reproducir"),
      QStringLiteral("V / B / Esc"), QStringLiteral("Seleccionar / cuchilla / volver"),
      QStringLiteral("S"), QStringLiteral("Cortar en el cabezal"),
      QStringLiteral("Supr"), QStringLiteral("Borrar con ripple (acerca clips siguientes)"),
      QStringLiteral("Ctrl+C / Ctrl+V"), QStringLiteral("Copiar / pegar en el cabezal"),
      QStringLiteral("Ctrl+D"), QStringLiteral("Duplicar selección"),
      QStringLiteral("Ctrl+clic / Mayús+clic"), QStringLiteral("Añadir a selección / rango en pista"),
      QStringLiteral("M"), QStringLiteral("Añadir marcador"),
      QStringLiteral("I / O"), QStringLiteral("Entrada / salida de zona de trabajo"),
      QStringLiteral("Mayús+M / Ctrl+M"), QStringLiteral("Siguiente / anterior marcador"),
      QStringLiteral("Clic cabecera"), QStringLiteral("Mute o bloquear pista"),
      QStringLiteral("Menú clip"), QStringLiteral("Vincular / desvincular A/V"),
      QStringLiteral("1–7"), QStringLiteral("Medios / Fondo / Textos / Efectos / Grabar / Auto / Foto"),
      QStringLiteral("Ctrl+N / Ctrl+Mayús+O"), QStringLiteral("Proyecto nuevo / abrir"),
      QStringLiteral("Ctrl+S / Ctrl+E"), QStringLiteral("Guardar / exportar"),
      QStringLiteral("F11"), QStringLiteral("Pantalla completa"),
      QStringLiteral("Ctrl+rueda"), QStringLiteral("Zoom de la línea de tiempo"),
      QStringLiteral("?"), QStringLiteral("Esta lista"),
  };
  auto *keyHead = new QLabel(QStringLiteral("Tecla"), dlg);
  auto *actHead = new QLabel(QStringLiteral("Acción"), dlg);
  QFont bold = keyHead->font();
  bold.setBold(true);
  keyHead->setFont(bold);
  actHead->setFont(bold);
  grid->addWidget(keyHead, 0, 0);
  grid->addWidget(actHead, 0, 1);
  int r = 1;
  for (int i = 0; i + 1 < rows.size(); i += 2) {
    auto *k = new QLabel(rows[i], dlg);
    k->setObjectName(QStringLiteral("MonoLabel"));
    auto *a = new QLabel(rows[i + 1], dlg);
    a->setObjectName(QStringLiteral("MutedLabel"));
    grid->addWidget(k, r, 0);
    grid->addWidget(a, r, 1);
    ++r;
  }
  auto *close = new QPushButton(QStringLiteral("Cerrar"), dlg);
  grid->addWidget(close, r, 0, 1, 2, Qt::AlignRight);
  connect(close, &QPushButton::clicked, dlg, &QDialog::accept);
  dlg->exec();
  dlg->deleteLater();
}

void MainWindow::applyTimelineTool(int tool) {
  if (!m_timeline)
    return;
  const bool razor = tool == 1;
  m_timeline->setTool(razor ? TimelineWidget::Razor : TimelineWidget::Select);
  for (IconButton *b : {m_toolSelect, m_toolRazor}) {
    if (!b)
      continue;
    const bool active = (b == m_toolRazor) == razor;
    b->setProperty("active", active);
    b->setChecked(active);
    b->style()->unpolish(b);
    b->style()->polish(b);
    b->update();
  }
}

bool MainWindow::eventFilter(QObject *watched, QEvent *event) {
  Q_UNUSED(watched);
  if (event->type() == QEvent::ShortcutOverride && mainwindow_detail::focusIsTextInput()) {
    auto *ke = static_cast<QKeyEvent *>(event);
    if (!(ke->modifiers() & (Qt::ControlModifier | Qt::AltModifier | Qt::MetaModifier))) {
      event->accept();
      return true;
    }
  }
  return QMainWindow::eventFilter(watched, event);
}

void MainWindow::setupHotkeys() {
  qApp->installEventFilter(this);
}

void MainWindow::toggleFullscreen() {
  if (isFullScreen())
    showNormal();
  else
    showFullScreen();
}

void MainWindow::togglePanel(QWidget *panel, QAction *action) {
  if (!panel || !action)
    return;
  panel->setVisible(action->isChecked());
}

void MainWindow::showModule(int index) {
  const bool wasCapture = m_onCaptureRail;
  m_onCaptureRail = (index == mainwindow_detail::RailGrabar);
  if (wasCapture && !m_onCaptureRail && m_mediaLibrary)
    m_mediaLibrary->switchToProjectTab();
  const bool still = (index == mainwindow_detail::RailFoto);
  if (still && !m_onStillRail)
    snapshotNleLayout();
  if (m_leftStack) {
    int page = mainwindow_detail::RailMedios;
    if (index >= mainwindow_detail::RailMedios && index <= mainwindow_detail::RailFoto)
      page = index;
    m_leftStack->setCurrentIndex(page);
  }
  enterStillMode(still);
  if (m_onCaptureRail) {
    if (m_preview)
      m_preview->setPaused(true);
    stopEmptySequencePlayback();
  }
  setRailActive(index);
}

void MainWindow::syncMotionPanel() {
  if (!m_motion)
    return;
  const bool has = m_timeline && !m_timeline->selectedClipId().isEmpty();
  m_motion->setClipContext(has, has ? m_timeline->selectedClipEffects() : QStringList());
  m_motion->setTitleAnim(m_titleAnimIn, m_titleAnimOut);
}

void MainWindow::onDoctor() {
  const QJsonObject o = QJsonDocument::fromJson(EngineBridge::doctorJson().toUtf8()).object();
  const auto yn = [](bool v) { return v ? QStringLiteral("correcto") : QStringLiteral("falta"); };
  QMessageBox box(this);
  box.setWindowTitle(QStringLiteral("Doctor"));
  box.setText(
      QStringLiteral(
          "FFmpeg: %1\nFFprobe: %2\nWhisper: %3\nOpenCV/cara: %4\nMúsica: %5\n"
          "bed.mp3: %6\nCodificador: %7\nAPI local: %8\nDatos: %9\nRegistros: ")
          .arg(yn(o.value(QStringLiteral("ffmpeg")).toBool()),
               yn(o.value(QStringLiteral("ffprobe")).toBool()),
               yn(o.value(QStringLiteral("whisper")).toBool()),
               yn(o.value(QStringLiteral("face")).toBool()),
               yn(o.value(QStringLiteral("music")).toBool()),
               yn(o.value(QStringLiteral("bed_mp3")).toBool()),
               o.value(QStringLiteral("encoder")).toString(),
               yn(o.value(QStringLiteral("api_local")).toBool()),
               o.value(QStringLiteral("data_root")).toString())
      + o.value(QStringLiteral("state_dir")).toString());
  auto *installBtn = box.addButton(QStringLiteral("Instalar sidecars"), QMessageBox::AcceptRole);
  auto *openBtn = box.addButton(QStringLiteral("Abrir carpeta de datos"), QMessageBox::ActionRole);
  box.addButton(QStringLiteral("Cerrar"), QMessageBox::RejectRole);
  box.exec();
  if (box.clickedButton() == installBtn) {
    loadSidecarsAsync();
  } else if (box.clickedButton() == openBtn) {
    QDesktopServices::openUrl(
        QUrl::fromLocalFile(o.value(QStringLiteral("data_root")).toString()));
  }
}

void MainWindow::onFirstRun() {
  const QJsonObject o = QJsonDocument::fromJson(EngineBridge::doctorJson().toUtf8()).object();
  const bool whisperReady = o.value(QStringLiteral("whisper")).toBool();
  const auto yn = [](bool v) { return v ? QStringLiteral("correcto") : QStringLiteral("falta"); };
  QMessageBox box(this);
  box.setWindowTitle(QStringLiteral("Primeros pasos"));
  if (!whisperReady) {
    box.setText(QStringLiteral(
        "Importa un vídeo para editar, o instala Whisper para Automatizar con subtítulos. "
        "Cara y música son opcionales."));
    box.setInformativeText(
        QStringLiteral("Whisper: %1\nOpenCV: %2\nMúsica: %3")
            .arg(yn(o.value(QStringLiteral("whisper")).toBool()),
                 yn(o.value(QStringLiteral("face")).toBool()),
                 yn(o.value(QStringLiteral("music")).toBool())));
  } else {
    box.setText(QStringLiteral(
        "Importa tu primer vídeo para empezar a editar en la línea de tiempo o Automatizar."));
    box.setInformativeText(
        QStringLiteral("También puedes soltar un archivo en Medios o en Auto."));
  }
  auto *importBtn = box.addButton(QStringLiteral("Importar vídeo"), QMessageBox::AcceptRole);
  QAbstractButton *installBtn = nullptr;
  if (!whisperReady)
    installBtn = box.addButton(QStringLiteral("Instalar sidecars"), QMessageBox::ActionRole);
  box.addButton(QStringLiteral("Ver doctor"), QMessageBox::ActionRole);
  auto *laterBtn = box.addButton(QStringLiteral("Más tarde"), QMessageBox::RejectRole);
  box.exec();
  if (box.clickedButton() == importBtn) {
    QSettings().setValue(QStringLiteral("onboarding/done"), true);
    onImport();
    return;
  }
  if (installBtn && box.clickedButton() == installBtn) {
    loadSidecarsAsync();
    return;
  }
  if (box.clickedButton() == laterBtn) {
    QSettings().setValue(QStringLiteral("onboarding/done"), true);
    return;
  }
  if (box.buttonRole(box.clickedButton()) == QMessageBox::ActionRole)
    onDoctor();
}

void MainWindow::applyDefaultLayout() {
  if (!m_centerSplit || !m_verticalSplit)
    return;
  const QList<int> center = {vs::theme::catalogDefault, 800, vs::theme::inspectorDefault};
  m_centerSplit->setSizes(center);
  const int totalH = qMax(600, height() - 40);
  m_verticalSplit->setSizes({totalH - vs::theme::timelineDefault, vs::theme::timelineDefault});
}

void MainWindow::restoreUiLayout(const QJsonObject &ui) {
  if (!m_centerSplit || !m_verticalSplit || ui.isEmpty())
    return;
  const int cat =
      qBound(vs::theme::catalogMin, ui.value(QStringLiteral("catalog")).toInt(vs::theme::catalogDefault),
             vs::theme::catalogMax);
  const int insp = qBound(vs::theme::inspectorMin,
                          ui.value(QStringLiteral("inspector")).toInt(vs::theme::inspectorDefault),
                          vs::theme::inspectorMax);
  const int tl = qBound(vs::theme::timelineMin,
                        ui.value(QStringLiteral("timeline")).toInt(vs::theme::timelineDefault),
                        vs::theme::timelineMax);
  const int mid = qMax(400, width() - cat - insp - vs::theme::railWidth);
  m_centerSplit->setSizes({cat, mid, insp});
  const int totalH = qMax(400, height() - 40);
  m_verticalSplit->setSizes({totalH - tl, tl});
  if (m_timeline) {
    if (ui.contains(QStringLiteral("pps")))
      m_timeline->setPixelsPerSecond(ui.value(QStringLiteral("pps")).toDouble(40.0));
    if (ui.contains(QStringLiteral("playhead")))
      m_timeline->setPlayhead(ui.value(QStringLiteral("playhead")).toDouble());
  }
  if (ui.contains(QStringLiteral("previewSequence"))) {
    m_previewSequenceMode = ui.value(QStringLiteral("previewSequence")).toBool(true);
    if (m_transport)
      m_transport->setPreviewModeSequence(m_previewSequenceMode);
  }
}

QJsonObject MainWindow::uiLayoutJson() const {
  QJsonObject ui;
  if (m_centerSplit && m_centerSplit->count() >= 3) {
    const QList<int> s = m_centerSplit->sizes();
    ui.insert(QStringLiteral("catalog"), s[0]);
    ui.insert(QStringLiteral("inspector"), s[2]);
  }
  if (m_verticalSplit && m_verticalSplit->count() >= 2) {
    const QList<int> s = m_verticalSplit->sizes();
    ui.insert(QStringLiteral("timeline"), s[1]);
  }
  if (m_timeline) {
    ui.insert(QStringLiteral("pps"), m_timeline->pixelsPerSecond());
    ui.insert(QStringLiteral("playhead"), m_timeline->playhead());
  }
  ui.insert(QStringLiteral("previewSequence"), m_previewSequenceMode);
  return ui;
}

void MainWindow::onLayoutChanged() { persistSplitters(); }

void MainWindow::closeEvent(QCloseEvent *event) {
  if (m_dirty) {
    QMessageBox box(this);
    box.setWindowTitle(QStringLiteral("Salir"));
    box.setText(QStringLiteral("Hay cambios sin guardar."));
    auto *saveBtn = box.addButton(QStringLiteral("Guardar"), QMessageBox::AcceptRole);
    auto *discardBtn = box.addButton(QStringLiteral("Descartar"), QMessageBox::DestructiveRole);
    auto *cancelBtn = box.addButton(QStringLiteral("Cancelar"), QMessageBox::RejectRole);
    for (QAbstractButton *btn : {saveBtn, discardBtn, cancelBtn}) {
      if (!btn)
        continue;
      btn->setCursor(Qt::PointingHandCursor);
      if (auto *pb = qobject_cast<QPushButton *>(btn)) {
        pb->setAutoDefault(false);
        pb->setDefault(false);
      }
    }
    box.exec();
    if (box.clickedButton() == cancelBtn) {
      event->ignore();
      return;
    }
    if (box.clickedButton() == saveBtn) {
      onSave();
      if (m_dirty) {
        event->ignore();
        return;
      }
    }
  }
  // Llegar aquí es un cierre limpio (guardado o descartado a propósito): el
  // autosave ya no representa trabajo en riesgo y no debe pedir recuperación.
  clearAutosave();
  persistSplitters();
  QMainWindow::closeEvent(event);
}

void MainWindow::onAbout() {
  QMessageBox::about(
      this, QStringLiteral("Acerca de Video Studio"),
      QStringLiteral("Video Studio %1\n\nEditor nativo Qt 6 + Rust.\n"
                     "Vista previa: un archivo en libmpv (el clip bajo el cabezal).\n"
                     "Exportación: concat de la pista de vídeo, look, títulos y SRT opcional.\n"
                     "Los espacios vacíos del timeline se rellenan con el fondo de composición "
                     "(rail Fondo), tanto en la vista previa como en la exportación.\n"
                     "Autoguardado cada 30 s; al arrancar se ofrece recuperar si la sesión "
                     "anterior no cerró bien.")
          .arg(EngineBridge::version()));
}

void MainWindow::persistSplitters() {
  if (m_onStillRail || m_layoutLocked)
    return;
  if (!nleLayoutSane())
    return;
  QSettings settings;
  settings.setValue(QStringLiteral("ui/layoutVersion"), mainwindow_detail::kUiLayoutVersion);
  if (m_centerSplit)
    settings.setValue(QStringLiteral("ui/center"), m_centerSplit->saveState());
  if (m_verticalSplit)
    settings.setValue(QStringLiteral("ui/vertical"), m_verticalSplit->saveState());
}

void MainWindow::snapshotNleLayout() {
  if (m_centerSplit)
    m_nleCenterSizes = m_centerSplit->sizes();
  if (m_verticalSplit)
    m_nleVerticalSizes = m_verticalSplit->sizes();
  m_haveNleLayoutSnapshot = nleLayoutSane();
}

void MainWindow::restoreNleLayout() {
  if (m_haveNleLayoutSnapshot && m_centerSplit &&
      m_nleCenterSizes.size() == m_centerSplit->count())
    m_centerSplit->setSizes(m_nleCenterSizes);
  if (m_haveNleLayoutSnapshot && m_verticalSplit &&
      m_nleVerticalSizes.size() == m_verticalSplit->count())
    m_verticalSplit->setSizes(m_nleVerticalSizes);
  if (!nleLayoutSane())
    applyDefaultLayout();
}

bool MainWindow::nleLayoutSane() const {
  return mainwindow_detail::nleCenterLayoutSane(m_centerSplit) &&
         mainwindow_detail::nleVerticalLayoutSane(m_verticalSplit);
}

void MainWindow::enterStillMode(bool on) {
  if (m_onStillRail == on && m_centerModeStack &&
      m_centerModeStack->currentIndex() == (on ? 1 : 0))
    return;

  m_layoutLocked = true;

  if (on)
    snapshotNleLayout();

  m_onStillRail = on;
  if (m_centerModeStack)
    m_centerModeStack->setCurrentIndex(on ? 1 : 0);
  if (m_timelinePanel) {
    if (on)
      m_timelinePanel->hide();
    else
      m_timelinePanel->setVisible(!m_actTimeline || m_actTimeline->isChecked());
  }
  if (m_rightPanel) {
    if (on)
      m_rightPanel->hide();
    else
      m_rightPanel->setVisible(!m_actInspectorPanel || m_actInspectorPanel->isChecked());
  }

  if (on) {
    if (m_preview)
      m_preview->setPaused(true);
    stopEmptySequencePlayback();
    refreshStillAssets();
    m_layoutLocked = false;
  } else {
    restoreNleLayout();
    QTimer::singleShot(0, this, [this] {
      restoreNleLayout();
      m_layoutLocked = false;
      persistSplitters();
    });
  }
}

void MainWindow::refreshStillAssets() {
  if (!m_stillPanel)
    return;
  QVector<QPair<QString, QString>> rows;
  const QJsonArray arr =
      QJsonDocument::fromJson(EngineBridge::listAssetsJson().toUtf8()).array();
  for (const QJsonValue &v : arr) {
    const QJsonObject o = v.toObject();
    const QString id = o.value(QStringLiteral("id")).toString();
    if (id.isEmpty())
      continue;
    const QString name = o.value(QStringLiteral("original_name")).toString(id);
    rows.push_back({id, name});
  }
  m_stillPanel->setAssets(rows);
  const QString sel = m_stillPanel->selectedAsset();
  if (!sel.isEmpty()) {
    const double dur = EngineBridge::assetDuration(sel);
    if (m_stillWorkspace)
      m_stillWorkspace->setScrubRange(dur > 0 ? dur : 60.0);
    m_stillPanel->setTime(m_stillPanel->timeSec(), dur > 0 ? dur : 60.0);
  }
}

void MainWindow::stillGrabAt(double atSec) {
  if (!m_stillPanel || !m_stillWorkspace)
    return;
  const QString assetId = m_stillPanel->selectedAsset();
  if (assetId.isEmpty()) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Elige una fuente en Foto"));
    return;
  }
  if (m_stillWorkspace)
    m_stillWorkspace->setScrubTime(atSec);
  m_stillPanel->setTime(atSec, -1.0);
  if (m_studioStatus)
    m_studioStatus->setNotice(QStringLiteral("Capturando fotograma…"));

  // extractFrame lanza ffmpeg y luego hay que decodificar el PNG: las dos cosas
  // fuera del hilo de UI. Con scrub rápido sólo interesa la última petición.
  const quint64 seq = ++m_stillGrabSeq;
  auto *watcher = new QFutureWatcher<QPair<QString, QImage>>(this);
  connect(watcher, &QFutureWatcher<QPair<QString, QImage>>::finished, this,
          [this, watcher, seq, atSec] {
            const QPair<QString, QImage> res = watcher->result();
            watcher->deleteLater();
            if (seq != m_stillGrabSeq)
              return;
            if (res.first.isEmpty()) {
              if (m_studioStatus)
                m_studioStatus->setNotice(EngineBridge::lastError());
              return;
            }
            if (res.second.isNull()) {
              if (m_studioStatus)
                m_studioStatus->setNotice(QStringLiteral("No se pudo cargar el fotograma"));
              return;
            }
            if (!m_stillWorkspace)
              return;
            m_stillWorkspace->canvas()->setBaseImage(res.second);
            m_stillWorkspace->setExportEnabled(true);
            if (m_studioStatus)
              m_studioStatus->setNotice(
                  QStringLiteral("Fotograma capturado a %1 s").arg(atSec, 0, 'f', 2));
          });
  watcher->setFuture(QtConcurrent::run([assetId, atSec] {
    const QString path = EngineBridge::extractFrame(assetId, atSec);
    return qMakePair(path, path.isEmpty() ? QImage() : QImage(path));
  }));
}

void MainWindow::stillAddOverlay(const QString &kind) {
  if (!m_stillWorkspace)
    return;
  StillCanvas *c = m_stillWorkspace->canvas();
  if (c->baseImage().isNull()) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Captura un fotograma primero"));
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
  if (m_stillPanel)
    m_stillPanel->setOverlayEditor(o, true);
}

void MainWindow::stillRemoveOverlay() {
  if (!m_stillWorkspace)
    return;
  StillCanvas *c = m_stillWorkspace->canvas();
  const QString id = c->selectedOverlay();
  if (id.isEmpty())
    return;
  auto overlays = c->overlays();
  overlays.erase(std::remove_if(overlays.begin(), overlays.end(),
                                 [&](const vs::StillOverlay &o) { return o.id == id; }),
                 overlays.end());
  c->setOverlays(overlays);
  c->setSelectedOverlay({});
  if (m_stillPanel)
    m_stillPanel->setOverlayEditor({}, false);
}

void MainWindow::stillApplyOverlayProps() {
  if (!m_stillPanel || !m_stillWorkspace)
    return;
  StillCanvas *c = m_stillWorkspace->canvas();
  const QString id = c->selectedOverlay();
  if (id.isEmpty())
    return;
  const vs::StillOverlay edited = m_stillPanel->overlayFromEditor();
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

void MainWindow::stillAddToMedia() {
  if (!m_stillWorkspace)
    return;
  const QImage baked = m_stillWorkspace->canvas()->bake();
  if (baked.isNull()) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Nada que exportar"));
    return;
  }
  const QString dir = QDir(EngineBridge::dataRoot()).filePath(QStringLiteral("tmp"));
  QDir().mkpath(dir);
  const QString out =
      QDir(dir).filePath(QStringLiteral("still-%1.png")
                             .arg(QUuid::createUuid().toString(QUuid::WithoutBraces).left(8)));
  if (!baked.save(out, "PNG")) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("No se pudo guardar el PNG"));
    return;
  }
  const QString result = EngineBridge::importFile(out, true);
  if (result.isEmpty()) {
    if (m_studioStatus)
      m_studioStatus->setNotice(EngineBridge::lastError());
    return;
  }
  refreshAssets();
  refreshStillAssets();
  if (m_studioStatus)
    m_studioStatus->setNotice(QStringLiteral("Imagen añadida a Medios"));
}

void MainWindow::stillDownload() {
  if (!m_stillWorkspace)
    return;
  const QImage baked = m_stillWorkspace->canvas()->bake();
  if (baked.isNull()) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("Nada que descargar"));
    return;
  }
  const QString path = QFileDialog::getSaveFileName(
      this, QStringLiteral("Descargar imagen"),
      QDir::home().filePath(QStringLiteral("miniatura.png")),
      QStringLiteral("PNG (*.png);;JPEG (*.jpg *.jpeg)"));
  if (path.isEmpty())
    return;
  const char *fmt = path.endsWith(QLatin1String(".jpg"), Qt::CaseInsensitive) ||
                            path.endsWith(QLatin1String(".jpeg"), Qt::CaseInsensitive)
                        ? "JPEG"
                        : "PNG";
  if (!baked.save(path, fmt)) {
    if (m_studioStatus)
      m_studioStatus->setNotice(QStringLiteral("No se pudo guardar"));
    return;
  }
  if (m_studioStatus)
    m_studioStatus->setNotice(QStringLiteral("Guardado: %1").arg(QFileInfo(path).fileName()));
}

