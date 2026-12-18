import {
  NeutralToneMapping,
  AmbientLight,
  Box3,
  Clock,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  OrthographicCamera,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PointLight,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  Spherical,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
  WebGLRenderer,
  MOUSE,
  TOUCH,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { applyCatalog } from "./materials";
import { createAvatar, type AvatarRig } from "./avatar";
import { createInterior } from "./interior";
import {
  collectBlockers,
  collectFloors,
  openCorridorConnection,
  moveAvatar,
  SPAWN,
  SURFACE_Y,
  type Rect,
} from "./walk-space";

export type ViewerFailure = "webgl" | "model" | "texture" | "context";
export type ViewName = "walk" | "oblique" | "top";

export interface ViewerHandlers {
  onProgress: (ratio: number | null) => void;
  onReady: (info: { unmatched: string[] }) => void;
  onError: (failure: ViewerFailure) => void;
  onInteract: () => void;
  onView: (view: ViewName) => void;
}

interface Shot {
  target: Vector3;
  position: Vector3;
}

const MODEL_URL = `${import.meta.env.BASE_URL}models/rosaura-live-latest-grey-20261107.glb`;
const MARBLE_URL = `${import.meta.env.BASE_URL}models/textures/marble_vein_v02.png`;

function emphasizeMarbleVeins(texture: Texture): void {
  const image = texture.image as CanvasImageSource & { width?: number; height?: number };
  const width = image.width ?? 0;
  const height = image.height ?? 0;
  if (!width || !height) {
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    return;
  }
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, width, height);
  const data = pixels.data;
  const pivot = 0.9;
  const gain = 1.7;
  for (let index = 0; index < data.length; index += 4) {
    for (let channel = 0; channel < 3; channel += 1) {
      const value = data[index + channel] / 255;
      const shaped = pivot + (value - pivot) * gain;
      data[index + channel] = Math.round(Math.min(1, Math.max(0, shaped)) * 255);
    }
  }
  context.putImageData(pixels, 0, 0);
  texture.image = canvas;
  texture.needsUpdate = true;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function supportsWebGL(): boolean {
  try {
    const probe = document.createElement("canvas");
    return Boolean(probe.getContext("webgl2") || probe.getContext("webgl"));
  } catch {
    return false;
  }
}

async function loadBytes(
  url: string,
  onBytes: (loaded: number, total: number) => void,
  signal: AbortSignal,
): Promise<ArrayBuffer> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(url);
  }
  const total = Number(response.headers.get("content-length") || 0);
  const reader = response.body?.getReader();
  if (!reader) {
    const buffer = await response.arrayBuffer();
    onBytes(buffer.byteLength, buffer.byteLength);
    return buffer;
  }
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  while (true) {
    const step = await reader.read();
    if (step.done) {
      break;
    }
    chunks.push(step.value);
    loaded += step.value.byteLength;
    onBytes(loaded, total || loaded);
  }
  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged.buffer;
}

function architecturalBox(root: Object3D): Box3 {
  const box = new Box3();
  const piece = new Box3();
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !mesh.visible || mesh.name.startsWith("anchor_")) {
      return;
    }
    piece.setFromObject(mesh);
    if (!piece.isEmpty()) {
      box.union(piece);
    }
  });

  let floorY = Number.NEGATIVE_INFINITY;
  root.traverse((object) => {
    if (object.name === "floor" || object.name === "consult_floor" || object.name === "treatment_floor") {
      piece.setFromObject(object);
      floorY = Math.max(floorY, piece.max.y);
    }
  });
  if (Number.isFinite(floorY) && box.min.y < floorY - 0.2) {
    box.min.y = floorY - 0.05;
  }
  return box;
}

