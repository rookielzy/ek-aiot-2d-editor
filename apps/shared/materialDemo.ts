import {
  CanvasSizeMode,
  ConnectionPortRole,
  EditorSchemaVersion,
  inspectSvg,
  MaterialCategory,
  type BindingValues,
  type CanvasPurpose,
  type EditorDocument,
  type FrameAsset,
  type MaterialItem,
  type NodeInstance,
  type ScenarioFrame,
  type ScenarioInput,
  type SimulationScenario,
  type SvgPart,
} from "@ek-aiot/2d-editor-core";
import type { DemoFrame, DemoLocale } from "./demoControls";
import { createDataBinding, createDemoDataConnection, createVisual } from "./sampleDocument";

export const MATERIAL_DEMO_CONNECTION_ID = "material";
export const MATERIAL_DEMO_SCENARIO_NAME = "自定义物料工况";

export const MATERIAL_TYPES = {
  flatSvgPump: "custom_flat_svg_pump",
  hostDeclaredPump: "host_declared_pump",
  fanCover: "custom_fan_cover",
  fanBase: "custom_fan_base",
  fanBlade: "custom_fan_blade",
  fanFront: "custom_fan_front",
  tankShell: "custom_tank_shell",
  tankBase: "custom_tank_base",
  tankBaffle: "custom_tank_baffle",
  tankFront: "custom_tank_front",
  frame1: "custom_frame_1",
  frame2: "custom_frame_2",
  frame3: "custom_frame_3",
  spriteSheet: "custom_sprite_sheet",
  singleBitmap: "custom_single_bitmap",
} as const;

/**
 * Resources dropped when simulating missing assets (Q34, Q39):
 * - `custom_fan_blade`: layered bitmap fan falls back to static cover with `.bitmap-warning`
 * - `custom_frame_2`: frame sequence fails at frame 2 and falls back to static frame 1 cover
 * - `custom_tank_front`: masked vessel falls back to static tank shell while keeping SVG path clip
 */
export const MISSING_RESOURCE_SIMULATION_TYPES: readonly string[] = [
  MATERIAL_TYPES.fanBlade,
  MATERIAL_TYPES.frame2,
  MATERIAL_TYPES.tankFront,
];

/**
 * Ungrouped flat SVG pump artwork (Q33, Q35):
 * Zero `<g>` groups and zero `id` attributes so authors start from flat geometry paths:
 * - [0] Housing & flange (static rear)
 * - [1] Blade pair A (rotating)
 * - [2] Bearing hub cap (static middle cover interleaved between blade pairs)
 * - [3] Blade pair B (rotating)
 * - [4] Front protective ring (static foreground cover)
 */
export const FLAT_SVG_PUMP_SOURCE = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" width="160" height="120">',
  '<rect x="14" y="20" width="132" height="80" rx="18" fill="#1e293b" stroke="#64748b" stroke-width="3"/>',
  '<path d="M74 28 L86 60 L74 92 L62 60 Z" fill="#38bdf8"/>',
  '<circle cx="74" cy="60" r="14" fill="#0f172a" stroke="#94a3b8" stroke-width="2"/>',
  '<path d="M42 60 L74 48 L106 60 L74 72 Z" fill="#0ea5e9"/>',
  '<circle cx="74" cy="60" r="34" fill="none" stroke="#cbd5e1" stroke-width="4"/>',
  "</svg>",
].join("");

/** Grouped SVG sample with `#rotor` candidate for Q33 candidate confirmation and isolation. */
export const GROUPED_SVG_FAN_SOURCE = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">',
  '<rect x="8" y="8" width="104" height="104" rx="20" fill="#0f172a" stroke="#475569" stroke-width="3"/>',
  '<g id="rotor">',
  '<path d="M60 22 L68 60 L60 98 L52 60 Z" fill="#22d3ee"/>',
  '<path d="M22 60 L60 52 L98 60 L60 68 Z" fill="#06b6d4"/>',
  "</g>",
  '<circle cx="60" cy="60" r="10" fill="#e2e8f0"/>',
  "</svg>",
].join("");

