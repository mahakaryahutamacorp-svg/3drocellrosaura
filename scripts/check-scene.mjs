import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Box3, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const livePath = path.join(root, "public/models/rosaura-live-latest-grey-20261107.glb");
const marblePath = path.join(root, "public/models/textures/marble_vein_v02.png");
const catalogPath = path.join(root, "src/material-catalog.json");
const sources = {
  reception: path.join(root, "sources/rosaura-reception-v03.glb"),
  consult: path.join(root, "sources/rosaura-consult-extension.glb"),
  treatment: path.join(root, "sources/rosaura-treatment-extension.glb"),
};

const expectedHashes = {
  live: "ba7e33c213ecb90cb04810560bf11fbdebab9ce6fb399e23069d9eb22cc4a0f6",
  marble: "a54b47d46dc8d6a398fd8754cd3390c12f553875ee8fd44eeb3d0a4bf7885e16",
};

const failures = [];
const fail = (message) => failures.push(message);

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function readGlb(file) {
  const data = fs.readFileSync(file);
  let offset = 12;
  const length = data.readUInt32LE(8);
  while (offset + 8 <= length) {
    const chunkLength = data.readUInt32LE(offset);
    const chunkType = data.readUInt32LE(offset + 4);
    offset += 8;
    const chunk = data.subarray(offset, offset + chunkLength);
    offset += chunkLength;
    if (chunkType === 0x4e4f534a) {
      return JSON.parse(chunk.toString("utf8"));
    }
  }
  throw new Error(`No JSON chunk in ${file}`);
}

function materialOf(gltf, node) {
  const primitive = gltf.meshes[node.mesh].primitives[0];
  const material = gltf.materials[primitive.material];
  const pbr = material.pbrMetallicRoughness ?? {};
  const factor = pbr.baseColorFactor ?? [1, 1, 1, 1];
  return {
    material: material.name,
    color: factor.slice(0, 3).map((value) => Number(value.toFixed(6))),
    metalness: pbr.metallicFactor ?? 1,
    roughness: pbr.roughnessFactor ?? 1,
    map: pbr.baseColorTexture ? "marble" : null,
  };
}

const liveHash = sha256(livePath);
const marbleHash = sha256(marblePath);
if (liveHash !== expectedHashes.live) {
  fail(`Live model hash changed: ${liveHash}`);
}
if (marbleHash !== expectedHashes.marble) {
  fail(`Marble texture hash changed: ${marbleHash}`);
}

const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
const live = readGlb(livePath);
const sourceByName = new Map();
for (const [label, file] of Object.entries(sources)) {
  const gltf = readGlb(file);
  for (const node of gltf.nodes) {
    if (node.mesh === undefined || !node.name) {
      continue;
    }
    sourceByName.set(node.name, { source: label, ...materialOf(gltf, node) });
  }
}

const liveMeshes = live.nodes.filter((node) => node.mesh !== undefined);
if (liveMeshes.length !== 134) {
  fail(`Expected 134 meshes, found ${liveMeshes.length}`);
}

let vertices = 0;
for (const mesh of live.meshes) {
  for (const primitive of mesh.primitives) {
    vertices += live.accessors[primitive.attributes.POSITION].count;
  }
}
if (vertices !== 2252) {
  fail(`Expected 2252 position vertices, found ${vertices}`);
}

const unmatched = [];
for (const node of liveMeshes) {
  const authored = sourceByName.get(node.name);
  const recorded = catalog.meshes[node.name];
  if (!authored || !recorded) {
    unmatched.push(node.name || "(tanpa nama)");
    continue;
  }
  if (recorded.source !== authored.source || recorded.material !== authored.material) {
    fail(`${node.name} catalog source/material does not match ${authored.source}/${authored.material}`);
  }
  if (recorded.map !== authored.map) {
    fail(`${node.name} map flag does not match source`);
  }
  const sameColor = recorded.color.every((channel, index) => channel === authored.color[index]);
  if (!sameColor || recorded.metalness !== authored.metalness || recorded.roughness !== authored.roughness) {
    fail(`${node.name} PBR values do not match its source material`);
  }
}

if (unmatched.length) {
  fail(`Unmatched mesh names: ${unmatched.join(", ")}`);
}

const anchorNames = liveMeshes.map((node) => node.name).filter((name) => name.startsWith("anchor_")).sort();
const catalogAnchors = [...catalog.anchors].sort();
if (JSON.stringify(anchorNames) !== JSON.stringify(catalogAnchors)) {
  fail(`Anchor list mismatch: ${anchorNames.join(", ")}`);
}

const buffer = fs.readFileSync(livePath);
const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
const gltf = await new GLTFLoader().parseAsync(arrayBuffer, "");
gltf.scene.updateMatrixWorld(true);

function boundsOf(name) {
  let found = null;
  gltf.scene.traverse((object) => {
    if (object.name === name) {
      found = object;
    }
  });
  if (!found) {
    fail(`Missing object ${name}`);
    return new Box3();
  }
  return new Box3().setFromObject(found);
}

const lobby = boundsOf("floor");
const logoWall = boundsOf("wall_back");
const consult = boundsOf("consult_floor");
const treatment = boundsOf("treatment_floor");
const size = (box) => box.getSize(new Vector3());
const lobbySize = size(lobby);
const treatmentSize = size(treatment);

if (!(consult.max.z < logoWall.min.z + 0.05)) {
  fail("Consultation floor is not behind the logo wall");
}
if (!(treatment.min.x >= lobby.max.x - 0.05)) {
  fail("Treatment room is not on the lobby's right");
}
if (Math.abs(treatmentSize.x - lobbySize.x) > 0.08) {
  fail(`Treatment width ${treatmentSize.x.toFixed(3)} differs from lobby width ${lobbySize.x.toFixed(3)}`);
}
if (Math.abs(treatment.min.z - consult.min.z) > 0.08) {
  fail("Treatment rear edge does not meet the consultation rear edge");
}

const groups = ["rosaura-reception-v03", "rosaura-consult-extension", "rosaura-treatment-extension"];
for (const name of groups) {
  let found = false;
  gltf.scene.traverse((object) => {
    if (object.name === name) {
      found = true;
    }
  });
  if (!found) {
    fail(`Missing group ${name}`);
  }
}

if (catalog.meshes.desk_body?.map !== "marble") {
  fail("desk_body is not marked for the marble texture");
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log(`Live model unchanged (${liveMeshes.length} meshes, ${vertices} vertices).`);
console.log(`Materials matched for every mesh. Anchors to hide: ${catalogAnchors.join(", ")}.`);
console.log("No unmatched material names.");
console.log(
  `Layout: consult behind logo wall, treatment on the lobby's right, width ${treatmentSize.x.toFixed(2)} m, rear edges aligned.`,
);