function shotsFor(box: Box3, aspect: number): { oblique: Shot; top: Shot } {
  const size = box.getSize(new Vector3());
  const target = box.getCenter(new Vector3());
  target.y = box.min.y + size.y * 0.42;

  const fov = (38 * Math.PI) / 180;
  const halfVertical = Math.tan(fov / 2);
  const halfHorizontal = halfVertical * Math.max(aspect, 0.4);
  const fitDistance = (halfExtent: number, halfFov: number) => halfExtent / halfFov;

  const obliqueReach = Math.max(
    fitDistance(size.x * 0.72, halfHorizontal),
    fitDistance(size.z * 0.72, halfHorizontal),
    fitDistance(size.y * 0.85, halfVertical),
    fitDistance(Math.max(size.x, size.z) * 0.58, halfVertical),
  );
  const obliqueDir = new Vector3(0.64, 1.16, 0.86).normalize();
  const oblique: Shot = {
    target: target.clone(),
    position: target.clone().add(obliqueDir.multiplyScalar(obliqueReach * 0.96)),
  };

  const topDistance = Math.max(
    fitDistance(size.x * 0.7, halfHorizontal),
    fitDistance(size.z * 0.7, halfVertical),
  );
  const top: Shot = {
    target: target.clone(),
    position: new Vector3(target.x, target.y + topDistance, target.z + topDistance * 0.05),
  };
  return { oblique, top };
}

export interface ClinicViewer {
  setView: (view: ViewName) => void;
  setStick: (x: number, z: number) => void;
  placeAvatar: (x: number, z: number, yaw?: number) => void;
  resetTour: () => void;
  getPose: () => { x: number; z: number; yaw: number; view: ViewName };
  dispose: () => void;
}

function unavailableViewer(): ClinicViewer {
  return {
    setView: () => undefined,
    setStick: () => undefined,
    placeAvatar: () => undefined,
    resetTour: () => undefined,
    getPose: () => ({ x: 0, z: 0, yaw: 0, view: "walk" as ViewName }),
    dispose: () => undefined,
  };
}

