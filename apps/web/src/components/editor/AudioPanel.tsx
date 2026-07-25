"use client";

import { EditableNumber } from "@/components/editor/EditableNumber";
import {
  getSelectedClip,
  getStudio,
  useProjectStore,
} from "@/stores/project-store";

export function AudioPanel() {
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const setAudioMix = useProjectStore((s) => s.setAudioMix);
  const setTrackFlags = useProjectStore((s) => s.setTrackFlags);
  const trimSelectedClip = useProjectStore((s) => s.trimSelectedClip);
  const studio = getStudio(project);
  const audioTracks = project?.tracks.filter((t) => t.type === "audio") ?? [];
  const found = getSelectedClip(project, selectedClipId);
  const selectedAudio =
    found?.track.type === "audio" || found?.track.type === "video"
      ? found.clip
      : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Audio</h2>
        <p className="text-base text-muted">Mezcla multi-pista</p>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        <label className="flex items-center justify-between text-base text-muted">
          Mute audio original
          <input
            type="checkbox"
            checked={studio.look.muteOriginalAudio}
            onChange={(e) =>
              setAudioMix({ muteOriginalAudio: e.target.checked })
            }
            className="accent-accent"
          />
        </label>
        <div className="block text-base text-muted">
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

        {selectedAudio ? (
          <div className="space-y-2 rounded border border-border p-2">
            <p className="text-base font-medium uppercase text-muted">
              Trim clip seleccionado
            </p>
            <div className="block text-base text-muted">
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
            <div className="block text-base text-muted">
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
        ) : (
          <p className="text-base text-muted">
            Selecciona un clip en la timeline para recortar In/Out.
          </p>
        )}

        {audioTracks.map((t) => (
          <div key={t.id} className="rounded border border-border p-2">
            <div className="mb-1 flex items-center justify-between text-base">
              <span>{t.name}</span>
              <button
                type="button"
                className="text-muted hover:text-foreground"
                onClick={() => setTrackFlags(t.id, { muted: !t.muted })}
              >
                {t.muted ? "Unmute" : "Mute"}
              </button>
            </div>
            <p className="text-base text-muted">
              {t.clips.length} clip(s) · importa audio en Biblioteca
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
