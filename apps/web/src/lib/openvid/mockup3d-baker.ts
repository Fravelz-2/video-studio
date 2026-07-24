import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { MOCKUP_3D_DEVICES, type MockupState } from "@video-studio/core";

type ScreenLayout = {
  position: [number, number, number];
  scale: [number, number, number];
  rotation: [number, number, number];
  modelScale: number;
  cameraZ: number;
};

const SCREEN_BY_DEVICE: Record<string, ScreenLayout> = {
  "iphone-15": {
    position: [0, 0.02, 0.08],
    scale: [0.72, 1.55, 1],
    rotation: [0, 0, 0],
    modelScale: 8,
    cameraZ: 3.2,
  },
  "iphone-13": {
    position: [0, 0.02, 0.08],
    scale: [0.7, 1.5, 1],
    rotation: [0, 0, 0],
    modelScale: 8,
    cameraZ: 3.2,
  },
  macbook: {
    position: [0, 0.12, 0.02],
    scale: [2.2, 1.35, 1],
    rotation: [-0.18, 0, 0],
    modelScale: 1.1,
    cameraZ: 4.2,
  },
  ipad: {
    position: [0, 0.02, 0.06],
    scale: [1.35, 1.8, 1],
    rotation: [0, 0, 0],
    modelScale: 6,
    cameraZ: 3.6,
  },
};

export function getMockup3dModelUrl(deviceId: string | null): string | null {
  if (!deviceId) return null;
  return MOCKUP_3D_DEVICES.find((d) => d.id === deviceId)?.model ?? null;
}

export class Mockup3DBaker {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private videoTexture: THREE.VideoTexture | null = null;
  private screenMesh: THREE.Mesh | null = null;
  private root = new THREE.Group();
  private disposed = false;
  private deviceId: string;

  private constructor(
    width: number,
    height: number,
    deviceId: string,
    private video: HTMLVideoElement,
  ) {
    this.deviceId = deviceId;
    this.canvas = document.createElement("canvas");
    this.canvas.width = width;
    this.canvas.height = height;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();
    const layout = SCREEN_BY_DEVICE[deviceId] ?? SCREEN_BY_DEVICE["iphone-15"];
    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    this.camera.position.set(0, 0.15, layout.cameraZ);

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(2.5, 3, 2);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.35);
    fill.position.set(-2, 1, -1);
    this.scene.add(fill);

    this.scene.add(this.root);
  }

  static async create(opts: {
    width: number;
    height: number;
    deviceId: string;
    video: HTMLVideoElement;
    pose?: MockupState["pose"];
    hdriUrl?: string;
  }): Promise<Mockup3DBaker> {
    const modelUrl = getMockup3dModelUrl(opts.deviceId);
    if (!modelUrl) throw new Error(`Dispositivo 3D desconocido: ${opts.deviceId}`);

    const baker = new Mockup3DBaker(
      opts.width,
      opts.height,
      opts.deviceId,
      opts.video,
    );

    const layout =
      SCREEN_BY_DEVICE[opts.deviceId] ?? SCREEN_BY_DEVICE["iphone-15"];

    const draco = new DRACOLoader();
    draco.setDecoderPath("/openvid/draco/");
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);

    const gltf = await loader.loadAsync(modelUrl);
    const model = gltf.scene;
    model.scale.setScalar(layout.modelScale);
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    baker.root.add(model);

    baker.videoTexture = new THREE.VideoTexture(opts.video);
    baker.videoTexture.colorSpace = THREE.SRGBColorSpace;
    baker.videoTexture.minFilter = THREE.LinearFilter;
    baker.videoTexture.magFilter = THREE.LinearFilter;

    const screenMat = new THREE.MeshBasicMaterial({
      map: baker.videoTexture,
      toneMapped: false,
    });
    const screenGeo = new THREE.PlaneGeometry(1, 1);
    baker.screenMesh = new THREE.Mesh(screenGeo, screenMat);
    baker.screenMesh.position.set(...layout.position);
    baker.screenMesh.scale.set(...layout.scale);
    baker.screenMesh.rotation.set(...layout.rotation);
    baker.root.add(baker.screenMesh);

    if (opts.pose) {
      baker.applyPose(opts.pose);
    }

    if (opts.hdriUrl) {
      try {
        const rgbe = new RGBELoader();
        const tex = await rgbe.loadAsync(opts.hdriUrl);
        tex.mapping = THREE.EquirectangularReflectionMapping;
        baker.scene.environment = tex;
      } catch {
        /* lights-only fallback */
      }
    }

    baker.fitCamera();
    return baker;
  }

  applyPose(pose: MockupState["pose"]) {
    this.root.position.set(pose.x * 0.01, pose.y * 0.01, pose.z * 0.01);
    this.root.rotation.set(
      (pose.rotX * Math.PI) / 180,
      (pose.rotY * Math.PI) / 180,
      (pose.rotZ * Math.PI) / 180,
    );
  }

  private fitCamera() {
    const box = new THREE.Box3().setFromObject(this.root);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const layout =
      SCREEN_BY_DEVICE[this.deviceId] ?? SCREEN_BY_DEVICE["iphone-15"];
    this.camera.position.set(
      center.x,
      center.y + size.y * 0.05,
      center.z + maxDim * (layout.cameraZ / 3),
    );
    this.camera.lookAt(center);
    this.camera.updateProjectionMatrix();
  }

  setSize(width: number, height: number) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** Renders current video frame into baker.canvas (transparent bg). */
  renderFrame() {
    if (this.disposed) return;
    if (this.videoTexture) this.videoTexture.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.videoTexture?.dispose();
    this.screenMesh?.geometry.dispose();
    (this.screenMesh?.material as THREE.Material | undefined)?.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      }
    });
    if (this.scene.environment) {
      this.scene.environment.dispose();
    }
    this.renderer.dispose();
  }
}
