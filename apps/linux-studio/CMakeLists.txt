cmake_minimum_required(VERSION 3.21)
project(video-studio-linux LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)
set(CMAKE_AUTORCC ON)
set(CMAKE_AUTOUIC ON)

set(STUDIO_CARGO_PROFILE "release" CACHE STRING "Cargo profile: release or debug")
set(STUDIO_RUST_TARGET_DIR "${CMAKE_CURRENT_SOURCE_DIR}/target")
set(STUDIO_ENGINE_SO "${STUDIO_RUST_TARGET_DIR}/${STUDIO_CARGO_PROFILE}/libstudio_engine.so")

if(STUDIO_CARGO_PROFILE STREQUAL "release")
  set(STUDIO_CARGO_FLAGS --release)
else()
  set(STUDIO_CARGO_FLAGS)
endif()

file(GLOB_RECURSE STUDIO_RUST_SOURCES
  "${CMAKE_CURRENT_SOURCE_DIR}/crates/*.rs"
  "${CMAKE_CURRENT_SOURCE_DIR}/Cargo.toml"
  "${CMAKE_CURRENT_SOURCE_DIR}/Cargo.lock"
  "${CMAKE_CURRENT_SOURCE_DIR}/crates/*/Cargo.toml"
)

add_custom_command(
  OUTPUT "${STUDIO_ENGINE_SO}"
  COMMAND ${CMAKE_COMMAND} -E env
          CARGO_TARGET_DIR=${STUDIO_RUST_TARGET_DIR}
          cargo build --manifest-path ${CMAKE_CURRENT_SOURCE_DIR}/Cargo.toml
          -p studio-engine ${STUDIO_CARGO_FLAGS}
  DEPENDS ${STUDIO_RUST_SOURCES}
  WORKING_DIRECTORY ${CMAKE_CURRENT_SOURCE_DIR}
  COMMENT "Building studio-engine (${STUDIO_CARGO_PROFILE})"
  VERBATIM
)
add_custom_target(studio_engine_rust DEPENDS "${STUDIO_ENGINE_SO}")

find_package(Qt6 REQUIRED COMPONENTS Widgets OpenGLWidgets Svg SvgWidgets DBus Multimedia MultimediaWidgets Concurrent Test)
find_package(PkgConfig REQUIRED)
pkg_check_modules(MPV REQUIRED mpv)