/** Unsafe SVG sample rejected by `inspectSvg` (Q33 / Q62). */
export const UNSAFE_SVG_SAMPLE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="80" height="80"><script>alert(1)</script><rect width="80" height="80"/></svg>';

const HOST_DECLARED_PUMP_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 120" width="140" height="120">',
  '<rect x="10" y="18" width="120" height="84" rx="16" fill="#172554" stroke="#60a5fa" stroke-width="3"/>',
  '<circle cx="70" cy="60" r="30" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>',
  '<rect x="122" y="48" width="14" height="24" rx="4" fill="#60a5fa"/>',
  "</svg>",
].join("");

function canonicalSvgDataUrl(source: string): string {
  return inspectSvg(source).preview;
}

const FAN_COVER_SVG = canonicalSvgDataUrl(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">',
    '<rect x="6" y="6" width="108" height="108" rx="18" fill="#1e293b" stroke="#64748b" stroke-width="3"/>',
    '<circle cx="60" cy="60" r="42" fill="#0f172a"/>',
    '<path d="M60 22 L68 60 L60 98 L52 60 Z" fill="#38bdf8"/>',
    '<path d="M22 60 L60 52 L98 60 L60 68 Z" fill="#38bdf8"/>',
    '<circle cx="60" cy="60" r="14" fill="#cbd5e1"/>',
    "</svg>",
  ].join(""),
);

const FAN_BASE_SVG = canonicalSvgDataUrl(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">',
    '<rect x="6" y="6" width="108" height="108" rx="18" fill="#1e293b" stroke="#64748b" stroke-width="3"/>',
    '<circle cx="60" cy="60" r="42" fill="#0f172a"/>',
    "</svg>",
  ].join(""),
);

const FAN_BLADE_SVG = canonicalSvgDataUrl(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">',
    '<path d="M60 18 L70 60 L60 102 L50 60 Z" fill="#22d3ee"/>',
    '<path d="M18 60 L60 50 L102 60 L60 70 Z" fill="#0284c7"/>',
    "</svg>",
  ].join(""),
);

const FAN_FRONT_SVG = canonicalSvgDataUrl(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">',
    '<circle cx="60" cy="60" r="42" fill="none" stroke="#94a3b8" stroke-width="4"/>',
    '<line x1="18" y1="60" x2="102" y2="60" stroke="#94a3b8" stroke-width="3"/>',
    '<line x1="60" y1="18" x2="60" y2="102" stroke="#94a3b8" stroke-width="3"/>',
    '<circle cx="60" cy="60" r="13" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>',
    "</svg>",
  ].join(""),
);

const TANK_SHELL_SVG = canonicalSvgDataUrl(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 140" width="120" height="140">',
    '<path d="M26 16 H94 L110 116 Q60 136 10 116 Z" fill="#f1f5f9" stroke="#334155" stroke-width="4"/>',
    '<rect x="44" y="6" width="32" height="12" rx="4" fill="#475569"/>',
    "</svg>",
  ].join(""),
);

const TANK_BASE_SVG = canonicalSvgDataUrl(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 140" width="120" height="140">',
    '<path d="M26 16 H94 L110 116 Q60 136 10 116 Z" fill="#e2e8f0" stroke="#475569" stroke-width="3"/>',
    "</svg>",
  ].join(""),
);

const TANK_BAFFLE_SVG = canonicalSvgDataUrl(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 140" width="120" height="140">',
    '<rect x="56" y="28" width="8" height="84" rx="4" fill="#94a3b8" opacity="0.45"/>',
    "</svg>",
  ].join(""),
);

const TANK_FRONT_SVG = canonicalSvgDataUrl(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 140" width="120" height="140">',
    '<path d="M26 16 H94 L110 116 Q60 136 10 116 Z" fill="none" stroke="#1e293b" stroke-width="5"/>',
    '<rect x="44" y="6" width="32" height="12" rx="4" fill="#334155"/>',
    "</svg>",
  ].join(""),
);

