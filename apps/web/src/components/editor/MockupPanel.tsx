"use client";

import { Canvas } from "@react-three/fiber";
import { Environment, OrbitControls, useGLTF } from "@react-three/drei";
import { Suspense } from "react";
import { MOCKUP_2D_IDS, MOCKUP_3D_DEVICES } from "@video-studio/core";
import { getStudio, useProjectStore } from "@/stores/project-store";
import { useThemeStore } from "@/stores/theme-store";
import type { UiTheme } from "@/lib/theme";
import { ClientExportDialog } from "@/components/editor/ClientExportDialog";

function DeviceModel({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  return <primitive object={scene} scale={1.2} />;
}

function PoseSlider({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block text-base text-muted">
      <span className="mb-0.5 flex justify-between">
        <span>{label}</span>
        <span>{Math.round(value)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider w-full"
      />
    </label>
  );
}

function ThemeSettingsSection() {
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const options: Array<{ id: UiTheme; label: string; hint: string }> = [
    { id: "dark", label: "Oscuro", hint: "Por defecto" },
    { id: "light", label: "Claro", hint: "Paneles claros" },
  ];

  return (
    <div className="space-y-2 rounded-lg border border-border bg-panel-elevated p-3">
      <p className="text-base font-medium uppercase text-muted">Apariencia</p>
      <p className="text-base text-muted">
        Tema de la interfaz. Solo se cambia aquí; el valor se guarda en este
        navegador.
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setTheme(opt.id)}
            className={`rounded-md border px-2.5 py-2 text-left ${
              theme === opt.id
                ? "border-accent bg-accent-soft text-accent"
                : "border-border text-muted hover:border-muted"
            }`}
          >
            <span className="block text-xs font-medium">{opt.label}</span>
            <span className="mt-0.5 block text-base opacity-80">{opt.hint}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function MockupPanel() {
  const project = useProjectStore((s) => s.project);
  const setMockup = useProjectStore((s) => s.setMockup);
  const studio = getStudio(project);
  const device = MOCKUP_3D_DEVICES.find((d) => d.id === studio.mockup.mockup3dDevice);
  const pose = studio.mockup.pose;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Ajustes / Mockups</h2>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        <ThemeSettingsSection />

        <p className="text-base font-medium uppercase text-muted">Mockup 2D</p>
        <div className="grid grid-cols-2 gap-1">
          {MOCKUP_2D_IDS.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() =>
                setMockup({ mockup2dId: id, mockup3dDevice: null })
              }
              className={`rounded border px-2 py-1.5 text-base capitalize ${
                !studio.mockup.mockup3dDevice && studio.mockup.mockup2dId === id
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-border text-muted"
              }`}
            >
              {id}
            </button>
          ))}
        </div>

        <p className="text-base font-medium uppercase text-muted">Mockup 3D</p>
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => setMockup({ mockup3dDevice: null })}
            className={`rounded border px-2 py-1.5 text-base ${
              !studio.mockup.mockup3dDevice
                ? "border-accent bg-accent-soft"
                : "border-border text-muted"
            }`}
          >
            Ninguno
          </button>
          {MOCKUP_3D_DEVICES.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setMockup({ mockup3dDevice: d.id, mockup2dId: "none" })}
              className={`rounded border px-2 py-1.5 text-base ${
                studio.mockup.mockup3dDevice === d.id
                  ? "border-accent bg-accent-soft"
                  : "border-border text-muted"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        {device ? (
          <>
            <div className="h-40 overflow-hidden rounded border border-border bg-black">
              <Canvas camera={{ position: [0, 0, 3], fov: 40 }}>
                <ambientLight intensity={0.6} />
                <directionalLight position={[2, 2, 2]} intensity={1} />
                <Suspense fallback={null}>
                  <group
                    rotation={[
                      (pose.rotX * Math.PI) / 180,
                      (pose.rotY * Math.PI) / 180,
                      (pose.rotZ * Math.PI) / 180,
                    ]}
                  >
                    <DeviceModel url={device.model} />
                  </group>
                  <Environment files="/openvid/hdri/lebombo_1k.hdr" />
                </Suspense>
                <OrbitControls enablePan={false} />
              </Canvas>
            </div>
            <p className="text-base font-medium uppercase text-muted">Pose 3D</p>
            <div className="space-y-1.5 rounded border border-border p-2">
              <PoseSlider
                label="Rot X"
                value={pose.rotX}
                min={-45}
                max={45}
                onChange={(rotX) => setMockup({ pose: { ...pose, rotX } })}
              />
              <PoseSlider
                label="Rot Y"
                value={pose.rotY}
                min={-60}
                max={60}
                onChange={(rotY) => setMockup({ pose: { ...pose, rotY } })}
              />
              <PoseSlider
                label="Rot Z"
                value={pose.rotZ}
                min={-30}
                max={30}
                onChange={(rotZ) => setMockup({ pose: { ...pose, rotZ } })}
              />
              <button
                type="button"
                className="w-full rounded border border-border py-1 text-base text-muted"
                onClick={() =>
                  setMockup({
                    pose: { x: 0, y: 0, z: 0, rotX: 0, rotY: 0, rotZ: 0 },
                  })
                }
              >
                Reset pose
              </button>
            </div>
          </>
        ) : null}

        <ClientExportDialog />
      </div>
    </div>
  );
}
