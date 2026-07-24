"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, OrbitControls, useGLTF } from "@react-three/drei";
import { Suspense, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { MOCKUP_3D_DEVICES, type MockupState } from "@video-studio/core";

const SCREEN_BY_DEVICE: Record<
  string,
  {
    position: [number, number, number];
    scale: [number, number, number];
    rotation: [number, number, number];
    modelScale: number;
  }
> = {
  "iphone-15": {
    position: [0, 0.02, 0.08],
    scale: [0.72, 1.55, 1],
    rotation: [0, 0, 0],
    modelScale: 8,
  },
  "iphone-13": {
    position: [0, 0.02, 0.08],
    scale: [0.7, 1.5, 1],
    rotation: [0, 0, 0],
    modelScale: 8,
  },
  macbook: {
    position: [0, 0.12, 0.02],
    scale: [2.2, 1.35, 1],
    rotation: [-0.18, 0, 0],
    modelScale: 1.1,
  },
  ipad: {
    position: [0, 0.02, 0.06],
    scale: [1.35, 1.8, 1],
    rotation: [0, 0, 0],
    modelScale: 6,
  },
};

function DeviceWithScreen({
  modelUrl,
  deviceId,
  videoRef,
  pose,
}: {
  modelUrl: string;
  deviceId: string;
  videoRef: RefObject<HTMLVideoElement | null>;
  pose: MockupState["pose"];
}) {
  const { scene } = useGLTF(modelUrl);
  const layout = SCREEN_BY_DEVICE[deviceId] ?? SCREEN_BY_DEVICE["iphone-15"];
  const cloned = useMemo(() => {
    const c = scene.clone(true);
    c.scale.setScalar(layout.modelScale);
    return c;
  }, [scene, layout.modelScale]);

  const [texture, setTexture] = useState<THREE.VideoTexture | null>(null);
  const textureRef = useRef<THREE.VideoTexture | null>(null);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const t = new THREE.VideoTexture(v);
    t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    textureRef.current = t;
    setTexture(t);
    return () => {
      textureRef.current = null;
      t.dispose();
      setTexture(null);
    };
  }, [videoRef]);

  useFrame(() => {
    const t = textureRef.current;
    if (t) t.needsUpdate = true;
  });

  return (
    <group
      position={[pose.x * 0.01, pose.y * 0.01, pose.z * 0.01]}
      rotation={[
        (pose.rotX * Math.PI) / 180,
        (pose.rotY * Math.PI) / 180,
        (pose.rotZ * Math.PI) / 180,
      ]}
    >
      <primitive object={cloned} />
      {texture ? (
        <mesh
          position={layout.position}
          scale={layout.scale}
          rotation={layout.rotation}
        >
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={texture} toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}

type Props = {
  deviceId: string;
  videoRef: RefObject<HTMLVideoElement | null>;
  pose: MockupState["pose"];
};

export function Mockup3DPreview({ deviceId, videoRef, pose }: Props) {
  const device = MOCKUP_3D_DEVICES.find((d) => d.id === deviceId);
  if (!device) return null;

  return (
    <div className="absolute inset-0 z-[1]">
      <Canvas
        camera={{ position: [0, 0.15, 3.2], fov: 40 }}
        gl={{ alpha: true, antialias: true }}
        style={{ background: "transparent" }}
      >
        <ambientLight intensity={0.55} />
        <directionalLight position={[2.5, 3, 2]} intensity={1.1} />
        <Suspense fallback={null}>
          <DeviceWithScreen
            modelUrl={device.model}
            deviceId={deviceId}
            videoRef={videoRef}
            pose={pose}
          />
          <Environment files="/openvid/hdri/lebombo_1k.hdr" />
        </Suspense>
        <OrbitControls enablePan={false} />
      </Canvas>
    </div>
  );
}
