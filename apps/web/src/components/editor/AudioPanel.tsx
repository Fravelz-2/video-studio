"use client";

import { EditableNumber } from "@/components/editor/EditableNumber";
import { useThrottledPlayhead } from "@/hooks/useThrottledPlayhead";
import {
  getSelectedClip,
  getStudio,
  useProjectStore,
} from "@/stores/project-store";
import { resolveClipVisualAt } from "@video-studio/core";

export function AudioPanel() {
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const playhead = useThrottledPlayhead(8);
  const setAudioMix = useProjectStore((s) => s.setAudioMix);
  const setTrackFlags = useProjectStore((s) => s.setTrackFlags);
  const trimSelectedClip = useProjectStore((s) => s.trimSelectedClip);
  const updateSelectedClipGain = useProjectStore(
    (s) => s.updateSelectedClipGain,
  );
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const endGesture = useProjectStore((s) => s.endGesture);
  const studio = getStudio(project);
  const audioTracks = project?.tracks.filter((t) => t.type === "audio") ?? [];
  const found = getSelectedClip(project, selectedClipId);
  const selectedClip = found?.clip ?? null;
  const selectedAudio = found?.track.type === "audio" ? found.clip : null;
  const gainDb = selectedClip
    ? (() => {
        const g = resolveClipVisualAt(selectedClip, playhead).gain;
        return Math.round((g <= 0 ? -24 : 20 * Math.log10(g)) * 2) / 2;
      })()
    : 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Audio</h2>
        <p className="text-base text-muted">Volumen general y por pista</p>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        <label className="flex items-center justify-between text-base text-muted">
          Silenciar audio original
          <input
            type="checkbox"
            checked={studio.look.muteOriginalAudio}
            onChange={(e) =>
              setAudioMix({ muteOriginalAudio: e.target.checked })
            }
            className="accent-accent"
          />
        </label>
        <div className="text-base text-muted">
          <span className="mb-1 flex justify-between">
            <span>Master</span>
            <EditableNumber
              value={Math.round(studio.look.masterVolume * 100)}
              display={`${Math.round(studio.look.masterVolume * 100)}%`}
              min={0}
              max={100}
              step={1}
              onChange={(v) => setAudioMix({ masterVolume: v / 100 })}
            />
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={studio.look.masterVolume}
            aria-label="Master"
            onChange={(e) =>
              setAudioMix({ masterVolume: Number(e.target.value) })
            }
            className="studio-slider w-full"
          />
        </div>

        {selectedClip ? (
          <div className="space-y-2 rounded border border-border p-2">
            <p className="text-base font-medium uppercase text-muted">
              Ganancia del clip
            </p>
            <div className="text-base text-muted">
              <span className="mb-1 flex justify-between">
                <span>Ganancia</span>
                <EditableNumber
                  value={Math.min(12, Math.max(-24, gainDb))}
                  display={`${Math.min(12, Math.max(-24, gainDb)).toFixed(1)} dB`}
                  min={-24}
                  max={12}
                  step={0.5}
                  onGestureStart={beginGesture}
                  onGestureEnd={endGesture}
                  onChange={(v) => updateSelectedClipGain(v)}
                />
              </span>
              <input
                type="range"
                min={-24}
                max={12}
                step={0.5}
                value={Math.min(12, Math.max(-24, gainDb))}
                aria-label="Ganancia"
                onPointerDown={() => beginGesture()}
                onPointerUp={() => endGesture()}
                onPointerCancel={() => endGesture()}
                onChange={(e) =>
                  updateSelectedClipGain(Number(e.target.value))
                }
                className="studio-slider w-full"
              />
            </div>
          </div>
        ) : (
          <p className="rounded-md border border-dashed border-border px-3 py-2 text-base text-muted">
            Selecciona un clip en la timeline para ajustar su ganancia.
          </p>
        )}

        {selectedAudio ? (
          <div className="space-y-2 rounded border border-border p-2">
            <p className="text-base font-medium uppercase text-muted">
              Recorte In / Out
            </p>
            <div className="text-base text-muted">
              <span className="mb-1 flex justify-between">
                <span>In (s)</span>
                <EditableNumber
                  value={selectedAudio.in}
                  display={selectedAudio.in.toFixed(2)}
                  min={0}
                  max={Math.max(0.1, selectedAudio.out - 0.05)}
                  step={0.05}
                  onChange={(v) => trimSelectedClip({ in: v })}
                />
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(0.1, selectedAudio.out - 0.05)}
                step={0.05}
                value={selectedAudio.in}
                aria-label="In"
                onChange={(e) =>
                  trimSelectedClip({ in: Number(e.target.value) })
                }
                className="studio-slider w-full"
              />
            </div>
            <div className="text-base text-muted">
              <span className="mb-1 flex justify-between">
                <span>Out (s)</span>
                <EditableNumber
                  value={selectedAudio.out}
                  display={selectedAudio.out.toFixed(2)}
                  min={selectedAudio.in + 0.05}
                  max={Math.max(selectedAudio.out, selectedAudio.in + 30)}
                  step={0.05}
                  onChange={(v) => trimSelectedClip({ out: v })}
                />
              </span>
              <input
                type="range"
                min={selectedAudio.in + 0.05}
                max={Math.max(selectedAudio.out, selectedAudio.in + 30)}
                step={0.05}
                value={selectedAudio.out}
                aria-label="Out"
                onChange={(e) =>
                  trimSelectedClip({ out: Number(e.target.value) })
                }
                className="studio-slider w-full"
              />
            </div>
            <p className="text-base text-muted">
              Duración: {selectedAudio.duration.toFixed(2)}s
            </p>
          </div>
        ) : selectedClip ? (
          <p className="text-base text-muted">
            El recorte In/Out solo aplica a clips de audio. Selecciona un clip
            en una pista de audio.
          </p>
        ) : null}

        {audioTracks.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-3 py-3 text-base text-muted">
            No hay pistas de audio. Importa un archivo de audio o añade una
            pista desde la timeline.
          </p>
        ) : null}

        {audioTracks.map((t) => {
          const anySolo = audioTracks.some((x) => x.solo);
          const effectivelyMuted = t.muted || (anySolo && !t.solo);
          return (
            <div key={t.id} className="rounded border border-border p-2">
              <div className="mb-1 flex items-center justify-between gap-2 text-base">
                <span className="truncate">{t.name}</span>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    className={`rounded px-1.5 text-xs ${
                      t.solo
                        ? "bg-accent text-white"
                        : "text-muted hover:text-foreground"
                    }`}
                    onClick={() => setTrackFlags(t.id, { solo: !t.solo })}
                    title={t.solo ? "Quitar solo" : "Solo esta pista"}
                    aria-pressed={t.solo}
                    aria-label={
                      t.solo ? `Quitar solo: ${t.name}` : `Solo: ${t.name}`
                    }
                  >
                    S
                  </button>
                  <button
                    type="button"
                    className={`rounded px-1.5 text-xs ${
                      effectivelyMuted
                        ? "text-danger"
                        : "text-muted hover:text-foreground"
                    }`}
                    onClick={() => setTrackFlags(t.id, { muted: !t.muted })}
                    title={
                      effectivelyMuted
                        ? t.muted
                          ? "Activar audio"
                          : "Muteado por solo en otra pista"
                        : "Silenciar pista"
                    }
                    aria-pressed={t.muted}
                    aria-label={
                      t.muted
                        ? `Activar audio: ${t.name}`
                        : `Silenciar: ${t.name}`
                    }
                  >
                    M
                  </button>
                </div>
              </div>
              <div
                className="mb-1 h-1.5 overflow-hidden rounded bg-border"
                title="Nivel (indicador)"
              >
                <div
                  className={`h-full transition-all ${
                    effectivelyMuted ? "w-0 bg-muted" : "w-2/3 bg-accent"
                  }`}
                />
              </div>
              <p className="text-base text-muted">
                {t.clips.length === 0
                  ? "Sin clips"
                  : t.clips.length === 1
                    ? "1 clip"
                    : `${t.clips.length} clips`}
                {t.solo ? " · solo" : ""}
                {effectivelyMuted ? " · mute" : ""}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
