"use client";

import { Canvas } from "@react-three/fiber";
import { Environment, OrbitControls, useGLTF } from "@react-three/drei";
import { Suspense } from "react";
import { MOCKUP_2D_IDS, MOCKUP_3D_DEVICES } from "@video-studio/core";
import { getStudio, useProjectStore } from "@/stores/project-store";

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

export function MockupPanel() {
  const project = useProjectStore((s) => s.project);
  const setMockup = useProjectStore((s) => s.setMockup);
  const studio = getStudio(project);
  const device = MOCKUP_3D_DEVICES.find(
    (d) => d.id === studio.mockup.mockup3dDevice,
  );
  const pose = studio.mockup.pose;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Mockups</h2>
        <p className="mt-1 text-base text-muted">
          Marcos 2D y dispositivos 3D para la composición.
        </p>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
        <section>
          <p className="mb-2 text-base font-medium uppercase text-muted">
            Mockup 2D
          </p>
          <ul className="divide-y divide-border overflow-hidden rounded-md border border-border">
            {MOCKUP_2D_IDS.map((id) => {
              const active =
                !studio.mockup.mockup3dDevice && studio.mockup.mockup2dId === id;
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() =>
                      setMockup({ mockup2dId: id, mockup3dDevice: null })
                    }
                    className={`flex w-full items-center justify-between px-3 py-2.5 text-left text-base capitalize ${
                      active
                        ? "bg-accent-soft text-accent"
                        : "text-muted hover:bg-panel-elevated hover:text-foreground"
                    }`}
                  >
                    <span>{id === "none" ? "Ninguno" : id}</span>
                    {active ? (
                      <span className="text-xs text-accent">Activo</span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section>
          <p className="mb-2 text-base font-medium uppercase text-muted">
            Mockup 3D
          </p>
          <ul className="divide-y divide-border overflow-hidden rounded-md border border-border">
            <li>
              <button
                type="button"
                onClick={() => setMockup({ mockup3dDevice: null })}
                className={`flex w-full items-center justify-between px-3 py-2.5 text-left text-base ${
                  !studio.mockup.mockup3dDevice
                    ? "bg-accent-soft text-accent"
                    : "text-muted hover:bg-panel-elevated hover:text-foreground"
                }`}
              >
                <span>Ninguno</span>
                {!studio.mockup.mockup3dDevice ? (
                  <span className="text-xs text-accent">Activo</span>
                ) : null}
              </button>
            </li>
            {MOCKUP_3D_DEVICES.map((d) => {
              const active = studio.mockup.mockup3dDevice === d.id;
              return (
                <li key={d.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setMockup({ mockup3dDevice: d.id, mockup2dId: "none" })
                    }
                    className={`flex w-full items-center justify-between px-3 py-2.5 text-left text-base ${
                      active
                        ? "bg-accent-soft text-accent"
                        : "text-muted hover:bg-panel-elevated hover:text-foreground"
                    }`}
                  >
                    <span>{d.label}</span>
                    {active ? (
                      <span className="text-xs text-accent">Activo</span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {device ? (
          <section className="space-y-2">
            <p className="text-base font-medium uppercase text-muted">Pose 3D</p>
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
          </section>
        ) : null}
      </div>
    </div>
  );
}
