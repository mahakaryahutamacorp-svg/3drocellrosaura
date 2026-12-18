import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from "three";

function mat(color: string, roughness = 0.62, metalness = 0.04): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness, metalness });
}

const ivory = mat("#f3ecdf", 0.7, 0.02);
const taupe = mat("#8d7564", 0.72, 0.04);
const gold = mat("#b08d45", 0.38, 0.7);
const stone = mat("#ddd4c6", 0.55, 0.08);
const ink = mat("#2a3036", 0.4, 0.2);
const leaf = mat("#748068", 0.8, 0);
const warmGlow = mat("#ffe1ad", 0.35, 0);
warmGlow.emissive.set("#ffd7a1");
warmGlow.emissiveIntensity = 0.85;

function addBox(
  parent: Group,
  name: string,
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  material: MeshStandardMaterial,
): Mesh {
  const mesh = new Mesh(new BoxGeometry(width, height, depth), material);
  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function plant(parent: Group, name: string, x: number, z: number): void {
  const pot = new Mesh(new CylinderGeometry(0.16, 0.13, 0.22, 12), taupe);
  pot.name = name;
  pot.position.set(x, SURFACE + 0.11, z);
  pot.castShadow = true;
  const foliage = new Mesh(new SphereGeometry(0.26, 14, 12), leaf);
  foliage.name = `${name}_leaves`;
  foliage.position.set(x, SURFACE + 0.48, z);
  foliage.castShadow = true;
  parent.add(pot, foliage);
}

const SURFACE = -1.632;

export function createInterior(): Group {
  const group = new Group();
  group.name = "interior-dressing";

  const rug = addBox(group, "prop_rug", 2.2, 0.015, 2.4, -3.7, SURFACE + 0.01, 0.4, stone);
  rug.castShadow = false;

  plant(group, "prop_lobby_plant", -6.5, 5.7);

  addBox(group, "prop_treatment_cabinet", 0.55, 1.35, 1.35, 7.05, SURFACE + 0.675, -12.0, ivory);
  addBox(group, "prop_treatment_cabinet_trim", 0.58, 0.04, 1.38, 7.05, SURFACE + 1.36, -12.0, gold);

  addBox(group, "prop_device_base", 0.55, 0.9, 0.42, 6.55, SURFACE + 0.45, -3.05, taupe);
  addBox(group, "prop_device_screen", 0.42, 0.32, 0.04, 6.55, SURFACE + 1.15, -3.05, ink);
  addBox(group, "prop_device_ring", 0.5, 0.03, 0.46, 6.55, SURFACE + 0.96, -3.05, gold);

  addBox(group, "prop_trolley", 0.7, 0.08, 0.46, 6.0, SURFACE + 0.78, -7.65, stone);
  addBox(group, "prop_trolley_lower", 0.7, 0.05, 0.46, 6.0, SURFACE + 0.38, -7.65, ivory);
  addBox(group, "prop_trolley_leg", 0.06, 0.78, 0.06, 5.72, SURFACE + 0.39, -7.46, gold);
  addBox(group, "prop_trolley_leg_b", 0.06, 0.78, 0.06, 6.28, SURFACE + 0.39, -7.46, gold);
  addBox(group, "prop_trolley_leg_c", 0.06, 0.78, 0.06, 5.72, SURFACE + 0.39, -7.84, gold);
  addBox(group, "prop_trolley_leg_d", 0.06, 0.78, 0.06, 6.28, SURFACE + 0.39, -7.84, gold);

  const lamp = new Group();
  lamp.name = "prop_treatment_lamp";
  const pole = new Mesh(new CylinderGeometry(0.035, 0.045, 1.35, 10), gold);
  pole.name = "prop_treatment_lamp";
  pole.position.set(5.35, SURFACE + 0.68, -11.85);
  pole.castShadow = true;
  const arm = new Mesh(new CylinderGeometry(0.02, 0.02, 0.7, 8), gold);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(5.05, SURFACE + 1.32, -11.85);
  const head = new Mesh(new CylinderGeometry(0.12, 0.16, 0.08, 12), warmGlow);
  head.position.set(4.72, SURFACE + 1.28, -11.85);
  head.castShadow = true;
  lamp.add(pole, arm, head);
  group.add(lamp);

  addBox(group, "prop_consult_credenza", 1.7, 0.72, 0.42, -5.35, SURFACE + 0.36, -12.85, ivory);
  addBox(group, "prop_consult_credenza_top", 1.76, 0.04, 0.46, -5.35, SURFACE + 0.74, -12.85, gold);
  const vase = new Mesh(new CylinderGeometry(0.07, 0.09, 0.22, 10), gold);
  vase.name = "prop_consult_vase";
  vase.position.set(-4.7, SURFACE + 0.88, -12.85);
  vase.castShadow = true;
  group.add(vase);

  plant(group, "prop_consult_plant", -2.85, -8.9);

  const frame = addBox(group, "prop_consult_frame", 0.9, 0.55, 0.03, -4.6, SURFACE + 1.55, -8.5, gold);
  frame.castShadow = false;
  const panel = addBox(group, "prop_consult_panel", 0.74, 0.4, 0.02, -4.6, SURFACE + 1.55, -8.49, stone);
  panel.castShadow = false;

  return group;
}
