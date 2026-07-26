import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { MOCKUP_3D_DEVICES, type MockupState } from "@video-studio/core";
import {
  applyVideoToMeshes,
  findScreenMeshes,
  fitPerspectiveCameraToObject,
  getMockup3dLayout,
} from "@/lib/openvid/mockup3d-layout";
import { withStudioMediaToken } from "@/lib/media-url";

const DRACO_PATH = "/openvid/draco/";

export function getMockup3dModelUrl(
  deviceId: string | null,
  customUrl?: string | null,
): string | null {
  if (!deviceId) return null;
  if (deviceId === "custom") {
    return customUrl ? withStudioMediaToken(customUrl) : null;
  }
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
    this.camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 100);
    this.camera.position.set(0, 0.1, 2.6);

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const key = new THREE.DirectionalLight(0xffffff, 1.15);
    key.position.set(2.5, 3, 2);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.4);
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
    customModelUrl?: string | null;
  }): Promise<Mockup3DBaker> {
    const modelUrl = getMockup3dModelUrl(opts.deviceId, opts.customModelUrl);
    if (!modelUrl) {
      throw new Error(`Dispositivo 3D desconocido: ${opts.deviceId}`);
    }

    const baker = new Mockup3DBaker(
      opts.width,
      opts.height,
      opts.deviceId,
      opts.video,
    );

    const layout = getMockup3dLayout(opts.deviceId);

    const draco = new DRACOLoader();
    draco.setDecoderPath(DRACO_PATH);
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

    const screens = findScreenMeshes(model);
    if (screens.length > 0) {
      applyVideoToMeshes(screens.slice(0, 2), baker.videoTexture);
    } else {
      const screenMat = new THREE.MeshBasicMaterial({
        map: baker.videoTexture,
        toneMapped: false,
      });
      baker.screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), screenMat);
      baker.screenMesh.position.set(...layout.position);
      baker.screenMesh.scale.set(...layout.scale);
      baker.screenMesh.rotation.set(...layout.rotation);
      baker.root.add(baker.screenMesh);
    }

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
        /* lights-only */
      }
    }

    baker.fitCamera();
    draco.dispose();
    return baker;
  }

  applyPose(pose: MockupState["pose"]) {
    const s = Math.max(0.15, pose.scale ?? 1);
    this.root.position.set(pose.x * 0.01, pose.y * 0.01, pose.z * 0.01);
    this.root.rotation.set(
      (pose.rotX * Math.PI) / 180,
      (pose.rotY * Math.PI) / 180,
      (pose.rotZ * Math.PI) / 180,
    );
    this.root.scale.setScalar(s);
  }

  private fitCamera() {
    fitPerspectiveCameraToObject(this.camera, this.root, { padding: 1.4 });
  }

  setSize(width: number, height: number) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.fitCamera();
  }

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