const FRAME_1_SVG = canonicalSvgDataUrl(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80" width="100" height="80">',
    '<rect x="4" y="4" width="92" height="72" rx="12" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>',
    '<circle cx="28" cy="40" r="12" fill="#22c55e"/>',
    '<circle cx="50" cy="40" r="10" fill="#334155"/>',
    '<circle cx="72" cy="40" r="10" fill="#334155"/>',
    "</svg>",
  ].join(""),
);

const FRAME_2_SVG = canonicalSvgDataUrl(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80" width="100" height="80">',
    '<rect x="4" y="4" width="92" height="72" rx="12" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>',
    '<circle cx="28" cy="40" r="10" fill="#334155"/>',
    '<circle cx="50" cy="40" r="12" fill="#eab308"/>',
    '<circle cx="72" cy="40" r="10" fill="#334155"/>',
    "</svg>",
  ].join(""),
);

const FRAME_3_SVG = canonicalSvgDataUrl(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80" width="100" height="80">',
    '<rect x="4" y="4" width="92" height="72" rx="12" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>',
    '<circle cx="28" cy="40" r="10" fill="#334155"/>',
    '<circle cx="50" cy="40" r="10" fill="#334155"/>',
    '<circle cx="72" cy="40" r="12" fill="#ef4444"/>',
    "</svg>",
  ].join(""),
);

const SPRITE_SHEET_SVG = canonicalSvgDataUrl(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 80" width="200" height="80">',
    '<rect x="4" y="4" width="92" height="72" rx="10" fill="#172554" stroke="#60a5fa" stroke-width="3"/>',
    '<path d="M26 40 H74" stroke="#38bdf8" stroke-width="8" stroke-linecap="round"/>',
    '<rect x="104" y="4" width="92" height="72" rx="10" fill="#172554" stroke="#34d399" stroke-width="3"/>',
    '<path d="M150 18 V62" stroke="#34d399" stroke-width="8" stroke-linecap="round"/>',
    "</svg>",
  ].join(""),
);

const SINGLE_BITMAP_SVG = canonicalSvgDataUrl(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80" width="100" height="80">',
    '<rect x="6" y="8" width="88" height="64" rx="12" fill="#1e293b" stroke="#94a3b8" stroke-width="3"/>',
    '<circle cx="50" cy="40" r="18" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>',
    '<circle cx="50" cy="40" r="6" fill="#38bdf8"/>',
    "</svg>",
  ].join(""),
);

function createImageMaterial(
  type: string,
  name: string,
  width: number,
  height: number,
  src: string,
): MaterialItem {
  return {
    type,
    name,
    category: MaterialCategory.HVAC,
    thumbnail: src,
    defaultVisual: {
      renderType: "image",
      width,
      height,
      src,
    },
  };
}

export function createFlatSvgDefaultPart(): SvgPart {
  const draft = inspectSvg(FLAT_SVG_PUMP_SOURCE);
  const defined = draft.define([1, 3], "涡轮叶轮");
  return {
    ...defined,
    partId: "flat-svg-impeller",
    version: "1",
    pivotX: 46,
    pivotY: 50,
    rpm: 40,
    direction: "clockwise",
    propertyId: "run",
    effect: "rotation",
    initial: "stopped",
  };
}

/**
 * Self-contained custom material catalog used by the Custom Material Authoring Demo (#79).
 * Every resource is a canonical allowlisted SVG data URL so offline project package export
 * and reopen work identically in Vue, React, and headless tests without external hosts.
 */
