"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import {
  Component,
  memo,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
  type RefObject,
} from "react";
import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { type MockupState } from "@video-studio/core";
import {
  applyVideoToMeshes,
  findScreenMeshes,
  fitPerspectiveCameraToObject,
  getMockup3dLayout,
} from "@/lib/openvid/mockup3d-layout";

const DRACO_PATH = "/openvid/draco/";
const HDRI_URL = "/openvid/hdri/lebombo_1k.hdr";

function FitCamera({ target }: { target: THREE.Object3D | null }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    if (!target || !(camera instanceof THREE.PerspectiveCamera)) return;
    fitPerspectiveCameraToObject(camera, target, { padding: 1.45 });
    invalidate();
  }, [camera, target, invalidate]);
  return null;
}

function DeviceScene({
  modelUrl,
  deviceId,
  videoRef,
  pose,
  onReady,
  onError,
}: {
  modelUrl: string;
  deviceId: string;
  videoRef: RefObject<HTMLVideoElement | null>;
  pose: MockupState["pose"];
  onReady: () => void;
  onError: (msg: string) => void;
}) {
  const layout = getMockup3dLayout(deviceId);
  const [model, setModel] = useState<THREE.Object3D | null>(null);
  const textureRef = useRef<THREE.VideoTexture | null>(null);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const disposedExtras = useRef<THREE.Object3D[]>([]);

  // Keep latest callbacks without re-triggering GLTF load (unstable deps
  // revoke blob textures mid-decode → THREE.GLTFLoader spam).
  const onReadyEvent = useEffectEvent(onReady);
  const onErrorEvent = useEffectEvent(onError);

  useEffect(() => {
    let cancelled = false;
    const draco = new DRACOLoader();
    draco.setDecoderPath(DRACO_PATH);
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);

    (async () => {
      try {
        const gltf = await loader.loadAsync(modelUrl);
        if (cancelled) return;
        const root = gltf.scene.clone(true);
        root.scale.setScalar(layout.modelScale);

        const video = videoRef.current;
        if (!video) {
          onErrorEvent("No hay vídeo para proyectar en el mockup");
          return;
        }

        const texture = new THREE.VideoTexture(video);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        textureRef.current = texture;

        const screens = findScreenMeshes(root);
        if (screens.length > 0) {
          applyVideoToMeshes(screens.slice(0, 2), texture);
        } else {
          const mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
          );
          mesh.position.set(...layout.position);
          mesh.scale.set(...layout.scale);
          mesh.rotation.set(...layout.rotation);
          root.add(mesh);
          disposedExtras.current.push(mesh);
        }

        setModel(root);
        onReadyEvent();
        invalidate();
      } catch (err) {
        if (cancelled) return;
        onErrorEvent(
          err instanceof Error
            ? err.message
            : "No se pudo cargar el modelo 3D",
        );
      }
    })();

    return () => {
      cancelled = true;
      textureRef.current?.dispose();
      textureRef.current = null;
      for (const obj of disposedExtras.current) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        (mesh.material as THREE.Material | undefined)?.dispose();
      }
      disposedExtras.current = [];
      draco.dispose();
    };
  }, [deviceId, layout, modelUrl, videoRef, invalidate]);

  useEffect(() => {
    let cancelled = false;
    const rgbe = new RGBELoader();
    rgbe.load(
      HDRI_URL,
      (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = tex;
        invalidate();
      },
      undefined,
      () => {
        /* lights-only fallback — do not block mockup */
      },
    );
    return () => {
      cancelled = true;
      if (scene.environment) {
        scene.environment.dispose();
        scene.environment = null;
      }
    };
  }, [scene, invalidate]);

  useEffect(() => {
    invalidate();
  }, [
    invalidate,
    pose.rotX,
    pose.rotY,
    pose.rotZ,
    pose.scale,
    pose.x,
    pose.y,
    pose.z,
  ]);

  // Refresh texture on seek/scrub while paused (demand loop won't run otherwise).
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const bump = () => {
      if (textureRef.current) textureRef.current.needsUpdate = true;
      invalidate();
    };
    v.addEventListener("seeked", bump);
    v.addEventListener("loadeddata", bump);
    return () => {
      v.removeEventListener("seeked", bump);
      v.removeEventListener("loadeddata", bump);
    };
  }, [videoRef, invalidate, model]);

  // Demand loop: only keep rendering while the source video is playing.
  useFrame(() => {
    const tex = textureRef.current;
    if (!tex) return;
    tex.needsUpdate = true;
    const v = videoRef.current;
    if (v && !v.paused && !v.ended) {
      invalidate();
    }
  });

  const poseGroup = useMemo(
    () => ({
      position: [pose.x * 0.01, pose.y * 0.01, pose.z * 0.01] as [
        number,
        number,
        number,
      ],
      rotation: [
        (pose.rotX * Math.PI) / 180,
        (pose.rotY * Math.PI) / 180,
        (pose.rotZ * Math.PI) / 180,
      ] as [number, number, number],
      scale: Math.max(0.15, pose.scale ?? 1),
    }),
    [pose.rotX, pose.rotY, pose.rotZ, pose.scale, pose.x, pose.y, pose.z],
  );

  if (!model) return null;

  return (
    <group
      position={poseGroup.position}
      rotation={poseGroup.rotation}
      scale={poseGroup.scale}
    >
      <primitive object={model} />
      <FitCamera target={model} />
    </group>
  );
}

class MockupErrorBoundary extends Component<
  { children: ReactNode; onError: (msg: string) => void },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err: Error, info: ErrorInfo) {
    this.props.onError(err.message || info.componentStack || "error 3D");
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export type Mockup3dStatus = "loading" | "ready" | "error";

type Props = {
  deviceId: string;
  /** Explicit model URL (built-in path or /api/media/... for custom). */
  modelUrl: string;
  videoRef: RefObject<HTMLVideoElement | null>;
  pose: MockupState["pose"];
  onStatus?: (status: Mockup3dStatus, message?: string) => void;
};

export const Mockup3DPreview = memo(function Mockup3DPreview({
  deviceId,
  modelUrl,
  videoRef,
  pose,
  onStatus,
}: Props) {
  const statusRef = useRef<Mockup3dStatus>("loading");

  useEffect(() => {
    statusRef.current = "loading";
    onStatus?.("loading");
  }, [deviceId, modelUrl, onStatus]);

  return (
    <div className="absolute inset-0 z-[1]">
      <Canvas
        frameloop="demand"
        dpr={[1, 1.5]}
        camera={{ position: [0, 0.1, 2.6], fov: 35 }}
        gl={{
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
        }}
        style={{ background: "transparent" }}
        onCreated={({ gl }) => {
          gl.setClearColor(0x000000, 0);
        }}
      >
        <ambientLight intensity={0.75} />
        <directionalLight position={[2.5, 3, 2]} intensity={1.15} />
        <directionalLight position={[-2, 1, 1]} intensity={0.4} />
        <MockupErrorBoundary
          onError={(msg) => {
            statusRef.current = "error";
            onStatus?.("error", msg);
          }}
        >
          <DeviceScene
            modelUrl={modelUrl}
            deviceId={deviceId === "custom" ? "iphone-15" : deviceId}
            videoRef={videoRef}
            pose={pose}
            onReady={() => {
              statusRef.current = "ready";
              onStatus?.("ready");
            }}
            onError={(msg) => {
              statusRef.current = "error";
              onStatus?.("error", msg);
            }}
          />
        </MockupErrorBoundary>
        <OrbitControls enablePan={false} makeDefault />
      </Canvas>
    </div>
  );
});