add_executable(video-studio
  src/main.cpp
  src/ui/MainWindow.cpp
  src/ui/MainWindowShell.cpp
  src/ui/MainWindowPreview.cpp
  src/ui/MainWindowProject.cpp
  src/ui/MainWindowImport.cpp
  src/ui/MainWindow.h
  src/ui/ProjectSession.cpp
  src/ui/ProjectSession.h
  src/ui/PreviewController.cpp
  src/ui/PreviewController.h
  src/ui/Theme.h
  src/ui/StudioSplitter.cpp
  src/ui/StudioSplitter.h
  src/ui/ToggleSwitch.cpp
  src/ui/ToggleSwitch.h
  src/ui/IconHelper.cpp
  src/ui/IconHelper.h
  src/ui/IconButton.cpp
  src/ui/IconButton.h
  src/ui/RailButton.cpp
  src/ui/RailButton.h
  src/ui/PanelHeader.cpp
  src/ui/PanelHeader.h
  src/ui/DropZoneWidget.cpp
  src/ui/DropZoneWidget.h
  src/ui/MediaLibraryPanel.cpp
  src/ui/MediaLibraryPanel.h
  src/ui/MediaFolderBin.cpp
  src/ui/MediaFolderBin.h
  src/ui/AssetListWidget.cpp
  src/ui/AssetListWidget.h
  src/ui/MediaAssetRowWidget.cpp
  src/ui/MediaAssetRowWidget.h
  src/ui/ResourcesTab.cpp
  src/ui/ResourcesTab.h
  src/ui/UserMediaTab.cpp
  src/ui/UserMediaTab.h
  src/ui/LibraryScanner.cpp
  src/ui/LibraryScanner.h
  src/ui/SectionFrame.cpp
  src/ui/SectionFrame.h
  src/ui/JobCardWidget.cpp
  src/ui/JobCardWidget.h
  src/ui/AspectGuideOverlay.cpp
  src/ui/AspectGuideOverlay.h
  src/ui/AspectRatio.h
  src/ui/PreviewHost.cpp
  src/ui/PreviewHost.h
  src/ui/TransportBar.cpp
  src/ui/TransportBar.h
  src/ui/StudioStatusBar.cpp
  src/ui/StudioStatusBar.h
  src/engine/EngineBridge.cpp
  src/engine/EngineBridge.h
  src/preview/MpvWidget.cpp
  src/preview/MpvWidget.h
  src/ui/AutomatePanel.cpp
  src/ui/AutomatePanel.h
  src/ui/DoctorCache.cpp
  src/ui/DoctorCache.h
  src/ui/TimelineMediaCache.cpp
  src/ui/TimelineMediaCache.h
  src/ui/TimelineWidget.cpp
  src/ui/TimelineWidgetEdit.cpp
  src/ui/TimelinePaint.cpp
  src/ui/TimelineWidget.h
  src/ui/TimelineRangeStrip.cpp
  src/ui/TimelineRangeStrip.h
  src/ui/CanvasOverlay.cpp
  src/ui/CanvasOverlay.h
  src/ui/ClipTransformGeom.h
  src/ui/InspectorPanel.cpp
  src/ui/InspectorPanel.h
  src/ui/StudioSidePanels.cpp
  src/ui/StudioSidePanels.h
  src/ui/MotionPanel.cpp
  src/ui/MotionPanel.h
  src/ui/FilterStackWidget.cpp
  src/ui/FilterStackWidget.h
  src/preview/DecoderSlot.cpp
  src/preview/DecoderSlot.h
  src/preview/SequenceCompositor.cpp
  src/preview/SequenceCompositor.h
  src/ui/BackgroundPanel.cpp
  src/ui/BackgroundPanel.h
  src/ui/StillPanel.cpp
  src/ui/StillPanel.h
  src/ui/StillWorkspace.cpp
  src/ui/StillWorkspace.h
  src/ui/StillCanvas.cpp
  src/ui/StillCanvas.h
  src/ui/StillTypes.h
  src/ui/StillStudioWindow.cpp
  src/ui/StillStudioWindow.h
  src/ui/CapturePanel.cpp
  src/ui/CapturePanel.h
  src/ui/CapturePreviewFrame.cpp
  src/ui/CapturePreviewFrame.h
  src/ui/CaptureBackend.cpp
  src/ui/CaptureBackend.h
  src/ui/PortalScreencast.cpp
  src/ui/PortalScreencast.h
  src/ui/ProjectsDialog.cpp
  src/ui/ProjectsDialog.h
  src/ui/ExportDialog.cpp
  src/ui/ExportDialog.h
  src/ui/ExportQueue.cpp
  src/ui/ExportQueue.h
  src/ui/SettingsDialog.cpp
  src/ui/SettingsDialog.h
  src/ui/ExportWorker.cpp
  src/ui/ExportWorker.h
  resources/resources.qrc
)

add_dependencies(video-studio studio_engine_rust)

target_include_directories(video-studio PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
  ${CMAKE_CURRENT_SOURCE_DIR}/include
  ${MPV_INCLUDE_DIRS}
)

target_link_libraries(video-studio PRIVATE
  Qt6::Widgets
  Qt6::OpenGLWidgets
  Qt6::Svg
  Qt6::SvgWidgets
  Qt6::DBus
  Qt6::Multimedia
  Qt6::MultimediaWidgets
  Qt6::Concurrent
  ${MPV_LIBRARIES}
  "${STUDIO_ENGINE_SO}"
  dl
  pthread
  m
)

target_compile_options(video-studio PRIVATE
  ${MPV_CFLAGS_OTHER}
  -Wall
  -Wextra
)

# Solo cabeceras de Qt: nada del proyecto, para que editar un .h nuestro no
# invalide el PCH y con él las ~60 unidades de traducción.
target_precompile_headers(video-studio PRIVATE
  <QApplication>
  <QWidget>
  <QLabel>
  <QPushButton>
  <QBoxLayout>
  <QPainter>
  <QPixmap>
  <QString>
  <QStringList>
  <QTimer>
  <QPointer>
  <QDebug>
)

set_target_properties(video-studio PROPERTIES
  BUILD_RPATH "${STUDIO_RUST_TARGET_DIR}/${STUDIO_CARGO_PROFILE}"
  INSTALL_RPATH_USE_LINK_PATH TRUE
)

install(TARGETS video-studio RUNTIME DESTINATION bin)

