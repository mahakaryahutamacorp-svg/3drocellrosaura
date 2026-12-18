import {
  Color,
  FrontSide,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Texture,
} from "three";
import catalogJson from "./material-catalog.json";

export interface MaterialEntry {
  source: "reception" | "consult" | "treatment";
  material: string;
  color: [number, number, number];
  opacity: number;
  metalness: number;
  roughness: number;
  map: "marble" | null;
}

export interface MaterialCatalog {
  model: string;
  marbleTexture: string;
  anchors: string[];
  meshes: Record<string, MaterialEntry>;
}

export const catalog = catalogJson as unknown as MaterialCatalog;

const NEUTRAL = new Color().setRGB(0.75, 0.73, 0.7);

/**
 * Keeps each hue. Spreads the very light end so ivory walls, the floor, and
 * the logo panel do not collapse into the same white after lighting.
 */
function presentColor(red: number, green: number, blue: number): [number, number, number] {
  const peak = Math.max(red, green, blue);
  if (peak <= 0.7) {
    return [red, green, blue];
  }
  const shapedPeak = 0.64 + ((peak - 0.7) / 0.3) * 0.2;
  const scale = shapedPeak / peak;
  return [red * scale, green * scale, blue * scale];
}

/**
 * Copies authored PBR values onto the latest scene by node name.
 * The source marble factor is 1/255, which would hide the vein texture, so the
 * texture is applied at full strength. Mesh geometry is left untouched.
 */
export function applyCatalog(
  root: Object3D,
  marble: Texture | null,
  unmatched: string[],
): void {
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) {
      return;
    }

    if (mesh.name.startsWith("anchor_")) {
      mesh.visible = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      return;
    }

    const entry = catalog.meshes[mesh.name];
    const material = new MeshStandardMaterial({
      side: FrontSide,
      metalness: 0,
      roughness: 0.62,
      transparent: false,
      opacity: 1,
      depthWrite: true,
    });

    if (!entry) {
      unmatched.push(mesh.name || "(tanpa nama)");
      material.color.copy(NEUTRAL);
    } else if (entry.map === "marble") {
      material.color.setRGB(1, 1, 1);
      material.metalness = entry.metalness;
      material.roughness = Math.max(entry.roughness, 0.5);
      if (marble) {
        material.map = marble;
      }
    } else {
      const [red, green, blue] = presentColor(...entry.color);
      material.color.setRGB(red, green, blue);
      material.metalness = entry.metalness;
      material.roughness = entry.roughness;
      if (entry.material === "led") {
        material.emissive.setRGB(red, green, blue);
        material.emissiveIntensity = 0.45;
      }
    }

    const finish = entry?.material ?? "";
    const metallicFinish = finish === "gold" || finish === "logo_gold" || finish === "trim" || finish === "label";
    material.envMapIntensity = metallicFinish ? 1 : 0.35;

    const previous = mesh.material;
    mesh.material = material;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (Array.isArray(previous)) {
      previous.forEach((item) => item.dispose());
    } else {
      previous.dispose();
    }
  });
}
