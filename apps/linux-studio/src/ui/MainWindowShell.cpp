#include "ui/MainWindow.h"
#include "ui/MainWindowHelpers.h"
#include "ui/AutomatePanel.h"
#include "ui/DoctorCache.h"
#include "ui/TimelineWidget.h"
#include "ui/TimelineRangeStrip.h"
#include "ui/CanvasOverlay.h"
#include "ui/InspectorPanel.h"
#include "ui/StudioSidePanels.h"
#include "ui/ProjectsDialog.h"
#include "ui/SettingsDialog.h"
#include "ui/TransportBar.h"
#include "ui/StudioStatusBar.h"
#include "ui/MediaLibraryPanel.h"
#include "ui/CapturePanel.h"
#include "ui/MotionPanel.h"
#include "ui/StillStudioWindow.h"
#include "ui/RailButton.h"
#include "ui/IconButton.h"
#include "ui/IconHelper.h"
#include "ui/Theme.h"
#include "ui/StudioSplitter.h"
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
#include <QPixmap>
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
  auto *actNew =
      file->addAction(QStringLiteral("Nuevo proyecto…"), this, &MainWindow::onNewProject);
  actNew->setShortcut(QKeySequence::New);
  auto *actOpen =
      file->addAction(QStringLiteral("Abrir proyecto…"), this, &MainWindow::onOpenProject);
  actOpen->setShortcut(QKeySequence(Qt::CTRL | Qt::SHIFT | Qt::Key_O));
  auto *actImport = file->addAction(QStringLiteral("Importar…"), this, &MainWindow::onImport);
  actImport->setShortcuts({QKeySequence::Open, QKeySequence(Qt::CTRL | Qt::Key_I)});
  auto *actSave = file->addAction(QStringLiteral("Guardar"), this, &MainWindow::onSave);
  actSave->setShortcut(QKeySequence::Save);
  auto *actSaveAs = file->addAction(QStringLiteral("Guardar como…"), this, &MainWindow::onSaveAs);
  actSaveAs->setShortcut(QKeySequence(Qt::CTRL | Qt::SHIFT | Qt::Key_S));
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
  connect(actPlayOnly, &QAction::triggered, this, [this] { onPlayPause(); });
  auto *actFrameBack = edit->addAction(QStringLiteral("Fotograma anterior"));
  actFrameBack->setShortcut(Qt::Key_Left);
  connect(actFrameBack, &QAction::triggered, this, [this] { stepPlayheadFrames(-1); });
  auto *actFrameFwd = edit->addAction(QStringLiteral("Fotograma siguiente"));
  actFrameFwd->setShortcut(Qt::Key_Right);
  connect(actFrameFwd, &QAction::triggered, this, [this] { stepPlayheadFrames(1); });
  edit->addSeparator();
  auto *actSelect = edit->addAction(QStringLiteral("Herramienta seleccionar"));
  actSelect->setShortcut(Qt::Key_V);
  connect(actSelect, &QAction::triggered, this, [this] { applyTimelineTool(0); });
  auto *actRazor = edit->addAction(QStringLiteral("Herramienta cuchilla"));
  actRazor->setShortcut(Qt::Key_C);
  connect(actRazor, &QAction::triggered, this, [this] { applyTimelineTool(1); });
  auto *actEscSelect = edit->addAction(QStringLiteral("Volver a seleccionar"));
  actEscSelect->setShortcut(Qt::Key_Escape);
  connect(actEscSelect, &QAction::triggered, this, [this] { applyTimelineTool(0); });
  auto *actSplit = edit->addAction(QStringLiteral("Cortar en el cabezal"));
  actSplit->setShortcuts({QKeySequence(Qt::Key_B), QKeySequence(Qt::Key_S)});
  connect(actSplit, &QAction::triggered, this, [this] {
    if (m_timeline)
      m_timeline->splitAtPlayhead();
  });
  auto *actRipple = edit->addAction(QStringLiteral("Borrar clip (ripple)"));
  actRipple->setShortcut(Qt::Key_Delete);
  connect(actRipple, &QAction::triggered, this, [this] {
    if (m_mediaLibrary && m_mediaLibrary->assetsHaveFocus())
      return;
    if (!m_timeline)
      return;
    m_timeline->rippleDeleteSelected();
    markDirty();
  });
  auto *actLift = edit->addAction(QStringLiteral("Quitar clip (dejar hueco)"));
  actLift->setShortcut(QKeySequence(Qt::SHIFT | Qt::Key_Delete));
  connect(actLift, &QAction::triggered, this, [this] {
    if (!m_timeline)
      return;
    m_timeline->liftDeleteSelected();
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
  view->addAction(QStringLiteral("Medios"), this,
                  [this] { showModule(mainwindow_detail::RailMedios); })
      ->setShortcut(Qt::Key_1);
  view->addAction(QStringLiteral("Fondo"), this,
                  [this] { showModule(mainwindow_detail::RailFondo); })
      ->setShortcut(Qt::Key_2);
  view->addAction(QStringLiteral("Textos"), this,
                  [this] { showModule(mainwindow_detail::RailTextos); })
      ->setShortcut(Qt::Key_3);
  view->addAction(QStringLiteral("Efectos"), this,
                  [this] { showModule(mainwindow_detail::RailEfectos); })
      ->setShortcut(Qt::Key_4);
  view->addAction(QStringLiteral("Grabar"), this,
                  [this] { showModule(mainwindow_detail::RailGrabar); })
      ->setShortcut(Qt::Key_5);
  view->addAction(QStringLiteral("Automatizar"), this,
                  [this] { showModule(mainwindow_detail::RailAuto); })
      ->setShortcut(Qt::Key_6);
  view->addAction(QStringLiteral("Editor de fotos"), this, &MainWindow::openStillStudio)
      ->setShortcut(Qt::Key_7);

  view->addSeparator();
  view->addAction(QStringLiteral("Vista previa de la secuencia"), this,
                  [this] { applyPreviewModeToggle(true); });
  view->addAction(QStringLiteral("Vista previa del medio"), this,
                  [this] { applyPreviewModeToggle(false); });

  auto *panelsMenu = view->addMenu(QStringLiteral("Paneles"));
  m_actCatalog = panelsMenu->addAction(QStringLiteral("Panel izquierdo"));
  m_actCatalog->setCheckable(true);
  m_actCatalog->setChecked(true);
  connect(m_actCatalog, &QAction::triggered, this,
          [this] { togglePanel(m_mediaPanel, m_actCatalog); });

  m_actInspectorPanel = panelsMenu->addAction(QStringLiteral("Inspector"));
  m_actInspectorPanel->setCheckable(true);
  m_actInspectorPanel->setChecked(true);
  connect(m_actInspectorPanel, &QAction::triggered, this,
          [this] { togglePanel(m_rightPanel, m_actInspectorPanel); });

  m_actTimeline = panelsMenu->addAction(QStringLiteral("Línea de tiempo"));
  m_actTimeline->setCheckable(true);
  m_actTimeline->setChecked(true);
  connect(m_actTimeline, &QAction::triggered, this,
          [this] { togglePanel(m_timelinePanel, m_actTimeline); });

  view->addSeparator();
  auto *aspectMenu = view->addMenu(QStringLiteral("Proporción"));
  m_aspectGroup = new QActionGroup(this);
  m_aspectGroup->setExclusive(true);
  const struct {
    const char *id;
    const char *label;
  } aspectOpts[] = {
      {"16:9", "16:9 horizontal"}, {"9:16", "9:16 vertical"}, {"1:1", "1:1 cuadrado"}};
  for (const auto &opt : aspectOpts) {
    auto *act = aspectMenu->addAction(QString::fromUtf8(opt.label));
    act->setCheckable(true);
    act->setData(QString::fromUtf8(opt.id));
    m_aspectGroup->addAction(act);
    connect(act, &QAction::triggered, this,
            [this, aspect = QString::fromUtf8(opt.id)] { setProjectAspect(aspect); });
  }
  if (QAction *first = m_aspectGroup->actions().value(0))
    first->setChecked(true);

  view->addSeparator();
  auto *fullScreen = view->addAction(QStringLiteral("Pantalla completa"));
  fullScreen->setShortcut(QKeySequence(Qt::Key_F11));
  connect(fullScreen, &QAction::triggered, this, &MainWindow::toggleFullscreen);

  auto *help = menuBar()->addMenu(QStringLiteral("Ayuda"));
  help->addAction(QStringLiteral("Ajustes"), this, &MainWindow::showSettingsDialog);
  help->addAction(QStringLiteral("Doctor (entorno)"), this, &MainWindow::onDoctor);
  auto *actShortcuts =
      help->addAction(QStringLiteral("Atajos (?)"), this, &MainWindow::showShortcutsDialog);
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
      QStringLiteral("Espacio"),
      QStringLiteral("Reproducir / pausa"),
      QStringLiteral("J / K / L"),
      QStringLiteral("−1 s / pausa / reproducir"),
      QStringLiteral("← / →"),
      QStringLiteral("Fotograma anterior / siguiente"),
      QStringLiteral("V / C / Esc"),
      QStringLiteral("Seleccionar / cuchilla / volver"),
      QStringLiteral("B / S"),
      QStringLiteral("Partir en el cabezal"),
      QStringLiteral("Supr"),
      QStringLiteral("Borrar con ripple (acerca clips siguientes)"),
      QStringLiteral("Mayús+Supr"),
      QStringLiteral("Quitar clip y dejar hueco"),
      QStringLiteral("Ctrl+C / Ctrl+V"),
      QStringLiteral("Copiar / pegar en el cabezal"),
      QStringLiteral("Ctrl+D"),
      QStringLiteral("Duplicar selección"),
      QStringLiteral("Ctrl+clic / Mayús+clic"),
      QStringLiteral("Añadir a selección / rango en pista"),
      QStringLiteral("M"),
      QStringLiteral("Añadir marcador"),
      QStringLiteral("I / O"),
      QStringLiteral("Entrada / salida de zona de trabajo"),
      QStringLiteral("Mayús+M / Ctrl+M"),
      QStringLiteral("Siguiente / anterior marcador"),
      QStringLiteral("Clic cabecera"),
      QStringLiteral("Mute o bloquear pista"),
      QStringLiteral("Menú clip"),
      QStringLiteral("Vincular / desvincular A/V"),
      QStringLiteral("1–6"),
      QStringLiteral("Medios / Fondo / Textos / Efectos / Grabar / Auto"),
      QStringLiteral("7"),
      QStringLiteral("Editor de fotos (ventana)"),
      QStringLiteral("Ctrl+N / Ctrl+Mayús+O"),
      QStringLiteral("Proyecto nuevo / abrir"),
      QStringLiteral("Ctrl+S / Ctrl+E"),
      QStringLiteral("Guardar / exportar"),
      QStringLiteral("Ctrl+Z / Ctrl+Y"),
      QStringLiteral("Deshacer / rehacer"),
      QStringLiteral("F11"),
      QStringLiteral("Pantalla completa"),
      QStringLiteral("Ctrl+rueda"),
      QStringLiteral("Zoom de la línea de tiempo"),
      QStringLiteral("?"),
      QStringLiteral("Esta lista"),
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

void MainWindow::showSettingsDialog() {
  auto *dlg = new SettingsDialog(this);
  connect(dlg, &SettingsDialog::filmstripRepeatChanged, this, [this](bool repeat) {
    if (m_timeline)
      m_timeline->setFilmstripRepeat(repeat);
  });
  connect(dlg, &SettingsDialog::minSpanChanged, this, [this](double seconds) {
    if (m_timeline)
      m_timeline->setMinSpanSeconds(seconds);
  });
  dlg->exec();
  dlg->deleteLater();
}

void MainWindow::applyTimelineTool(int tool) {
  if (!m_timeline)
    return;
  const bool razor = tool == 1;
  m_timeline->setTool(razor ? TimelineWidget::Razor : TimelineWidget::Select);
  auto polishTool = [](IconButton *btn, bool on) {
    if (!btn)
      return;
    btn->setProperty("active", on);
    btn->setChecked(on);
    btn->style()->unpolish(btn);
    btn->style()->polish(btn);
    btn->update();
  };
  polishTool(m_toolSelect, !razor);
  polishTool(m_toolRazor, razor);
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

void MainWindow::setupHotkeys() { qApp->installEventFilter(this); }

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
  if (m_leftStack) {
    int page = mainwindow_detail::RailMedios;
    if (index >= mainwindow_detail::RailMedios && index <= mainwindow_detail::RailAuto)
      page = index;
    m_leftStack->setCurrentIndex(page);
  }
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
  m_motion->setClipContext(has, has ? m_timeline->selectedClip() : TimelineClip{});
  m_motion->setTitleAnim(m_titleAnimIn, m_titleAnimOut);
}

void MainWindow::onDoctor() {
  if (m_studioStatus)
    m_studioStatus->setNotice(QStringLiteral("Comprobando herramientas…"));
  vs::doctor::refresh(
      this,
      [this](const QJsonObject &o) {
        if (m_studioStatus)
          m_studioStatus->setNotice({});
        showDoctorDialog(o);
      },
      true);
}

void MainWindow::showDoctorDialog(const QJsonObject &o) {
  const auto yn = [](bool v) { return v ? QStringLiteral("correcto") : QStringLiteral("falta"); };
  QMessageBox box(this);
  box.setWindowTitle(QStringLiteral("Doctor"));
  box.setText(QStringLiteral("FFmpeg: %1\nFFprobe: %2\nWhisper: %3\nOpenCV/cara: %4\nMúsica: %5\n"
                             "bed.mp3: %6\nCodificador: %7\nAPI local: %8\nDatos: %9\nRegistros: ")
                  .arg(yn(o.value(QStringLiteral("ffmpeg")).toBool()),
                       yn(o.value(QStringLiteral("ffprobe")).toBool()),
                       yn(o.value(QStringLiteral("whisper")).toBool()),
                       yn(o.value(QStringLiteral("face")).toBool()),
                       yn(o.value(QStringLiteral("music")).toBool()),
                       yn(o.value(QStringLiteral("bed_mp3")).toBool()),
                       o.value(QStringLiteral("encoder")).toString(),
                       yn(o.value(QStringLiteral("api_local")).toBool()),
                       o.value(QStringLiteral("data_root")).toString()) +
              o.value(QStringLiteral("state_dir")).toString());
  auto *installBtn = box.addButton(QStringLiteral("Instalar sidecars"), QMessageBox::AcceptRole);
  auto *openBtn = box.addButton(QStringLiteral("Abrir carpeta de datos"), QMessageBox::ActionRole);
  box.addButton(QStringLiteral("Cerrar"), QMessageBox::RejectRole);
  box.exec();
  if (box.clickedButton() == installBtn) {
    loadSidecarsAsync();
  } else if (box.clickedButton() == openBtn) {
    QDesktopServices::openUrl(QUrl::fromLocalFile(o.value(QStringLiteral("data_root")).toString()));
  }
}

void MainWindow::onFirstRun() {
  vs::doctor::refresh(this, [this](const QJsonObject &o) { showFirstRunDialog(o); });
}

void MainWindow::showFirstRunDialog(const QJsonObject &o) {
  const bool whisperReady = o.value(QStringLiteral("whisper")).toBool();
  const auto yn = [](bool v) { return v ? QStringLiteral("correcto") : QStringLiteral("falta"); };
  QMessageBox box(this);
  box.setWindowTitle(QStringLiteral("Primeros pasos"));
  box.setText(QStringLiteral("De la grabación al corte publicable.\n\n"
                             "1. Importa o graba.\n"
                             "2. Automatiza silencios y subtítulos.\n"
                             "3. Pule en la línea de tiempo.\n"
                             "4. Exporta (Ctrl+E)."));
  if (!whisperReady) {
    box.setInformativeText(QStringLiteral("Whisper: %1 — hace falta para subtítulos automáticos.\n"
                                          "OpenCV: %2\nMúsica: %3")
                               .arg(yn(o.value(QStringLiteral("whisper")).toBool()),
                                    yn(o.value(QStringLiteral("face")).toBool()),
                                    yn(o.value(QStringLiteral("music")).toBool())));
  } else {
    box.setInformativeText(
        QStringLiteral("Suelta un archivo en Medios o graba la pantalla (tecla 5)."));
  }
  auto *importBtn = box.addButton(QStringLiteral("Importar"), QMessageBox::AcceptRole);
  auto *grabBtn = box.addButton(QStringLiteral("Grabar"), QMessageBox::ActionRole);
  QAbstractButton *installBtn = nullptr;
  if (!whisperReady)
    installBtn = box.addButton(QStringLiteral("Instalar Whisper"), QMessageBox::ActionRole);
  auto *laterBtn = box.addButton(QStringLiteral("Más tarde"), QMessageBox::RejectRole);
  box.exec();
  if (box.clickedButton() == importBtn) {
    QSettings().setValue(QStringLiteral("onboarding/done"), true);
    onImport();
    return;
  }
  if (box.clickedButton() == grabBtn) {
    QSettings().setValue(QStringLiteral("onboarding/done"), true);
    showModule(mainwindow_detail::RailGrabar);
    return;
  }
  if (installBtn && box.clickedButton() == installBtn) {
    loadSidecarsAsync();
    return;
  }
  if (box.clickedButton() == laterBtn)
    QSettings().setValue(QStringLiteral("onboarding/done"), true);
}

void MainWindow::applyDefaultLayout() {
  if (!m_centerSplit || !m_verticalSplit)
    return;
  const int totalW = m_centerSplit->width() > 0 ? m_centerSplit->width()
                                                : qMax(800, width() - vs::theme::railWidth);
  const int mid = qMax(400, totalW - vs::theme::catalogDefault - vs::theme::inspectorDefault);
  mainwindow_detail::applyFittedSizes(m_centerSplit,
                                      {vs::theme::catalogDefault, mid, vs::theme::inspectorDefault},
                                      {vs::theme::catalogMin, 200, vs::theme::inspectorMin});
  m_verticalSplit->setBottomHeight(vs::theme::timelineDefault);
}

void MainWindow::restoreUiLayout(const QJsonObject &ui) {
  if (!m_centerSplit || !m_verticalSplit || ui.isEmpty())
    return;
  const int cat = qBound(vs::theme::catalogMin,
                         ui.value(QStringLiteral("catalog")).toInt(vs::theme::catalogDefault),
                         vs::theme::catalogMax);
  const int insp = qBound(vs::theme::inspectorMin,
                          ui.value(QStringLiteral("inspector")).toInt(vs::theme::inspectorDefault),
                          vs::theme::inspectorMax);
  const int tl = qBound(vs::theme::timelineMin,
                        ui.value(QStringLiteral("timeline")).toInt(vs::theme::timelineDefault),
                        vs::theme::timelineMax);
  const int totalW = m_centerSplit->width() > 0 ? m_centerSplit->width()
                                                : qMax(400, width() - vs::theme::railWidth);
  const int mid = qMax(400, totalW - cat - insp);
  mainwindow_detail::applyFittedSizes(m_centerSplit, {cat, mid, insp},
                                      {vs::theme::catalogMin, 200, vs::theme::inspectorMin});
  m_verticalSplit->setBottomHeight(tl);
  if (m_timeline) {
    if (ui.contains(QStringLiteral("pps")))
      m_timeline->setPixelsPerSecond(ui.value(QStringLiteral("pps")).toDouble(40.0));
    if (ui.contains(QStringLiteral("playhead")))
      m_timeline->setPlayhead(ui.value(QStringLiteral("playhead")).toDouble());
  }
  if (ui.contains(QStringLiteral("previewSequence"))) {
    m_previewSequenceMode = ui.value(QStringLiteral("previewSequence")).toBool(true);
    syncPreviewModeChrome();
  }
}

QJsonObject MainWindow::uiLayoutJson() const {
  QJsonObject ui;
  if (m_centerSplit && m_centerSplit->count() >= 3) {
    const QList<int> s = m_centerSplit->sizes();
    ui.insert(QStringLiteral("catalog"), s[0]);
    ui.insert(QStringLiteral("inspector"), s[2]);
  }
  if (m_verticalSplit)
    ui.insert(QStringLiteral("timeline"), m_verticalSplit->bottomHeight());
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
      QStringLiteral(
          "Video Studio %1\n\n"
          "De la grabación al corte publicable: automatiza lo repetitivo, "
          "pule en la línea de tiempo. Todo en local, en Linux.\n\n"
          "1. Importa o graba.\n"
          "2. Automatiza silencios y subtítulos (tecla 6).\n"
          "3. Pule en la línea de tiempo.\n"
          "4. Exporta (Ctrl+E).\n\n"
          "Vista previa: Secuencia o Medio en la barra bajo el reproductor "
          "(también Ver → Vista previa). Clic en un medio o en la línea de tiempo "
          "cambia el modo.\n"
          "Exportación: el corte de la pista 0 con look, títulos, SRT y transiciones.\n\n"
          "Editor nativo Qt 6 + Rust. Autoguardado cada 30 s.")
          .arg(EngineBridge::version()));
}

void MainWindow::persistSplitters() {
  if (!nleLayoutSane())
    return;
  QSettings settings;
  settings.setValue(QStringLiteral("ui/layoutVersion"), mainwindow_detail::kUiLayoutVersion);
  if (m_centerSplit)
    settings.setValue(QStringLiteral("ui/center"), m_centerSplit->saveState());
  if (m_verticalSplit)
    settings.setValue(QStringLiteral("ui/timelineH"), m_verticalSplit->bottomHeight());
}

bool MainWindow::nleLayoutSane() const {
  return mainwindow_detail::nleCenterLayoutSane(m_centerSplit) && m_verticalSplit &&
         m_verticalSplit->layoutSane();
}

void MainWindow::openStillStudio() {
  if (m_stillStudio) {
    m_stillStudio->refreshAssets();
    m_stillStudio->show();
    m_stillStudio->raise();
    m_stillStudio->activateWindow();
    return;
  }
  m_stillStudio = new StillStudioWindow(this);
  connect(m_stillStudio, &StillStudioWindow::mediaAdded, this, &MainWindow::refreshAssets);
  m_stillStudio->show();
}
