"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Suspense, useEffect, useLayoutEffect, useState } from "react";
import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { EditableNumber } from "@/components/editor/EditableNumber";
import {
  DEFAULT_MOCKUP_POSE,
  MOCKUP_2D_IDS,
  MOCKUP_3D_DEVICES,
} from "@video-studio/core";
import { fitPerspectiveCameraToObject } from "@/lib/openvid/mockup3d-layout";
import { apiFetch } from "@/lib/api-fetch";
import { withStudioMediaToken } from "@/lib/media-url";
import { getStudio, useProjectStore } from "@/stores/project-store";

const DRACO_PATH = "/openvid/draco/";

const MOCKUP_2D_LABELS: Record<string, string> = {
  none: "Ninguno",
  macos: "macOS",
  chrome: "Chrome",
  outline: "Outline",
  "iphone-slim": "iPhone slim",
  "s24-ultra": "S24 Ultra",
  vscode: "VS Code",
};

/** Request a frame when pose/model props change (frameloop=demand). */
function DemandRedraw({ token }: { token: string }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    invalidate();
  }, [invalidate, token]);
  return null;
}

function Fit({ object }: { object: THREE.Object3D }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      fitPerspectiveCameraToObject(camera, object, { padding: 1.5 });
      invalidate();
    }
  }, [camera, object, invalidate]);
  return null;
}

function DeviceThumbnail({ url }: { url: string }) {
  const [scene, setScene] = useState<THREE.Object3D | null>(null);

  useEffect(() => {
    let cancelled = false;
    const draco = new DRACOLoader();
    draco.setDecoderPath(DRACO_PATH);
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    loader
      .loadAsync(withStudioMediaToken(url))
      .then((gltf) => {
        if (cancelled) return;
        setScene(gltf.scene.clone(true));
      })
      .catch(() => {
        if (!cancelled) setScene(null);
      });
    return () => {
      cancelled = true;
      draco.dispose();
    };
  }, [url]);

  if (!scene) {
    return (
      <mesh>
        <boxGeometry args={[0.6, 1.2, 0.08]} />
        <meshStandardMaterial color="#444" />
      </mesh>
    );
  }
  return (
    <group>
      <primitive object={scene} />
      <Fit object={scene} />
    </group>
  );
}

function PoseSlider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="block text-base text-muted">
      <span className="mb-0.5 flex justify-between">
        <span>{label}</span>
        <EditableNumber
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={onChange}
        />
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider w-full"
      />
    </div>
  );
}