export function createViewer(canvas: HTMLCanvasElement, handlers: ViewerHandlers): ClinicViewer {
  if (!supportsWebGL()) {
    handlers.onError("webgl");
    return unavailableViewer();
  }

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
  } catch {
    handlers.onError("webgl");
    return unavailableViewer();
  }

  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  const backdrop = new Color(0xc4b29d);
  renderer.setClearColor(backdrop, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new Scene();
  scene.background = backdrop;
  scene.environmentIntensity = 0.2;
  const camera = new PerspectiveCamera(38, 1, 0.08, 250);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !prefersReducedMotion();
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = window.matchMedia("(pointer: coarse)").matches ? 0.95 : 0.7;
  controls.zoomSpeed = 0.85;
  controls.panSpeed = 0.7;
  controls.screenSpacePanning = true;
  controls.minDistance = 2;
  controls.maxDistance = 80;
  controls.minPolarAngle = 0.02;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;
  controls.mouseButtons = {
    LEFT: MOUSE.ROTATE,
    MIDDLE: MOUSE.DOLLY,
    RIGHT: MOUSE.PAN,
  };
  controls.touches = {
    ONE: TOUCH.ROTATE,
    TWO: TOUCH.DOLLY_PAN,
  };

  const hemi = new HemisphereLight(0xfff6ea, 0x8a6244, 0.26);
  const ambient = new AmbientLight(0xfff4e8, 0.035);
  const key = new DirectionalLight(0xfff3e6, 2.15);
  key.castShadow = true;
  const shadowSize = Math.min(window.innerWidth, window.innerHeight) < 760 ? 1024 : 2048;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  key.shadow.bias = -0.00035;
  key.shadow.normalBias = 0.028;
  key.shadow.radius = 1.6;
  const fill = new DirectionalLight(0xf0e4d2, 0.34);
  scene.add(hemi, ambient, key, key.target, fill);

  const pmrem = new PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0).texture;
  scene.environment = environment;
  pmrem.dispose();

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const onMotionChange = () => {
    controls.enableDamping = !prefersReducedMotion();
  };
  motionQuery.addEventListener("change", onMotionChange);

  let running = true;
  let disposed = false;
  let followPreset = true;
  let activeView: ViewName = "walk";
  const held = new Set<string>();
  const clock = new Clock();
  let avatar: AvatarRig | null = null;
  let floors: Rect[] = [];
  let blockers: Rect[] = [];
  let avatarX = SPAWN.x;
  let avatarZ = SPAWN.z;
  let stickX = 0;
  let stickZ = 0;
  let shots = shotsFor(new Box3(new Vector3(-8, -2, -14), new Vector3(8, 3, 8)), 1);
  let tween = 0;
  const abort = new AbortController();
  const pointer = new Vector3();
  const spherical = new Spherical();

  const applyShot = (shot: Shot, animate: boolean) => {
    cancelAnimationFrame(tween);
    if (!animate || prefersReducedMotion()) {
      camera.position.copy(shot.position);
      controls.target.copy(shot.target);
      controls.update();
      return;
    }
    const fromPosition = camera.position.clone();
    const fromTarget = controls.target.clone();
    const started = performance.now();
    const duration = 780;
    const wasDamping = controls.enableDamping;
    controls.enableDamping = false;
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
      camera.position.lerpVectors(fromPosition, shot.position, eased);
      controls.target.lerpVectors(fromTarget, shot.target, eased);
      controls.update();
      if (t < 1 && running) {
        tween = requestAnimationFrame(step);
      } else {
        controls.enableDamping = wasDamping && !prefersReducedMotion();
      }
    };
    tween = requestAnimationFrame(step);
  };

  const rememberDistances = (box: Box3) => {
    const radius = box.getSize(new Vector3()).length() * 0.5;
    controls.minDistance = Math.max(1.6, radius * 0.22);
    controls.maxDistance = radius * 5;
    const center = box.getCenter(pointer);
    const lightDirection = new Vector3(0.62, 1.25, 0.48).normalize();
    key.position.copy(center).add(lightDirection.multiplyScalar(radius * 2.4));
    key.target.position.copy(center);
    const shadow = key.shadow.camera as OrthographicCamera;
    const extent = radius * 1.35;
    shadow.left = -extent;
    shadow.right = extent;
    shadow.top = extent;
    shadow.bottom = -extent;
    shadow.near = 0.2;
    shadow.far = radius * 6;
    shadow.updateProjectionMatrix();
    fill.position.set(center.x - radius, center.y + radius * 0.8, center.z - radius);
  };

  const resize = () => {
    const stage = canvas.parentElement;
    if (!stage) {
      return;
    }
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (width < 2 || height < 2) {
      return;
    }
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    shots = shotsFor(lastBox ?? new Box3(new Vector3(-8, -2, -14), new Vector3(8, 3, 8)), camera.aspect);
    if (followPreset && modelReady && activeView !== "walk") {
      applyShot(shots[activeView], false);
    }
  };

  let modelReady = false;
  let lastBox: Box3 | null = null;
  const observer = new ResizeObserver(resize);
  if (canvas.parentElement) {
    observer.observe(canvas.parentElement);
  }
  resize();

  const frameWalkCamera = () => {
    if (!avatar) {
      return;
    }
    const yaw = avatar.root.rotation.y;
    const look = avatar.root.position.clone();
    look.x += Math.sin(yaw) * 2.2;
    look.y = SURFACE_Y + 0.2;
    look.z += Math.cos(yaw) * 2.2;
    const desired = avatar.root.position.clone();
    desired.x += -Math.sin(yaw) * 1.8;
    desired.y = SURFACE_Y + 6.1;
    desired.z += -Math.cos(yaw) * 1.8;
    const blend = prefersReducedMotion() ? 1 : 0.14;
    camera.position.lerp(desired, blend);
    camera.lookAt(look);
  };

  const renderLoop = () => {
    if (!running) {
      return;
    }
    requestAnimationFrame(renderLoop);
    const delta = Math.min(clock.getDelta(), 0.05);
    if (document.hidden) {
      return;
    }
    if (activeView === "walk" && avatar) {
      const forward = (held.has("KeyW") || held.has("ArrowUp") ? 1 : 0) - (held.has("KeyS") || held.has("ArrowDown") ? 1 : 0) + stickZ;
      const strafe = (held.has("KeyD") || held.has("ArrowRight") ? 1 : 0) - (held.has("KeyA") || held.has("ArrowLeft") ? 1 : 0) + stickX;
      const magnitude = Math.hypot(forward, strafe);
      const moving = magnitude > 0.08;
      if (moving) {
        const scale = Math.min(1, magnitude);
        const yaw = avatar.root.rotation.y;
        const nx = forward / magnitude;
        const nz = strafe / magnitude;
        const worldX = Math.sin(yaw) * nx + Math.cos(yaw) * nz;
        const worldZ = Math.cos(yaw) * nx - Math.sin(yaw) * nz;
        const step = 1.45 * delta * scale;
        const next = moveAvatar(avatarX, avatarZ, worldX * step, worldZ * step, floors, blockers);
        avatarX = next.x;
        avatarZ = next.z;
        avatar.root.position.set(avatarX, SURFACE_Y, avatarZ);
        const desiredYaw = Math.atan2(worldX, worldZ);
        let turn = desiredYaw - avatar.root.rotation.y;
        while (turn > Math.PI) {
          turn -= Math.PI * 2;
        }
        while (turn < -Math.PI) {
          turn += Math.PI * 2;
        }
        avatar.root.rotation.y += turn * Math.min(1, delta * (prefersReducedMotion() ? 12 : 8));
      }
      avatar.update(moving, delta);
      frameWalkCamera();
    } else {
      controls.update();
      avatar?.update(false, delta);
    }
    renderer.render(scene, camera);
  };
  renderLoop();

  controls.addEventListener("start", () => {
    cancelAnimationFrame(tween);
    followPreset = false;
    handlers.onInteract();
  });

  const onKey = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      return;
    }
    const orbit = (theta: number, phi: number) => {
      cancelAnimationFrame(tween);
      followPreset = false;
      handlers.onInteract();
      const offset = camera.position.clone().sub(controls.target);
      spherical.setFromVector3(offset);
      spherical.theta += theta;
      spherical.phi = Math.min(
        controls.maxPolarAngle,
        Math.max(controls.minPolarAngle, spherical.phi + phi),
      );
      spherical.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, spherical.radius));
      spherical.makeSafe();
      offset.setFromSpherical(spherical);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    };
    const dolly = (scale: number) => {
      cancelAnimationFrame(tween);
      followPreset = false;
      handlers.onInteract();
      const offset = camera.position.clone().sub(controls.target);
      const next = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.length() * scale));
      offset.setLength(next);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    };

    if (activeView === "walk" && /^(Key[WASD]|Arrow)/.test(event.code)) {
      held.add(event.code);
      event.preventDefault();
      return;
    }
    switch (event.key) {
      case "ArrowLeft":
        orbit(-0.08, 0);
        break;
      case "ArrowRight":
        orbit(0.08, 0);
        break;
      case "ArrowUp":
        orbit(0, -0.05);
        break;
      case "ArrowDown":
        orbit(0, 0.05);
        break;
      case "+":
      case "=":
      case "Add":
        dolly(0.9);
        break;
      case "-":
      case "_":
      case "Subtract":
        dolly(1.1);
        break;
      case "PageUp":
        dolly(0.86);
        break;
      case "PageDown":
        dolly(1.14);
        break;
      case "r":
      case "R":
      case "m":
      case "M":
        setView("oblique");
        break;
      case "t":
      case "T":
        setView("top");
        break;
      default:
        if (event.code === "NumpadAdd") {
          dolly(0.9);
          break;
        }
        if (event.code === "NumpadSubtract") {
          dolly(1.1);
          break;
        }
        return;
    }
    event.preventDefault();
  };
  const onKeyUp = (event: KeyboardEvent) => {
    held.delete(event.code);
  };
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKeyUp);

  const onContextLost = (event: Event) => {
    event.preventDefault();
    handlers.onError("context");
  };
  canvas.addEventListener("webglcontextlost", onContextLost);

  function placeAvatar(x: number, z: number, yaw = Math.PI) {
    avatarX = x;
    avatarZ = z;
    if (!avatar) {
      return;
    }
    avatar.root.position.set(x, SURFACE_Y, z);
    avatar.root.rotation.y = yaw;
    if (activeView === "walk") {
      frameWalkCamera();
    }
  }

  function setView(view: ViewName) {
    activeView = view;
    cancelAnimationFrame(tween);
    controls.enabled = view !== "walk";
    camera.fov = view === "walk" ? 50 : 38;
    camera.updateProjectionMatrix();
    if (view === "walk") {
      followPreset = false;
      frameWalkCamera();
    } else {
      followPreset = true;
      if (lastBox) {
        shots = shotsFor(lastBox, camera.aspect);
      }
      applyShot(shots[view], modelReady);
    }
    handlers.onView(view);
  }

  const unmatched: string[] = [];
  const modelBytes = { loaded: 0, total: 0 };
  const textureBytes = { loaded: 0, total: 0 };
  const reportProgress = () => {
    const loaded = modelBytes.loaded + textureBytes.loaded;
    const total = modelBytes.total + textureBytes.total;
    handlers.onProgress(total > 0 ? Math.min(1, loaded / total) : null);
  };

  const loader = new GLTFLoader();
  const tagged = (kind: "model" | "texture", task: Promise<ArrayBuffer>) =>
    task.catch(() => {
      throw new Error(`${kind}:failed`);
    });
  Promise.all([
    tagged("model", loadBytes(MODEL_URL, (loaded, total) => {
      modelBytes.loaded = loaded;
      modelBytes.total = total;
      reportProgress();
    }, abort.signal)),
    tagged("texture", loadBytes(MARBLE_URL, (loaded, total) => {
      textureBytes.loaded = loaded;
      textureBytes.total = total;
      reportProgress();
    }, abort.signal)),
  ])
    .then(async ([modelBuffer, marbleBuffer]) => {
      if (disposed) {
        return;
      }
      let gltf;
      try {
        gltf = await loader.parseAsync(modelBuffer, "");
      } catch {
        handlers.onError("model");
        return;
      }
      if (!gltf) {
        handlers.onError("model");
        return;
      }
      const blob = new Blob([marbleBuffer], { type: "image/png" });
      const blobUrl = URL.createObjectURL(blob);
      let marble;
      try {
        marble = await new TextureLoader().loadAsync(blobUrl);
      } catch {
        URL.revokeObjectURL(blobUrl);
        handlers.onError("texture");
        return;
      }
      URL.revokeObjectURL(blobUrl);
      marble.colorSpace = SRGBColorSpace;
      marble.flipY = false;
      emphasizeMarbleVeins(marble);
      marble.wrapS = RepeatWrapping;
      marble.wrapT = RepeatWrapping;
      marble.anisotropy = renderer.capabilities.getMaxAnisotropy();
      marble.needsUpdate = true;

      scene.add(gltf.scene);
      const importedLights: Object3D[] = [];
      gltf.scene.traverse((object) => {
        const light = object as DirectionalLight;
        if (light.isLight) {
          importedLights.push(object);
        }
      });
      for (const light of importedLights) {
        light.parent?.remove(light);
      }

      applyCatalog(gltf.scene, marble, unmatched);
      const dressing = createInterior();
      const passage = new Group();
      const keptWall = openCorridorConnection(gltf.scene);
      if (keptWall) {
        passage.add(keptWall);
      }
      scene.add(dressing, passage);
      for (const spot of [
        [-3.4, 1.5, 0.2],
        [3.6, 1.7, -7.2],
        [-4.6, 1.7, -10.8],
      ] as const) {
        const lamp = new PointLight(0xffe7c4, 0.45, 8, 2);
        lamp.position.set(spot[0], spot[1], spot[2]);
        scene.add(lamp);
      }
      floors = collectFloors(gltf.scene);
      blockers = [...collectBlockers(gltf.scene), ...collectBlockers(dressing), ...collectBlockers(passage)];
      avatar = createAvatar(prefersReducedMotion());
      scene.add(avatar.root);
      placeAvatar(SPAWN.x, SPAWN.z, SPAWN.yaw);
      lastBox = architecturalBox(gltf.scene);
      rememberDistances(lastBox);
      modelReady = true;
      shots = shotsFor(lastBox, camera.aspect);
      setView(activeView);
      handlers.onReady({ unmatched });
    })
    .catch((error: unknown) => {
      if (disposed || (error instanceof DOMException && error.name === "AbortError")) {
        return;
      }
      const message = error instanceof Error ? error.message : "";
      handlers.onError(message.startsWith("texture:") ? "texture" : "model");
    });

  return {
    setView,
    setStick(x: number, z: number) {
      stickX = Math.max(-1, Math.min(1, x));
      stickZ = Math.max(-1, Math.min(1, z));
    },
    placeAvatar,
    getPose: () => ({ x: avatarX, z: avatarZ, yaw: avatar?.root.rotation.y ?? SPAWN.yaw, view: activeView }),
    resetTour() {
      placeAvatar(SPAWN.x, SPAWN.z, SPAWN.yaw);
      setView("oblique");
    },
    dispose: () => {
      disposed = true;
      running = false;
      abort.abort();
      cancelAnimationFrame(tween);
      observer.disconnect();
      motionQuery.removeEventListener("change", onMotionChange);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      controls.dispose();
      environment.dispose();
      scene.traverse((object) => {
        const mesh = object as Mesh;
        if (!mesh.isMesh) {
          return;
        }
        const material = mesh.material;
        const materials = Array.isArray(material) ? material : [material];
        for (const entry of materials) {
          if (entry instanceof MeshStandardMaterial) {
            entry.map?.dispose();
          }
          entry.dispose();
        }
      });
      renderer.dispose();
    },
  };
}
