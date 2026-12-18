import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Group } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createInterior } from "../src/interior.ts";
import {
  canOccupy,
  collectBlockers,
  collectFloors,
  moveAvatar,
  openCorridorConnection,
  SPAWN,
} from "../src/walk-space.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const livePath = path.join(root, "public/models/rosaura-live-latest-grey-20261107.glb");
const buffer = fs.readFileSync(livePath);
const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
const gltf = await new GLTFLoader().parseAsync(arrayBuffer, "");
const dressing = createInterior();
const passage = new Group();
const keptWall = openCorridorConnection(gltf.scene);
if (keptWall) {
  passage.add(keptWall);
}
const world = new Group();
world.add(gltf.scene, dressing, passage);
const floors = collectFloors(gltf.scene);
const blockers = collectBlockers(world);

const failures: string[] = [];
const fail = (message: string) => failures.push(message);

if (!canOccupy(SPAWN.x, SPAWN.z, floors, blockers)) {
  fail("Spawn point in the lobby is blocked");
}

function follow(points: Array<[number, number]>, label: string, reportStuck: boolean): { x: number; z: number } {
  let x = points[0][0];
  let z = points[0][1];
  if (!canOccupy(x, z, floors, blockers)) {
    fail(`${label} starts off the walkable floor`);
  }
  for (let index = 1; index < points.length; index += 1) {
    const [targetX, targetZ] = points[index];
    for (let guard = 0; guard < 800; guard += 1) {
      const dx = targetX - x;
      const dz = targetZ - z;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.06) {
        break;
      }
      const step = Math.min(0.08, distance);
      const next = moveAvatar(x, z, (dx / distance) * step, (dz / distance) * step, floors, blockers);
      if (Math.hypot(next.x - x, next.z - z) < 0.002) {
        if (reportStuck) {
          fail(`${label} got stuck at ${x.toFixed(2)}, ${z.toFixed(2)} heading toward ${targetX}, ${targetZ}`);
        }
        return { x, z };
      }
      x = next.x;
      z = next.z;
    }
  }
  return { x, z };
}

const treatment = follow(
  [
    [SPAWN.x, SPAWN.z],
    [-3.6, -2.7],
    [3.36, -2.7],
    [3.36, -5.1],
    [1.55, -5.1],
    [1.55, -8.6],
  ],
  "Lobby to treatment",
  true,
);
if (Math.hypot(treatment.x - 1.55, treatment.z + 8.6) > 0.45) {
  fail(`Treatment room not reached (${treatment.x.toFixed(2)}, ${treatment.z.toFixed(2)})`);
}

const consultFromLobby = follow(
  [
    [SPAWN.x, SPAWN.z],
    [-3.6, -2.7],
    [0.55, -2.7],
    [0.55, -3.75],
    [-1.05, -3.75],
    [-1.05, -5.6],
    [-1.2, -10.6],
    [-4.4, -10.6],
  ],
  "Lobby through corridor to consultation",
  true,
);
if (Math.hypot(consultFromLobby.x + 4.4, consultFromLobby.z + 10.6) > 0.55) {
  fail(`Consultation room not reached from the lobby (${consultFromLobby.x.toFixed(2)}, ${consultFromLobby.z.toFixed(2)})`);
}

const consultDoor = follow(
  [
    [-1.2, -8],
    [-1.2, -10.6],
    [-4.4, -10.6],
  ],
  "Consultation doorway",
  true,
);
if (Math.hypot(consultDoor.x + 4.4, consultDoor.z + 10.6) > 0.55) {
  fail(`Consultation doorway could not be crossed from the rear corridor (${consultDoor.x.toFixed(2)}, ${consultDoor.z.toFixed(2)})`);
}

const intoWall = moveAvatar(SPAWN.x, SPAWN.z, -6, 0, floors, blockers);
if (intoWall.x < -7.05) {
  fail("Avatar walked through the left lobby wall");
}
const throughLogo = moveAvatar(-6.4, -5.4, 0, -3, floors, blockers);
if (throughLogo.z < -6.15) {
  fail("Avatar walked through the logo wall");
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log("Avatar can walk from the lobby into the treatment room and, through the corridor, into the consultation room.");
console.log("The logo wall still blocks a path through the lettering.");
