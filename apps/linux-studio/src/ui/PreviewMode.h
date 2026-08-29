#pragma once

namespace vs {

/// Destino del preview: corte de la línea de tiempo o archivo de la biblioteca.
enum class PreviewToggleResult { EnterSequence, EnterMedia, RejectMediaNoAsset };

/// Clic en Secuencia/Medio. Sin medio seleccionado no se entra en Medio a medias.
inline PreviewToggleResult resolvePreviewToggle(bool wantSequence, bool hasLibraryAsset) {
  if (wantSequence)
    return PreviewToggleResult::EnterSequence;
  if (!hasLibraryAsset)
    return PreviewToggleResult::RejectMediaNoAsset;
  return PreviewToggleResult::EnterMedia;
}

/// Clic en la biblioteca entra en Medio aunque haya un clip seleccionado.
inline bool librarySelectionEntersMedia(bool /*clipSelected*/) { return true; }

/// J/L y skip ±5 s: en Secuencia mueven el cabezal; en Medio buscan en el archivo.
inline bool transportSkipUsesTimeline(bool sequenceMode) { return sequenceMode; }

/// Teselas del compositor solo en Secuencia con clips (no tapar el archivo de Medio).
inline bool sequenceCompositorActive(bool sequenceMode, bool hasClips) {
  return sequenceMode && hasClips;
}

/// Máscara, filtros y transform del clip bajo cabezal: solo en Secuencia.
inline bool previewAppliesTimelineClipFx(bool sequenceMode) { return sequenceMode; }

} // namespace vs