enable_testing()
add_executable(capture_backend_test
  src/ui/CaptureBackend.cpp
  tests/capture_backend_test.cpp
)
target_include_directories(capture_backend_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(capture_backend_test PRIVATE Qt6::Core)
add_test(NAME capture_backend_test COMMAND capture_backend_test)

add_executable(timeline_span_test
  tests/timeline_span_test.cpp
)
target_include_directories(timeline_span_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(timeline_span_test PRIVATE Qt6::Core)
add_test(NAME timeline_span_test COMMAND timeline_span_test)

add_executable(engine_json_test
  tests/engine_json_test.cpp
)
target_include_directories(engine_json_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(engine_json_test PRIVATE Qt6::Core)
add_test(NAME engine_json_test COMMAND engine_json_test)

add_executable(export_clip_isolate_test
  tests/export_clip_isolate_test.cpp
)
target_include_directories(export_clip_isolate_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(export_clip_isolate_test PRIVATE Qt6::Core)
add_test(NAME export_clip_isolate_test COMMAND export_clip_isolate_test)

add_executable(export_queue_test
  tests/export_queue_test.cpp
)
target_include_directories(export_queue_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(export_queue_test PRIVATE Qt6::Core)
add_test(NAME export_queue_test COMMAND export_queue_test)

add_executable(clip_proxy_bind_test
  tests/clip_proxy_bind_test.cpp
)
target_include_directories(clip_proxy_bind_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(clip_proxy_bind_test PRIVATE Qt6::Core)
add_test(NAME clip_proxy_bind_test COMMAND clip_proxy_bind_test)

add_executable(timeline_snap_test
  tests/timeline_snap_test.cpp
)
target_include_directories(timeline_snap_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(timeline_snap_test PRIVATE Qt6::Core)
add_test(NAME timeline_snap_test COMMAND timeline_snap_test)

add_executable(timeline_hit_test
  tests/timeline_hit_test.cpp
)
target_include_directories(timeline_hit_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(timeline_hit_test PRIVATE Qt6::Core)
add_test(NAME timeline_hit_test COMMAND timeline_hit_test)

add_executable(timeline_range_test
  tests/timeline_range_test.cpp
)
target_include_directories(timeline_range_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(timeline_range_test PRIVATE Qt6::Core)
add_test(NAME timeline_range_test COMMAND timeline_range_test)
add_executable(timeline_lane_test
  tests/timeline_lane_test.cpp
)
target_include_directories(timeline_lane_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(timeline_lane_test PRIVATE Qt6::Core)
add_test(NAME timeline_lane_test COMMAND timeline_lane_test)
add_executable(sequence_playback_test
  tests/sequence_playback_test.cpp
)
target_include_directories(sequence_playback_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(sequence_playback_test PRIVATE Qt6::Core)
add_test(NAME sequence_playback_test COMMAND sequence_playback_test)
add_executable(automate_labels_test
  tests/automate_labels_test.cpp
)
target_include_directories(automate_labels_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(automate_labels_test PRIVATE Qt6::Core)
add_test(NAME automate_labels_test COMMAND automate_labels_test)

add_executable(timeline_math_test
  tests/timeline_math_test.cpp
)
target_include_directories(timeline_math_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
add_test(NAME timeline_math_test COMMAND timeline_math_test)

add_executable(format_bytes_test
  tests/format_bytes_test.cpp
)
target_include_directories(format_bytes_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(format_bytes_test PRIVATE Qt6::Core)
add_test(NAME format_bytes_test COMMAND format_bytes_test)

add_executable(media_bins_test
  tests/media_bins_test.cpp
)
target_include_directories(media_bins_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(media_bins_test PRIVATE Qt6::Core)
add_test(NAME media_bins_test COMMAND media_bins_test)

add_executable(format_time_test
  tests/format_time_test.cpp
)
target_include_directories(format_time_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(format_time_test PRIVATE Qt6::Core)
add_test(NAME format_time_test COMMAND format_time_test)

add_executable(transport_clock_test
  tests/transport_clock_test.cpp
)
target_include_directories(transport_clock_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(transport_clock_test PRIVATE Qt6::Core)
add_test(NAME transport_clock_test COMMAND transport_clock_test)

add_executable(preview_mode_test
  tests/preview_mode_test.cpp
)
target_include_directories(preview_mode_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(preview_mode_test PRIVATE Qt6::Core)
add_test(NAME preview_mode_test COMMAND preview_mode_test)

add_executable(aspect_ratio_test
  tests/aspect_ratio_test.cpp
)
target_include_directories(aspect_ratio_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(aspect_ratio_test PRIVATE Qt6::Core)
add_test(NAME aspect_ratio_test COMMAND aspect_ratio_test)

add_executable(preview_effects_test
  tests/preview_effects_test.cpp
)
target_include_directories(preview_effects_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(preview_effects_test PRIVATE Qt6::Core)
add_test(NAME preview_effects_test COMMAND preview_effects_test)

add_executable(effect_catalog_test
  tests/effect_catalog_test.cpp
)
target_include_directories(effect_catalog_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(effect_catalog_test PRIVATE Qt6::Core)
add_test(NAME effect_catalog_test COMMAND effect_catalog_test)

add_executable(keyframe_math_test
  tests/keyframe_math_test.cpp
)
target_include_directories(keyframe_math_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(keyframe_math_test PRIVATE Qt6::Core)
add_test(NAME keyframe_math_test COMMAND keyframe_math_test)

add_executable(composition_resolve_test
  tests/composition_resolve_test.cpp
)
target_include_directories(composition_resolve_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(composition_resolve_test PRIVATE Qt6::Core)
add_test(NAME composition_resolve_test COMMAND composition_resolve_test)

add_executable(clip_transform_geom_test
  tests/clip_transform_geom_test.cpp
)
target_include_directories(clip_transform_geom_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(clip_transform_geom_test PRIVATE Qt6::Core)
add_test(NAME clip_transform_geom_test COMMAND clip_transform_geom_test)

add_executable(transition_blend_test
  tests/transition_blend_test.cpp
)
target_include_directories(transition_blend_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(transition_blend_test PRIVATE Qt6::Gui)
add_test(NAME transition_blend_test COMMAND transition_blend_test)

add_executable(still_bake_test
  tests/still_bake_test.cpp
)
target_include_directories(still_bake_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(still_bake_test PRIVATE Qt6::Gui)
add_test(NAME still_bake_test COMMAND still_bake_test)

add_executable(sequence_layer_fx_test
  tests/sequence_layer_fx_test.cpp
)
target_include_directories(sequence_layer_fx_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(sequence_layer_fx_test PRIVATE Qt6::Gui Qt6::Widgets)
add_test(NAME sequence_layer_fx_test COMMAND sequence_layer_fx_test)

add_executable(studio_splitter_test
  src/ui/StudioSplitter.cpp
  tests/studio_splitter_test.cpp
)
target_include_directories(studio_splitter_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(studio_splitter_test PRIVATE Qt6::Widgets Qt6::Test)
add_test(NAME studio_splitter_test COMMAND studio_splitter_test)

add_executable(project_autosave_test
  src/ui/ProjectSession.cpp
  tests/project_autosave_test.cpp
)
target_include_directories(project_autosave_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(project_autosave_test PRIVATE Qt6::Widgets)
add_test(NAME project_autosave_test COMMAND project_autosave_test)

add_executable(media_asset_list_test
  src/ui/AssetListWidget.cpp
  src/ui/MediaAssetRowWidget.cpp
  src/ui/IconHelper.cpp
  tests/media_asset_list_test.cpp
)
target_include_directories(media_asset_list_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(media_asset_list_test PRIVATE Qt6::Widgets Qt6::Svg Qt6::Test)
add_test(NAME media_asset_list_test COMMAND media_asset_list_test)

add_executable(timeline_paint_test
  src/ui/TimelineWidget.cpp
  src/ui/TimelineWidgetEdit.cpp
  src/ui/TimelinePaint.cpp
  src/ui/TimelineMediaCache.cpp
  src/ui/IconHelper.cpp
  src/ui/TimelineWidget.h
  tests/engine_bridge_stub.cpp
  tests/timeline_paint_test.cpp
)
target_include_directories(timeline_paint_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(timeline_paint_test PRIVATE Qt6::Widgets Qt6::Svg Qt6::Test)
add_test(NAME timeline_paint_test COMMAND timeline_paint_test)

add_executable(timeline_media_cache_test
  src/ui/TimelineMediaCache.cpp
  src/ui/TimelineMediaCache.h
  tests/timeline_media_cache_test.cpp
)
target_include_directories(timeline_media_cache_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(timeline_media_cache_test PRIVATE Qt6::Widgets Qt6::Test)
add_test(NAME timeline_media_cache_test COMMAND timeline_media_cache_test)

add_executable(inspector_panel_test
  src/ui/InspectorPanel.cpp
  src/ui/PanelHeader.cpp
  tests/inspector_panel_test.cpp
)
target_include_directories(inspector_panel_test PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
)
target_link_libraries(inspector_panel_test PRIVATE Qt6::Widgets Qt6::Test)
add_test(NAME inspector_panel_test COMMAND inspector_panel_test)
