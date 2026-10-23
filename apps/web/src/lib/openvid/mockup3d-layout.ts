import * as THREE from "three";

export type Mockup3dScreenLayout = {
  /** Fallback plane if no screen mesh is found in the GLB. */
  position: [number, number, number];
  scale: [number, number, number];
  rotation: [number, number, number];
  /** Initial scale applied to the whole model before camera fit. */
  modelScale: number;
  cameraZ: number;
};

/** Shared 3D mockup screen / camera defaults (preview + export baker). */
export const MOCKUP_3D_LAYOUT: Record<string, Mockup3dScreenLayout> = {
  "iphone-15": {
    position: [0, 0.01, 0.012],
    scale: [0.42, 0.9, 1],
    rotation: [0, 0, 0],
    modelScale: 1,
    cameraZ: 2.4,
  },
  "iphone-13": {
    position: [0, 0.01, 0.012],
    scale: [0.4, 0.86, 1],
    rotation: [0, 0, 0],
    modelScale: 1,
    cameraZ: 2.4,
  },
  macbook: {
    position: [0, 0.05, 0.02],
    scale: [1.6, 1.0, 1],
    rotation: [-0.22, 0, 0],
    modelScale: 1,
    cameraZ: 3.2,
  },
  ipad: {
    position: [0, 0.01, 0.01],
    scale: [0.72, 0.96, 1],
    rotation: [0, 0, 0],
    modelScale: 1,
    cameraZ: 2.8,
  },
};

export function getMockup3dLayout(deviceId: string): Mockup3dScreenLayout {
  return MOCKUP_3D_LAYOUT[deviceId] ?? MOCKUP_3D_LAYOUT["iphone-15"];
}

const SCREEN_NAME_RE =
  /screen|display|wallpaper|lcd|panel|glass(?!_camera)|screen-frame/i;

/** Prefer named display meshes so video sits in the real bezel. */
export function findScreenMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const hits: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const name = `${mesh.name} ${mesh.parent?.name ?? ""}`;
    if (SCREEN_NAME_RE.test(name)) hits.push(mesh);
  });
  // Prefer wallpaper / screen over camera glass
  hits.sort((a, b) => {
    const score = (m: THREE.Mesh) => {
      const n = `${m.name} ${m.parent?.name ?? ""}`.toLowerCase();
      if (n.includes("wallpaper") || n.includes("screen")) return 0;
      if (n.includes("display")) return 1;
      return 2;
    };
    return score(a) - score(b);
  });
  return hits;
}

export function applyVideoToMeshes(
  meshes: THREE.Mesh[],
  texture: THREE.VideoTexture,
): THREE.Material[] {
  const previous: THREE.Material[] = [];
  for (const mesh of meshes) {
    previous.push(mesh.material as THREE.Material);
    mesh.material = new THREE.MeshBasicMaterial({
      map: texture,
      toneMapped: false,
    });
  }
  return previous;
}

export function fitPerspectiveCameraToObject(
  camera: THREE.PerspectiveCamera,
  object: THREE.Object3D,
  opts?: { padding?: number },
): void {
  const padding = opts?.padding ?? 1.35;
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const fov = (camera.fov * Math.PI) / 180;
  const dist = (maxDim / (2 * Math.tan(fov / 2))) * padding;
  camera.position.set(center.x, center.y + size.y * 0.02, center.z + dist);
  camera.near = Math.max(0.01, dist / 100);
  camera.far = dist * 100;
  camera.lookAt(center);
  camera.updateProjectionMatrix();
}