export function MockupPanel() {
  const project = useProjectStore((s) => s.project);
  const setMockup = useProjectStore((s) => s.setMockup);
  const studio = getStudio(project);
  const pose = studio.mockup.pose;
  const mode3d = Boolean(studio.mockup.mockup3dDevice);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const thumbUrl =
    studio.mockup.mockup3dDevice === "custom"
      ? studio.mockup.customModelUrl
      : MOCKUP_3D_DEVICES.find((d) => d.id === studio.mockup.mockup3dDevice)
          ?.model;

  async function onCustomModel(file: File | null) {
    if (!file) return;
    if (!project) {
      setUploadError("Abre o crea un proyecto antes de subir un modelo.");
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("projectId", project.id);
      const res = await apiFetch("/api/assets", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      const url = `/api/media/${data.asset.id}`;
      setMockup({
        mockup3dDevice: "custom",
        mockup2dId: "none",
        customModelUrl: url,
        customModelLabel: file.name,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Mockups</h2>
        <p className="mt-1 text-base text-muted">
          Marco 2D/3D opcional; assets OpenVid son PolyForm Noncommercial.
        </p>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
        <section>
          <p className="mb-2 text-base font-medium uppercase text-muted">
            Mockup 2D {mode3d ? "(desactivado por 3D)" : ""}
          </p>
          <ul className="divide-y divide-border overflow-hidden rounded-md border border-border">
            {MOCKUP_2D_IDS.map((id) => {
              const active = !mode3d && studio.mockup.mockup2dId === id;
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() =>
                      setMockup({ mockup2dId: id, mockup3dDevice: null })
                    }
                    className={`flex w-full items-center justify-between px-3 py-2.5 text-left text-base ${
                      active
                        ? "bg-accent-soft text-accent"
                        : "text-muted hover:bg-panel-elevated hover:text-foreground"
                    }`}
                  >
                    <span>{MOCKUP_2D_LABELS[id] ?? id}</span>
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
                  !mode3d
                    ? "bg-accent-soft text-accent"
                    : "text-muted hover:bg-panel-elevated hover:text-foreground"
                }`}
              >
                <span>Ninguno</span>
                {!mode3d ? (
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
            <li>
              <button
                type="button"
                disabled={!studio.mockup.customModelUrl}
                title={
                  studio.mockup.customModelUrl
                    ? undefined
                    : "Sube un GLB / GLTF primero"
                }
                onClick={() => {
                  if (studio.mockup.customModelUrl) {
                    setMockup({
                      mockup3dDevice: "custom",
                      mockup2dId: "none",
                    });
                  }
                }}
                className={`flex w-full items-center justify-between px-3 py-2.5 text-left text-base disabled:cursor-not-allowed disabled:opacity-50 ${
                  studio.mockup.mockup3dDevice === "custom"
                    ? "bg-accent-soft text-accent"
                    : "text-muted hover:bg-panel-elevated hover:text-foreground"
                }`}
              >
                <span className="truncate">
                  {studio.mockup.customModelLabel
                    ? `Propio: ${studio.mockup.customModelLabel}`
                    : "Propio (sube un GLB)"}
                </span>
                {studio.mockup.mockup3dDevice === "custom" ? (
                  <span className="text-xs text-accent">Activo</span>
                ) : null}
              </button>
            </li>
          </ul>
          <label className="mt-2 flex cursor-pointer items-center justify-center rounded-md border border-dashed border-border px-3 py-2 text-base text-muted hover:border-accent hover:text-accent">
            {uploading ? "Subiendo…" : "Subir GLB / GLTF propio"}
            <input
              type="file"
              accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                void onCustomModel(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
          </label>
          {uploadError ? (
            <p className="mt-1 text-xs text-danger">{uploadError}</p>
          ) : null}
        </section>

        {mode3d && thumbUrl ? (
          <section className="space-y-2">
            <p className="text-base font-medium uppercase text-muted">
              Transformar 3D
            </p>
            <div className="h-40 overflow-hidden rounded border border-border bg-[#111]">
              <Canvas
                frameloop="demand"
                dpr={[1, 1.25]}
                camera={{ position: [0, 0, 2.5], fov: 35 }}
                gl={{ antialias: true, powerPreference: "low-power" }}
              >
                <DemandRedraw
                  token={`${thumbUrl}:${pose.x}:${pose.y}:${pose.z}:${pose.rotX}:${pose.rotY}:${pose.rotZ}:${pose.scale}`}
                />
                <ambientLight intensity={0.7} />
                <directionalLight position={[2, 2, 2]} intensity={1} />
                <Suspense fallback={null}>
                  <group
                    position={[pose.x * 0.01, pose.y * 0.01, pose.z * 0.01]}
                    rotation={[
                      (pose.rotX * Math.PI) / 180,
                      (pose.rotY * Math.PI) / 180,
                      (pose.rotZ * Math.PI) / 180,
                    ]}
                    scale={Math.max(0.15, pose.scale ?? 1)}
                  >
                    <DeviceThumbnail url={thumbUrl} />
                  </group>
                </Suspense>
                <OrbitControls enablePan={false} />
              </Canvas>
            </div>
            <div className="space-y-1.5 rounded border border-border p-2">
              <p className="text-xs font-medium uppercase text-muted">Mover</p>
              <PoseSlider
                label="Pos X"
                value={pose.x}
                min={-80}
                max={80}
                onChange={(x) => setMockup({ pose: { ...pose, x } })}
              />
              <PoseSlider
                label="Pos Y"
                value={pose.y}
                min={-80}
                max={80}
                onChange={(y) => setMockup({ pose: { ...pose, y } })}
              />
              <PoseSlider
                label="Pos Z"
                value={pose.z}
                min={-80}
                max={80}
                onChange={(z) => setMockup({ pose: { ...pose, z } })}
              />
              <p className="pt-1 text-xs font-medium uppercase text-muted">
                Rotar
              </p>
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
              <p className="pt-1 text-xs font-medium uppercase text-muted">
                Escala
              </p>
              <PoseSlider
                label="Tamaño"
                value={pose.scale ?? 1}
                min={0.25}
                max={2.5}
                step={0.05}
                onChange={(scale) => setMockup({ pose: { ...pose, scale } })}
              />
              <button
                type="button"
                className="w-full rounded border border-border py-1 text-base text-muted hover:border-accent hover:text-foreground"
                onClick={() => setMockup({ pose: { ...DEFAULT_MOCKUP_POSE } })}
              >
                Reset transformar
              </button>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
