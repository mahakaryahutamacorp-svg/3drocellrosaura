import { Group, Mesh, MeshStandardMaterial, SphereGeometry, CylinderGeometry } from "three";

export interface AvatarRig {
  root: Group;
  update: (moving: boolean, delta: number) => void;
}

function limb(radiusTop: number, radiusBottom: number, length: number, color: string): Mesh {
  const mesh = new Mesh(
    new CylinderGeometry(radiusTop, radiusBottom, length, 12),
    new MeshStandardMaterial({ color, roughness: 0.72, metalness: 0 }),
  );
  mesh.castShadow = true;
  mesh.position.y = -length / 2;
  return mesh;
}

export function createAvatar(reducedMotion: boolean): AvatarRig {
  const root = new Group();
  root.name = "avatar";

  const coat = new MeshStandardMaterial({ color: "#f4efe6", roughness: 0.78, metalness: 0.02 });
  const skin = new MeshStandardMaterial({ color: "#e4bea4", roughness: 0.62, metalness: 0 });
  const hair = new MeshStandardMaterial({ color: "#4a3428", roughness: 0.7, metalness: 0 });
  const gold = new MeshStandardMaterial({ color: "#b08d45", roughness: 0.35, metalness: 0.72 });
  const shoe = new MeshStandardMaterial({ color: "#3c342c", roughness: 0.55, metalness: 0.08 });

  const torso = new Mesh(new CylinderGeometry(0.16, 0.18, 0.46, 16), coat);
  torso.position.y = 1.05;
  torso.castShadow = true;
  const collar = new Mesh(new CylinderGeometry(0.075, 0.09, 0.05, 12), gold);
  collar.position.y = 1.3;
  collar.castShadow = true;
  const head = new Mesh(new SphereGeometry(0.13, 18, 14), skin);
  head.position.y = 1.4;
  head.castShadow = true;
  const hairCap = new Mesh(new SphereGeometry(0.135, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), hair);
  hairCap.position.y = 1.42;
  hairCap.castShadow = true;

  const hip = 0.86;
  const shoulder = 1.24;
  const leftLeg = new Group();
  const rightLeg = new Group();
  leftLeg.position.set(-0.07, hip, 0);
  rightLeg.position.set(0.07, hip, 0);
  const leftThigh = limb(0.055, 0.048, 0.38, "#c4b5a4");
  const rightThigh = limb(0.055, 0.048, 0.38, "#c4b5a4");
  const leftShinPivot = new Group();
  const rightShinPivot = new Group();
  leftShinPivot.position.y = -0.38;
  rightShinPivot.position.y = -0.38;
  const leftShin = limb(0.045, 0.04, 0.36, "#c4b5a4");
  const rightShin = limb(0.045, 0.04, 0.36, "#c4b5a4");
  const leftShoe = new Mesh(new CylinderGeometry(0.045, 0.05, 0.06, 10), shoe);
  const rightShoe = leftShoe.clone();
  leftShoe.position.y = -0.38;
  rightShoe.position.y = -0.38;
  leftShinPivot.add(leftShin, leftShoe);
  rightShinPivot.add(rightShin, rightShoe);
  leftLeg.add(leftThigh, leftShinPivot);
  rightLeg.add(rightThigh, rightShinPivot);

  const leftArm = new Group();
  const rightArm = new Group();
  leftArm.position.set(-0.2, shoulder, 0);
  rightArm.position.set(0.2, shoulder, 0);
  leftArm.add(limb(0.04, 0.035, 0.42, "#f4efe6"));
  rightArm.add(limb(0.04, 0.035, 0.42, "#f4efe6"));

  root.add(torso, collar, head, hairCap, leftLeg, rightLeg, leftArm, rightArm);

  let phase = 0;
  const swing = reducedMotion ? 0.22 : 0.62;

  return {
    root,
    update(moving, delta) {
      const pace = reducedMotion ? 4.2 : 7.4;
      phase += (moving ? pace : 6) * delta;
      const stride = moving ? Math.sin(phase) : 0;
      leftLeg.rotation.x = stride * swing;
      rightLeg.rotation.x = -stride * swing;
      const knee = (value: number) => Math.max(0, -value) * (reducedMotion ? 0.25 : 0.7);
      leftShinPivot.rotation.x = knee(stride);
      rightShinPivot.rotation.x = knee(-stride);
      leftArm.rotation.x = -stride * swing * 0.7;
      rightArm.rotation.x = stride * swing * 0.7;
      torso.position.y = 1.05 + (moving && !reducedMotion ? Math.abs(Math.cos(phase)) * 0.02 : 0);
    },
  };
}
