import { MaterialCategory, type MaterialItem } from "@ek-aiot/2d-editor-core";

export type DemoMaterialPreset = "builtin-only" | "host-hvac" | "host-sensors";

export const DEMO_MATERIAL_PRESETS: readonly DemoMaterialPreset[] = [
  "builtin-only",
  "host-hvac",
  "host-sensors",
];

function createSvgDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const pumpSvg = createSvgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 132">
    <rect width="180" height="132" rx="18" fill="#f8fafc"/>
    <path d="M16 66h32M132 66h32" stroke="#334155" stroke-width="12" stroke-linecap="round"/>
    <rect x="45" y="38" width="78" height="56" rx="16" fill="#14532d"/>
    <circle cx="84" cy="66" r="22" fill="#22c55e"/>
    <circle cx="84" cy="66" r="9" fill="#dcfce7"/>
    <rect x="122" y="50" width="28" height="32" rx="10" fill="#0369a1"/>
    <path d="M58 29c15-12 38-12 53 0" fill="none" stroke="#0ea5e9" stroke-width="7" stroke-linecap="round"/>
  </svg>
`);

const sensorSvg = createSvgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <rect width="120" height="120" rx="16" fill="#f8fafc"/>
    <circle cx="60" cy="52" r="28" fill="#4f46e5"/>
    <circle cx="60" cy="52" r="13" fill="#eef2ff"/>
    <rect x="50" y="78" width="20" height="20" rx="7" fill="#475569"/>
    <path d="M32 26l-12-12M88 26l12-12M30 52H14M90 52h16" stroke="#64748b" stroke-width="6" stroke-linecap="round"/>
  </svg>
`);

const hostMaterials: readonly MaterialItem[] = [
  {
    type: "react_pump",
    name: "React Pump",
    category: MaterialCategory.HVAC,
    thumbnail: pumpSvg,
    defaultVisual: {
      width: 180,
      height: 132,
      renderType: "svg",
      src: pumpSvg,
    },
  },
  {
    type: "react_sensor",
    name: "React Sensor",
    category: MaterialCategory.SENSOR,
    thumbnail: sensorSvg,
    defaultVisual: {
      width: 120,
      height: 120,
      renderType: "svg",
      src: sensorSvg,
    },
  },
];

function cloneMaterial(material: MaterialItem): MaterialItem {
  return {
    type: material.type,
    name: material.name,
    category: material.category,
    thumbnail: material.thumbnail,
    defaultVisual: {
      width: material.defaultVisual.width,
      height: material.defaultVisual.height,
      renderType: material.defaultVisual.renderType,
      src: material.defaultVisual.src,
    },
  };
}

export function createDemoMaterials(preset: DemoMaterialPreset): MaterialItem[] {
  if (preset === "builtin-only") return [];
  if (preset === "host-sensors") return [cloneMaterial(hostMaterials[1]!)];
  return hostMaterials.map((material) => cloneMaterial(material));
}
