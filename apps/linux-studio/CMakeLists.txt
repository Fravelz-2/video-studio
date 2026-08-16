cmake_minimum_required(VERSION 3.21)
project(video-studio-linux LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)
set(CMAKE_AUTORCC ON)
set(CMAKE_AUTOUIC ON)

# Build Rust staticlib before linking (Release by default for perf).
set(STUDIO_CARGO_PROFILE "release" CACHE STRING "Cargo profile: release or debug")
set(STUDIO_RUST_TARGET_DIR "${CMAKE_CURRENT_SOURCE_DIR}/target")
set(STUDIO_ENGINE_LIB "${STUDIO_RUST_TARGET_DIR}/${STUDIO_CARGO_PROFILE}/libstudio_engine.a")

if(STUDIO_CARGO_PROFILE STREQUAL "release")
  set(STUDIO_CARGO_FLAGS --release)
else()
  set(STUDIO_CARGO_FLAGS)
endif()

add_custom_command(
  OUTPUT "${STUDIO_ENGINE_LIB}"
  COMMAND ${CMAKE_COMMAND} -E env
          CARGO_TARGET_DIR=${STUDIO_RUST_TARGET_DIR}
          cargo build --manifest-path ${CMAKE_CURRENT_SOURCE_DIR}/Cargo.toml
          -p studio-engine ${STUDIO_CARGO_FLAGS}
  WORKING_DIRECTORY ${CMAKE_CURRENT_SOURCE_DIR}
  COMMENT "Building studio-engine (${STUDIO_CARGO_PROFILE})"
  VERBATIM
)
add_custom_target(studio_engine_rust DEPENDS "${STUDIO_ENGINE_LIB}")

find_package(Qt6 REQUIRED COMPONENTS Widgets OpenGLWidgets)

add_executable(video-studio
  src/main.cpp
  src/ui/MainWindow.cpp
  src/ui/MainWindow.h
  src/engine/EngineBridge.cpp
  src/engine/EngineBridge.h
)

add_dependencies(video-studio studio_engine_rust)

target_include_directories(video-studio PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src
  ${CMAKE_CURRENT_SOURCE_DIR}/include
)

target_link_libraries(video-studio PRIVATE
  Qt6::Widgets
  Qt6::OpenGLWidgets
  "${STUDIO_ENGINE_LIB}"
  dl
  pthread
  m
)

# Prefer RPATH for system Qt (LGPL dynamic link).
set_target_properties(video-studio PROPERTIES
  INSTALL_RPATH_USE_LINK_PATH TRUE
)

install(TARGETS video-studio RUNTIME DESTINATION bin)