export function createMaterialDemoMaterials(): MaterialItem[] {
  const flatSvgBase = inspectSvg(FLAT_SVG_PUMP_SOURCE).confirm("平铺 SVG 涡轮泵");
  const flatSvgMaterial: MaterialItem = {
    ...flatSvgBase,
    type: MATERIAL_TYPES.flatSvgPump,
    category: MaterialCategory.HVAC,
    connectionPorts: [
      {
        id: "outlet",
        name: "出口",
        role: ConnectionPortRole.OUTLET,
        category: "process-piping",
        medium: "water",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ],
  };

  const hostPumpSrc = canonicalSvgDataUrl(HOST_DECLARED_PUMP_SVG);
  const hostDeclaredMaterial: MaterialItem = {
    type: MATERIAL_TYPES.hostDeclaredPump,
    name: "宿主声明泵",
    category: MaterialCategory.HVAC,
    thumbnail: hostPumpSrc,
    defaultVisual: {
      renderType: "svg",
      width: 140,
      height: 120,
      src: hostPumpSrc,
    },
    impeller: {
      partId: "host-impeller",
      version: "1",
      pivotX: 50,
      pivotY: 50,
      radius: 40,
      rpm: 40,
      direction: "clockwise",
    },
  };

  return [
    flatSvgMaterial,
    hostDeclaredMaterial,
    createImageMaterial(MATERIAL_TYPES.fanCover, "分层风机封面", 120, 120, FAN_COVER_SVG),
    createImageMaterial(MATERIAL_TYPES.fanBase, "分层风机底图", 120, 120, FAN_BASE_SVG),
    createImageMaterial(MATERIAL_TYPES.fanBlade, "分层风机叶片", 120, 120, FAN_BLADE_SVG),
    createImageMaterial(MATERIAL_TYPES.fanFront, "分层风机前盖", 120, 120, FAN_FRONT_SVG),
    createImageMaterial(MATERIAL_TYPES.tankShell, "异形反应釜封面", 120, 140, TANK_SHELL_SVG),
    createImageMaterial(MATERIAL_TYPES.tankBase, "异形反应釜底图", 120, 140, TANK_BASE_SVG),
    createImageMaterial(MATERIAL_TYPES.tankBaffle, "异形反应釜挡板", 120, 140, TANK_BAFFLE_SVG),
    createImageMaterial(MATERIAL_TYPES.tankFront, "异形反应釜前盖", 120, 140, TANK_FRONT_SVG),
    createImageMaterial(MATERIAL_TYPES.frame1, "序列帧 1 · 启停绿", 100, 80, FRAME_1_SVG),
    createImageMaterial(MATERIAL_TYPES.frame2, "序列帧 2 · 切换黄", 100, 80, FRAME_2_SVG),
    createImageMaterial(MATERIAL_TYPES.frame3, "序列帧 3 · 满载红", 100, 80, FRAME_3_SVG),
    createImageMaterial(MATERIAL_TYPES.spriteSheet, "双格精灵图", 200, 80, SPRITE_SHEET_SVG),
    createImageMaterial(MATERIAL_TYPES.singleBitmap, "单图设备封面", 100, 80, SINGLE_BITMAP_SVG),
  ];
}

interface MaterialDemoFrameSpec {
  readonly at: number;
  readonly zh: string;
  readonly en: string;
  readonly run: number | null;
  readonly rpm: number | null;
  readonly level: number | null;
}

const MATERIAL_DEMO_FRAME_TABLE = {
  standby: {
    at: 0,
    zh: "待机 · 低液位 (17 / 20%)",
    en: "Standby · Low level (17 / 20%)",
    run: 17,
    rpm: 0,
    level: 20,
  },
  running: {
    at: 500,
    zh: "运行 · 额定转速与中液位 (42 / 60%)",
    en: "Running · Rated speed & mid level (42 / 60%)",
    run: 42,
    rpm: 40,
    level: 60,
  },
  overload: {
    at: 1000,
    zh: "满载 · 高转速与高液位 (42 / 88%)",
    en: "Full load · High speed & high level (42 / 88%)",
    run: 42,
    rpm: 60,
    level: 88,
  },
  offline: {
    at: 1500,
    zh: "离线停机 (17 / 15%)",
    en: "Offline stopped (17 / 15%)",
    run: 17,
    rpm: 0,
    level: 15,
  },
  disconnected: {
    at: 2000,
    zh: "断数 · 信号缺失 (null)",
    en: "Disconnected · Missing telemetry (null)",
    run: null,
    rpm: null,
    level: null,
  },
} as const satisfies Record<string, MaterialDemoFrameSpec>;

export type MaterialDemoFrameKey = keyof typeof MATERIAL_DEMO_FRAME_TABLE;

const MATERIAL_DEMO_SIGNAL_SPECS = [
  { deviceId: "builtin-pump", propertyId: "run", field: "run" },
  { deviceId: "builtin-pump", propertyId: "rpm", field: "rpm" },
  { deviceId: "host-pump", propertyId: "run", field: "run" },
  { deviceId: "host-pump", propertyId: "rpm", field: "rpm" },
  { deviceId: "svg-pump", propertyId: "run", field: "run" },
  { deviceId: "svg-pump", propertyId: "rpm", field: "rpm" },
  { deviceId: "bitmap-fan", propertyId: "run", field: "run" },
  { deviceId: "bitmap-fan", propertyId: "rpm", field: "rpm" },
  { deviceId: "masked-vessel", propertyId: "level", field: "level" },
  { deviceId: "bitmap-single", propertyId: "run", field: "run" },
] as const satisfies readonly {
  readonly deviceId: string;
  readonly propertyId: string;
  readonly field: "run" | "rpm" | "level";
}[];

function toMaterialBindingValues(spec: MaterialDemoFrameSpec): BindingValues {
  const values: BindingValues = {};
  for (const { deviceId, propertyId, field } of MATERIAL_DEMO_SIGNAL_SPECS) {
    values[`${deviceId}:${propertyId}`] = spec[field];
  }
  return values;
}

export const materialDemoFrames: Record<MaterialDemoFrameKey, DemoFrame> = {
  standby: {
    zh: MATERIAL_DEMO_FRAME_TABLE.standby.zh,
    en: MATERIAL_DEMO_FRAME_TABLE.standby.en,
    values: toMaterialBindingValues(MATERIAL_DEMO_FRAME_TABLE.standby),
  },
  running: {
    zh: MATERIAL_DEMO_FRAME_TABLE.running.zh,
    en: MATERIAL_DEMO_FRAME_TABLE.running.en,
    values: toMaterialBindingValues(MATERIAL_DEMO_FRAME_TABLE.running),
  },
  overload: {
    zh: MATERIAL_DEMO_FRAME_TABLE.overload.zh,
    en: MATERIAL_DEMO_FRAME_TABLE.overload.en,
    values: toMaterialBindingValues(MATERIAL_DEMO_FRAME_TABLE.overload),
  },
  offline: {
    zh: MATERIAL_DEMO_FRAME_TABLE.offline.zh,
    en: MATERIAL_DEMO_FRAME_TABLE.offline.en,
    values: toMaterialBindingValues(MATERIAL_DEMO_FRAME_TABLE.offline),
  },
  disconnected: {
    zh: MATERIAL_DEMO_FRAME_TABLE.disconnected.zh,
    en: MATERIAL_DEMO_FRAME_TABLE.disconnected.en,
    values: toMaterialBindingValues(MATERIAL_DEMO_FRAME_TABLE.disconnected),
  },
};

export function formatMaterialDemoSummary(values: BindingValues, locale: DemoLocale): string {
  const run = values["svg-pump:run"];
  const level = values["masked-vessel:level"];
  const runLabel =
    run === 42
      ? locale === "en-US"
        ? "Running (42)"
        : "运行 (42)"
      : run === 17
        ? locale === "en-US"
          ? "Offline (17)"
          : "离线 (17)"
        : locale === "en-US"
          ? "Unknown"
          : "未知";
  const levelLabel = typeof level === "number" ? `${level}%` : "—";
  return locale === "en-US"
    ? `Rotor ${runLabel} · Vessel ${levelLabel}`
    : `叶轮 ${runLabel} · 异形釜液位 ${levelLabel}`;
}

function toScenarioInputs(
  connectionId: string,
  spec: MaterialDemoFrameSpec,
): readonly ScenarioInput[] {
  return MATERIAL_DEMO_SIGNAL_SPECS.map(({ deviceId, propertyId, field }) => {
    const value = spec[field];
    return {
      connectionId,
      deviceId,
      propertyId,
      kind: value === null ? "empty" : "number",
      value,
    };
  });
}

export function createMaterialDemoScenario(): SimulationScenario {
  const ordered: readonly MaterialDemoFrameSpec[] = [
    MATERIAL_DEMO_FRAME_TABLE.standby,
    MATERIAL_DEMO_FRAME_TABLE.running,
    MATERIAL_DEMO_FRAME_TABLE.overload,
    MATERIAL_DEMO_FRAME_TABLE.offline,
  ];
  const frames: ScenarioFrame[] = ordered.map((spec) => ({
    at: spec.at,
    inputs: [...toScenarioInputs(MATERIAL_DEMO_CONNECTION_ID, spec)],
  }));
  return {
    name: MATERIAL_DEMO_SCENARIO_NAME,
    frames,
  };
}

function createTitleNode(
  id: string,
  text: string,
  x: number,
  y: number,
  zIndex: number,
): NodeInstance {
  return {
    id,
    type: "text_single",
    name: text,
    visual: createVisual({
      x,
      y,
      width: 240,
      height: 24,
      zIndex,
      fill: "#0f172a",
      stroke: "#0f172a",
      strokeWidth: 0,
    }),
    businessData: { dataBindings: [] },
  };
}

export const DEFAULT_VESSEL_MASK_PATH = "M22 12 H78 L92 84 Q50 98 8 84 Z";

export const DEFAULT_SEQUENCE_FRAME_ASSET: FrameAsset = {
  types: [MATERIAL_TYPES.frame1, MATERIAL_TYPES.frame2, MATERIAL_TYPES.frame3],
  fps: 2,
  start: 0,
  end: 2,
  cycles: 0,
  direction: "forward",
  stop: "hold",
};

export const DEFAULT_SPRITE_FRAME_ASSET: FrameAsset = {
  types: [MATERIAL_TYPES.spriteSheet],
  grid: { columns: 2, rows: 1 },
  fps: 2,
  start: 0,
  end: 1,
  cycles: 0,
  direction: "forward",
  stop: "hold",
};

export function createMaterialDemoDocument(purpose: CanvasPurpose = "process"): EditorDocument {
  const connection = {
    ...createDemoDataConnection(),
    id: MATERIAL_DEMO_CONNECTION_ID,
    name: "自定义物料演示数据源",
  };
  const svgPart = createFlatSvgDefaultPart();

  const builtinPump: NodeInstance = {
    id: "builtin-pump",
    type: "pump",
    name: "官方水泵 P-01",
    visual: createVisual({
      x: 50,
      y: 72,
      width: 150,
      height: 150,
      zIndex: 1,
      fill: "#e2e8f0",
      stroke: "#334155",
    }),
    businessData: {
      dataBindings: [
        createDataBinding({
          id: "builtin-pump-rpm",
          propertyId: "rpm",
          propertyName: "转速",
          x: 0,
          y: -24,
          unit: "rpm",
          precision: 0,
        }),
      ],
    },
    motion: {
      rotation: {
        enabled: true,
        rpm: 40,
        direction: "clockwise",
        pivotX: 18.75,
        pivotY: 63.75,
        target: { kind: "impeller", partId: "impeller", version: "1" },
        feedback: { propertyId: "run", running: 42, offline: 17 },
      },
    },
  };

  const hostPump: NodeInstance = {
    id: "host-pump",
    type: MATERIAL_TYPES.hostDeclaredPump,
    name: "宿主声明泵 P-02",
    visual: createVisual({
      x: 240,
      y: 86,
      width: 140,
      height: 120,
      zIndex: 2,
      fill: "#e2e8f0",
      stroke: "#334155",
    }),
    businessData: {
      dataBindings: [
        createDataBinding({
          id: "host-pump-rpm",
          propertyId: "rpm",
          propertyName: "转速",
          x: 0,
          y: -24,
          unit: "rpm",
          precision: 0,
        }),
      ],
    },
    motion: {
      rotation: {
        enabled: true,
        rpm: 40,
        direction: "clockwise",
        pivotX: 50,
        pivotY: 50,
        target: { kind: "impeller", partId: "host-impeller", version: "1" },
        feedback: { propertyId: "run", running: 42, offline: 17 },
      },
    },
  };

  const svgPump: NodeInstance = {
    id: "svg-pump",
    type: MATERIAL_TYPES.flatSvgPump,
    name: "平铺 SVG 涡轮泵 P-03",
    visual: createVisual({
      x: 420,
      y: 86,
      width: 160,
      height: 120,
      zIndex: 3,
      fill: "#e2e8f0",
      stroke: "#334155",
    }),
    svgPart,
    connectionPorts: [
      {
        id: "outlet",
        name: "出口",
        role: ConnectionPortRole.OUTLET,
        category: "process-piping",
        medium: "water",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ],
    businessData: {
      dataBindings: [
        createDataBinding({
          id: "svg-pump-rpm",
          propertyId: "rpm",
          propertyName: "转速",
          x: 0,
          y: -24,
          unit: "rpm",
          precision: 0,
        }),
      ],
    },
    motion: {
      rotation: {
        enabled: true,
        rpm: 40,
        direction: "clockwise",
        pivotX: svgPart.pivotX,
        pivotY: svgPart.pivotY,
        target: { kind: "impeller", partId: svgPart.partId, version: svgPart.version },
        feedback: { propertyId: "run", running: 42, offline: 17 },
      },
    },
  };

  const bitmapFan: NodeInstance = {
    id: "bitmap-fan",
    type: MATERIAL_TYPES.fanCover,
    name: "分层位图风机 F-01",
    visual: createVisual({
      x: 630,
      y: 86,
      width: 120,
      height: 120,
      zIndex: 4,
      fill: "#e2e8f0",
      stroke: "#334155",
    }),
    bitmapLayers: [
      { role: "base", type: MATERIAL_TYPES.fanBase, opacity: 1, visible: true },
      { role: "blade", type: MATERIAL_TYPES.fanBlade, opacity: 1, visible: true },
      { role: "cover", type: MATERIAL_TYPES.fanFront, opacity: 1, visible: true },
    ],
    businessData: {
      dataBindings: [
        createDataBinding({
          id: "bitmap-fan-rpm",
          propertyId: "rpm",
          propertyName: "转速",
          x: 0,
          y: -24,
          unit: "rpm",
          precision: 0,
        }),
      ],
    },
    motion: {
      rotation: {
        enabled: true,
        rpm: 40,
        direction: "clockwise",
        pivotX: 50,
        pivotY: 50,
        target: { kind: "impeller", partId: "bitmap-blade", version: "1" },
        feedback: { propertyId: "run", running: 42, offline: 17 },
      },
    },
  };

  const maskedVessel: NodeInstance = {
    id: "masked-vessel",
    type: MATERIAL_TYPES.tankShell,
    name: "异形遮罩反应釜 V-01",
    visual: createVisual({
      x: 810,
      y: 76,
      width: 120,
      height: 140,
      zIndex: 5,
      fill: "#e2e8f0",
      stroke: "#334155",
    }),
    bitmapLayers: [
      { role: "base", type: MATERIAL_TYPES.tankBase, opacity: 1, visible: true },
      { role: "blade", type: MATERIAL_TYPES.tankBaffle, opacity: 0.7, visible: true },
      { role: "cover", type: MATERIAL_TYPES.tankFront, opacity: 1, visible: true },
    ],
    businessData: {
      dataBindings: [
        createDataBinding({
          id: "masked-vessel-level",
          propertyId: "level",
          propertyName: "液位",
          x: 0,
          y: -24,
          unit: "%",
          precision: 0,
        }),
      ],
    },
    motion: {
      rangeFill: {
        kind: "level",
        enabled: true,
        propertyId: "level",
        unit: "%",
        min: 0,
        max: 100,
        amplitude: 3,
        speed: 1,
        parts: {
          wave: { kind: "path", data: DEFAULT_VESSEL_MASK_PATH },
        },
      },
    },
  };

  const frameSequence: NodeInstance = {
    id: "frame-sequence",
    type: MATERIAL_TYPES.frame1,
    name: "三帧状态序列指示器 S-01",
    visual: createVisual({
      x: 110,
      y: 340,
      width: 120,
      height: 96,
      zIndex: 6,
      fill: "#e2e8f0",
      stroke: "#334155",
    }),
    frameAsset: { ...DEFAULT_SEQUENCE_FRAME_ASSET, types: [...DEFAULT_SEQUENCE_FRAME_ASSET.types] },
    businessData: { dataBindings: [] },
  };

  const frameSprite: NodeInstance = {
    id: "frame-sprite",
    type: MATERIAL_TYPES.spriteSheet,
    name: "双格精灵图状态阀 S-02",
    visual: createVisual({
      x: 340,
      y: 340,
      width: 120,
      height: 96,
      zIndex: 7,
      fill: "#e2e8f0",
      stroke: "#334155",
    }),
    frameAsset: {
      ...DEFAULT_SPRITE_FRAME_ASSET,
      types: [...DEFAULT_SPRITE_FRAME_ASSET.types],
      grid: { ...DEFAULT_SPRITE_FRAME_ASSET.grid! },
    },
    businessData: { dataBindings: [] },
  };

  const bitmapSingle: NodeInstance = {
    id: "bitmap-single",
    type: MATERIAL_TYPES.singleBitmap,
    name: "单图叠加与静态封面 B-01",
    visual: createVisual({
      x: 570,
      y: 340,
      width: 120,
      height: 96,
      zIndex: 8,
      fill: "#e2e8f0",
      stroke: "#334155",
    }),
    businessData: { dataBindings: [] },
    motion: {
      rotation: {
        enabled: true,
        rpm: 30,
        direction: "clockwise",
        pivotX: 50,
        pivotY: 50,
        target: { kind: "marker" },
        feedback: { propertyId: "run", running: 42, offline: 17 },
      },
      transform: {
        kind: "breathe",
        enabled: true,
        target: "body",
        periodMs: 1200,
        alternate: true,
      },
    },
  };

  const titleRow1 = createTitleNode(
    "title-parts",
    "部件动效：官方 / 宿主声明 / 平铺 SVG 路径组合 / 分层前盖 / 异形遮罩",
    50,
    24,
    20,
  );
  const titleRow2 = createTitleNode(
    "title-frames",
    "位图序列与静态化：三帧序列 / 双格精灵图 / 单图叠加与静态封面",
    110,
    294,
    21,
  );

  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    dataSources: {
      connections: { [MATERIAL_DEMO_CONNECTION_ID]: connection },
      bindings: {
        "builtin-pump": {
          nodeId: "builtin-pump",
          connectionId: MATERIAL_DEMO_CONNECTION_ID,
          deviceId: "builtin-pump",
        },
        "host-pump": {
          nodeId: "host-pump",
          connectionId: MATERIAL_DEMO_CONNECTION_ID,
          deviceId: "host-pump",
        },
        "svg-pump": {
          nodeId: "svg-pump",
          connectionId: MATERIAL_DEMO_CONNECTION_ID,
          deviceId: "svg-pump",
        },
        "bitmap-fan": {
          nodeId: "bitmap-fan",
          connectionId: MATERIAL_DEMO_CONNECTION_ID,
          deviceId: "bitmap-fan",
        },
        "masked-vessel": {
          nodeId: "masked-vessel",
          connectionId: MATERIAL_DEMO_CONNECTION_ID,
          deviceId: "masked-vessel",
        },
        "bitmap-single": {
          nodeId: "bitmap-single",
          connectionId: MATERIAL_DEMO_CONNECTION_ID,
          deviceId: "bitmap-single",
        },
      },
    },
    canvas: {
      sizeMode: CanvasSizeMode.FIXED,
      fixedSize: { width: 1020, height: 500 },
      backgroundColor: "#f8fafc",
      grid: { enabled: false, size: 20, color: "#cbd5e1", opacity: 1, strokeWidth: 1 },
      motion: {
        purpose,
        scenarios: [createMaterialDemoScenario()],
      },
    },
    nodes: [
      builtinPump,
      hostPump,
      svgPump,
      bitmapFan,
      maskedVessel,
      frameSequence,
      frameSprite,
      bitmapSingle,
      titleRow1,
      titleRow2,
    ],
  };
}
