import { Box3, BoxGeometry, Mesh, Object3D } from "three";

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const AVATAR_RADIUS = 0.13;
export const SPAWN = { x: -3.55, z: 1.15, yaw: Math.PI };
export const SURFACE_Y = -1.632;

const WALK_CLEARANCE = 0.12;

export function isFloorName(name: string): boolean {
  return name === "floor" || name.includes("floor");
}

function skipAsBlocker(name: string, box: Box3): boolean {
  if (!name || name.startsWith("anchor_") || name.startsWith("prop_rug")) {
    return true;
  }
  if (isFloorName(name) || name.startsWith("label_") || name.startsWith("text_")) {
    return true;
  }
  if (name.includes("led")) {
    return true;
  }
  if (box.max.y < SURFACE_Y + WALK_CLEARANCE) {
    return true;
  }
  if (box.min.y > SURFACE_Y + 1.75) {
    return true;
  }
  return false;
}

const HIDDEN_PASSAGE_CAPS = new Set([
  "ext_corridor_side_n",
  "ext_corridor_end_n",
  "ext_corridor_end_p",
]);

/**
 * The side corridor meets the rear corridor behind the logo, but two leftover
 * pieces close that turn: the extension's north end wall, and the lobby back
 * wall where it continues past the lettering into the corridor. The lettering
 * wall stays. Only the corridor portion is opened.
 */
export function openCorridorConnection(root: Object3D): Mesh | null {
  const found: { wall: Mesh | null } = { wall: null };
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) {
      return;
    }
    if (HIDDEN_PASSAGE_CAPS.has(mesh.name)) {
      mesh.visible = false;
    }
    if (mesh.name === "wall_back") {
      found.wall = mesh;
    }
  });
  const backWall = found.wall;
  if (!backWall) {
    return null;
  }
  const bounds = new Box3().setFromObject(backWall);
  backWall.visible = false;
  const openingStart = -2.08;
  const width = openingStart - bounds.min.x;
  const height = bounds.max.y - bounds.min.y;
  const depth = bounds.max.z - bounds.min.z;
  const sourceMaterial = Array.isArray(backWall.material) ? backWall.material[0] : backWall.material;
  const material = sourceMaterial.clone();
  const kept = new Mesh(new BoxGeometry(width, height, depth), material);
  kept.name = "wall_back_kept";
  kept.position.set(
    (bounds.min.x + openingStart) / 2,
    (bounds.min.y + bounds.max.y) / 2,
    (bounds.min.z + bounds.max.z) / 2,
  );
  kept.castShadow = true;
  kept.receiveShadow = true;
  return kept;
}

export function collectFloors(root: Object3D): Rect[] {
  const floors: Rect[] = [];
  const box = new Box3();
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !isFloorName(mesh.name)) {
      return;
    }
    box.setFromObject(mesh);
    floors.push({
      minX: box.min.x - 0.02,
      maxX: box.max.x + 0.02,
      minZ: box.min.z - 0.02,
      maxZ: box.max.z + 0.02,
    });
  });
  return floors;
}

export function collectBlockers(root: Object3D): Rect[] {
  const blockers: Rect[] = [];
  const box = new Box3();
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !mesh.visible) {
      return;
    }
    box.setFromObject(mesh);
    if (skipAsBlocker(mesh.name, box)) {
      return;
    }
    blockers.push({
      minX: box.min.x,
      maxX: box.max.x,
      minZ: box.min.z,
      maxZ: box.max.z,
    });
  });
  return blockers;
}

export function onFloor(x: number, z: number, floors: readonly Rect[]): boolean {
  return floors.some((floor) => x >= floor.minX && x <= floor.maxX && z >= floor.minZ && z <= floor.maxZ);
}

export function hitsBlocker(x: number, z: number, radius: number, blockers: readonly Rect[]): boolean {
  const reach = radius * radius;
  for (const blocker of blockers) {
    const closestX = Math.min(Math.max(x, blocker.minX), blocker.maxX);
    const closestZ = Math.min(Math.max(z, blocker.minZ), blocker.maxZ);
    const dx = x - closestX;
    const dz = z - closestZ;
    if (dx * dx + dz * dz < reach) {
      return true;
    }
  }
  return false;
}

export function canOccupy(x: number, z: number, floors: readonly Rect[], blockers: readonly Rect[]): boolean {
  return onFloor(x, z, floors) && !hitsBlocker(x, z, AVATAR_RADIUS, blockers);
}

export function moveAvatar(
  x: number,
  z: number,
  dx: number,
  dz: number,
  floors: readonly Rect[],
  blockers: readonly Rect[],
): { x: number; z: number } {
  const distance = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(distance / 0.05));
  let currentX = x;
  let currentZ = z;
  for (let step = 0; step < steps; step += 1) {
    const stepX = dx / steps;
    const stepZ = dz / steps;
    const aheadX = currentX + stepX;
    const aheadZ = currentZ + stepZ;
    if (canOccupy(aheadX, aheadZ, floors, blockers)) {
      currentX = aheadX;
      currentZ = aheadZ;
      continue;
    }
    if (canOccupy(aheadX, currentZ, floors, blockers)) {
      currentX = aheadX;
      continue;
    }
    if (canOccupy(currentX, aheadZ, floors, blockers)) {
      currentZ = aheadZ;
    }
  }
  return { x: currentX, z: currentZ };
}
