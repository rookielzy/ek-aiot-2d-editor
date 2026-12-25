import {
  DEFAULT_ROTATION_TIMING,
  type BindingValues,
  type EditorDocument,
  type MotionViewer,
  type NodeInstance,
  type ScenarioFrame,
  type SimulationScenario,
} from "@ek-aiot/2d-editor-core";
import type { DemoLocale } from "./demoControls";
import { createDemoDataConnection, createVisual } from "./sampleDocument";

export const BASIC_MOTION_SCENARIO_NAME = "基础动效展示墙工况";

export const BASIC_MOTION_ITEM_IDS = [
  "b01",
  "b02",
  "b03",
  "b04",
  "b05",
  "b06",
  "b07",
  "b08",
  "b09",
  "b10",
  "b11",
  "b12",
] as const;

export type BasicMotionItemId = (typeof BASIC_MOTION_ITEM_IDS)[number];

export interface LocalizedText {
  readonly zh: string;
  readonly en: string;
}

export interface BasicMotionItemSpec {
  readonly id: BasicMotionItemId;
  readonly code: string;
  readonly name: LocalizedText;
  readonly strongIntrusive: boolean;
  readonly target: LocalizedText;
  readonly parameters: LocalizedText;
  readonly stopBehavior: LocalizedText;
  readonly staticComparison: LocalizedText;
}

export const BASIC_MOTION_ITEMS: readonly BasicMotionItemSpec[] = [
  {
    id: "b01",
    code: "B01",
    name: { zh: "旋转", en: "Rotation" },
    strongIntrusive: false,
    target: { zh: "图形、独立风叶、部件", en: "Shapes, fans, motion parts" },
    parameters: {
      zh: "轴心 (50%, 50%)、顺/逆时针、转速 15 rpm、停止方式(归零)",
      en: "Pivot (50%, 50%), direction, 15 rpm, stop behavior (reset)",
    },
    stopBehavior: {
      zh: "停播或暂停后停止推进，可配置保持当前角或归零复位",
      en: "Halts on stop/pause; configurable hold or reset to 0°",
    },
    staticComparison: {
      zh: "静态对照块保持 0° 基准，标注示意旋转与方向箭头",
      en: "Static reference stays at 0° with direction & illustration cue",
    },
  },
  {
    id: "b02",
    code: "B02",
    name: { zh: "缩放", en: "Scale" },
    strongIntrusive: false,
    target: { zh: "主体、图标、部件", en: "Body, icons, motion parts" },
    parameters: {
      zh: "基准点 (50%, 50%)、等比 1.25×、周期 1200 ms、往复",
      en: "Pivot (50%, 50%), uniform 1.25×, 1200 ms period, alternate",
    },
    stopBehavior: {
      zh: "停播与减少动效停止缩放，退出试播回设计尺寸 1×1",
      en: "Stops scaling on stop/reduced motion; restores 1×1 design size",
    },
    staticComparison: {
      zh: "静态对照块维持基准尺寸，避免缩放遮挡读数",
      en: "Static reference keeps baseline size without obscuring labels",
    },
  },
  {
    id: "b03",
    code: "B03",
    name: { zh: "位移", en: "Move" },
    strongIntrusive: false,
    target: { zh: "主体、滑块、机械行程", en: "Body, sliders, mechanical stroke" },
    parameters: {
      zh: "相对位移 (0,0) → (28,0)、周期 1200 ms、往复",
      en: "Relative offset (0,0) → (28,0), 1200 ms period, alternate",
    },
    stopBehavior: {
      zh: "停播冻结或归位，不修改设计坐标与拓扑",
      en: "Freezes or resets on stop without altering design geometry",
    },
    staticComparison: {
      zh: "静态对照块停留在设计起点，呈现无偏移基准位置",
      en: "Static reference stays at origin coordinates for comparison",
    },
  },
  {
    id: "b04",
    code: "B04",
    name: { zh: "透明度", en: "Opacity" },
    strongIntrusive: false,
    target: { zh: "主体、整体、标记", en: "Body, whole node, badges" },
    parameters: {
      zh: "不透明度下限 0.35 / 上限 1.0、周期 1400 ms、往复",
      en: "Opacity range 0.35–1.0, 1400 ms period, alternate",
    },
    stopBehavior: {
      zh: "停播与减少动效停止渐隐，维持可读对比度",
      en: "Halts fading on stop/reduced motion while keeping contrast",
    },
    staticComparison: {
      zh: "静态对照块保持 1.0 不透明，与渐变帧形成清晰对比",
      en: "Static reference stays at opacity 1.0 for contrast reference",
    },
  },
  {
    id: "b05",
    code: "B05",
    name: { zh: "颜色", en: "Color" },
    strongIntrusive: false,
    target: { zh: "可着色图形、部件、文字", en: "Colorable shapes, parts, text" },
    parameters: {
      zh: "字段 level 区间 10–100、渐变色 #0284c7 → #f59e0b、描边宽 3、优先级 50",
      en: "Field level 10–100, gradient #0284c7 → #f59e0b, stroke 3, priority 50",
    },
    stopBehavior: {
      zh: "输入退出区间(如 0)或缺失时恢复设计填充与描边",
      en: "Restores base fill/stroke when input leaves range or is missing",
    },
    staticComparison: {
      zh: "静态模式保留着色与状态文字，不依赖动画即可判读",
      en: "Static mode retains color and label text without animation",
    },
  },
  {
    id: "b06",
    code: "B06",
    name: { zh: "发光", en: "Glow" },
    strongIntrusive: true,
    target: { zh: "主体、标记、描边", en: "Body, marker, outline" },
    parameters: {
      zh: "作用范围 body、颜色 #f59e0b、半径 12、强度 0.75、1 Hz、3 次",
      en: "Target body, color #f59e0b, radius 12, intensity 0.75, 1 Hz, 3 cycles",
    },
    stopBehavior: {
      zh: "播完移除光晕；停播/减少动效/多处同时启用时降级为固定边框",
      en: "Removes glow after cycles; falls back to fixed border on stop/reduced/stacking",
    },
    staticComparison: {
      zh: "静态对照固定橙色边框，强干扰效果不与其他强调自动叠加",
      en: "Static fixed amber border; never auto-stacks with other intrusive effects",
    },
  },
  {
    id: "b07",
    code: "B07",
    name: { zh: "闪烁", en: "Blink" },
    strongIntrusive: true,
    target: { zh: "局部标记或可变色部件", en: "Local marker or colorable part" },
    parameters: {
      zh: "显隐模式 visibility、颜色 #ef4444、频率 1 Hz (上限 2 Hz)、3 次",
      en: "Visibility mode, color #ef4444, 1 Hz (capped ≤ 2 Hz), 3 cycles",
    },
    stopBehavior: {
      zh: "停播或减少动效立即恢复可见；播完清除；禁止与其他强调叠加",
      en: "Restores visibility immediately on stop/reduced motion; never auto-stacks",
    },
    staticComparison: {
      zh: "静态对照保持常亮警示标记 ◆，监控默认关闭闪烁",
      en: "Static visible warning marker ◆; disabled by default in monitoring",
    },
  },
  {
    id: "b08",
    code: "B08",
    name: { zh: "摆动", en: "Swing" },
    strongIntrusive: false,
    target: { zh: "阀柄、摆臂、图形", en: "Valve handle, swing arm, shapes" },
    parameters: {
      zh: "运行信号 run、轴心 (50%, 50%)、基准角 0°、摆幅 ±30°、1 周/秒",
      en: "Run input, pivot (50%, 50%), base 0°, amplitude ±30°, 1 cycle/s",
    },
    stopBehavior: {
      zh: "停机(run=false)或无信号时摆臂立即回到基准角 0°",
      en: "Parks swing arm back at base angle 0° when run=false or missing",
    },
    staticComparison: {
      zh: "静态模式显示基准姿态与运行/停机状态徽标",
      en: "Static mode shows baseline posture and running/stopped badge",
    },
  },
  {
    id: "b09",
    code: "B09",
    name: { zh: "抖动", en: "Shake" },
    strongIntrusive: true,
    target: { zh: "示意设备、提示符号", en: "Illustrative equipment, alert markers" },
    parameters: {
      zh: "水平方向 horizontal、振幅 4 px (上限 6)、频率 1 Hz、3 次",
      en: "Horizontal axis, amplitude 4 px (max 6), 1 Hz, 3 cycles",
    },
    stopBehavior: {
      zh: "停播或切换减少动效时立即复位至原位 (0, -24)，播完移除",
      en: "Resets immediately to origin (0, -24) on stop/reduced motion; clears on completion",
    },
    staticComparison: {
      zh: "静态对照居中静止标记 ◆，监控画布默认关闭且不自动叠加",
      en: "Static centered marker ◆; off in monitoring and never auto-stacked",
    },
  },
  {
    id: "b10",
    code: "B10",
    name: { zh: "描边", en: "Path Trace" },
    strongIntrusive: false,
    target: { zh: "轮廓、管道、连接路径", en: "Outlines, pipes, connection routes" },
    parameters: {
      zh: "颜色 #0ea5e9、线宽 4、起点 0%、进度 100%、流光长度 30%、正向",
      en: "Color #0ea5e9, width 4, start 0%, progress 100%, length 30%, forward",
    },
    stopBehavior: {
      zh: "停播冻结推进；静态或减少动效切换为完整静态轮廓线",
      en: "Freezes on stop; switches to full static outline in static/reduced mode",
    },
    staticComparison: {
      zh: "静态对照显示完整青色轮廓，无动态流光裁切",
      en: "Static reference shows full cyan outline without animated dash clipping",
    },
  },
  {
    id: "b11",
    code: "B11",
    name: { zh: "扫光", en: "Sweep" },
    strongIntrusive: false,
    target: { zh: "主体、遮罩区域", en: "Body, masked region" },
    parameters: {
      zh: "角度 45°、光带宽 24 px、强度 0.6、时长 1000 ms、2 次、间隔 200 ms",
      en: "Angle 45°, band width 24 px, intensity 0.6, 1000 ms, 2 cycles, 200 ms gap",
    },
    stopBehavior: {
      zh: "播完、停播、跳过进场或减少动效时立即清除扫光与遮罩层",
      en: "Clears sweep band & mask immediately on completion, stop, skip, or reduced motion",
    },
    staticComparison: {
      zh: "静态对照保留完整对象主体，无光带遮挡",
      en: "Static reference preserves object body with sweep overlay cleared",
    },
  },
  {
    id: "b12",
    code: "B12",
    name: { zh: "进退场", en: "Entrance & Exit" },
    strongIntrusive: false,
    target: { zh: "整体、主体、文本、图标", en: "Whole, body, text, icon" },
    parameters: {
      zh: "进场延迟 100 ms/时长 800 ms/横移 36/缩放 0.8；退场时长 600 ms/纵移 20/缩放 0.9",
      en: "Enter delay 100 ms / 800 ms / slideX 36 / scale 0.8; Exit 600 ms / slideY 20 / scale 0.9",
    },
    stopBehavior: {
      zh: "跳过进场或减少动效立即到达设计布局且不重播；退场播完保持终态",
      en: "Skip entrance or reduced motion jumps to design layout without replay; exit holds final state",
    },
    staticComparison: {
      zh: "静态对照直接呈现约定设计布局，跳过进退场过渡",
      en: "Static reference renders final design layout directly without transition",
    },
  },
] as const;

export function getBasicMotionItem(id: string): BasicMotionItemSpec | undefined {
  return BASIC_MOTION_ITEMS.find((item) => item.id === id);
}

interface BasicWallFrameSpec {
  readonly at: number;
  readonly zh: string;
  readonly en: string;
  readonly colorLevel: number | null;
  readonly swingRun: boolean | null;
}

const BASIC_WALL_FRAME_TABLE = {
  active: {
    at: 0,
    zh: "运行输入 · 激活",
    en: "Active inputs",
    colorLevel: 75,
    swingRun: true,
  },
  stopped: {
    at: 1000,
    zh: "停止输入 · 复位",
    en: "Stopped inputs · Reset",
    colorLevel: 0,
    swingRun: false,
  },
  missing: {
    at: 2000,
    zh: "缺值 · 静态对照",
    en: "Missing inputs · Static ref",
    colorLevel: null,
    swingRun: null,
  },
} as const satisfies Record<string, BasicWallFrameSpec>;

export type BasicWallFrameKey = keyof typeof BASIC_WALL_FRAME_TABLE;

function toBindingValues(spec: BasicWallFrameSpec): BindingValues {
  return {
    "b05:level": spec.colorLevel,
    "b08:run": spec.swingRun,
  };
}

function buildBasicMotionWallFrames(): Record<
  BasicWallFrameKey,
  { zh: string; en: string; values: BindingValues }
> {
  const entries = (Object.keys(BASIC_WALL_FRAME_TABLE) as BasicWallFrameKey[]).map((key) => {
    const spec = BASIC_WALL_FRAME_TABLE[key];
    return [key, { zh: spec.zh, en: spec.en, values: toBindingValues(spec) }] as const;
  });
  return Object.fromEntries(entries) as Record<
    BasicWallFrameKey,
    { zh: string; en: string; values: BindingValues }
  >;
}

export const basicMotionWallFrames = buildBasicMotionWallFrames();

export function createBasicMotionWallScenario(
  connectionId = createDemoDataConnection().id,
): SimulationScenario {
  const frames: ScenarioFrame[] = Object.values(BASIC_WALL_FRAME_TABLE).map((spec) => ({
    at: spec.at,
    inputs: [
      spec.colorLevel === null
        ? {
            connectionId,
            deviceId: "b05",
            propertyId: "level",
            kind: "empty",
            value: null,
          }
        : {
            connectionId,
            deviceId: "b05",
            propertyId: "level",
            kind: "number",
            value: spec.colorLevel,
          },
      spec.swingRun === null
        ? {
            connectionId,
            deviceId: "b08",
            propertyId: "run",
            kind: "empty",
            value: null,
          }
        : {
            connectionId,
            deviceId: "b08",
            propertyId: "run",
            kind: "boolean",
            value: spec.swingRun,
          },
    ],
  }));
  return { name: BASIC_MOTION_SCENARIO_NAME, frames };
}

export type WallMotionPreference = NonNullable<MotionViewer["mode"]>;

export interface WallMotionViewerOptions {
  readonly scope: "solo" | "all";
  readonly selectedId: BasicMotionItemId;
  readonly playing: boolean;
  readonly preference: WallMotionPreference;
}

/**
 * Builds a deterministic MotionViewer for the Basic Motion Wall.
 * - Solo play pauses/staticizes peer items so B06/B07/B09 can be tested cleanly one at a time.
 * - Play-all keeps peers unpaused so the stage emphasis guard blocks intrusive effect stacking.
 */
export function createWallMotionViewer(options: WallMotionViewerOptions): MotionViewer {
  const { scope, selectedId, playing, preference } = options;
  if (preference === "static") {
    return { mode: "static", paused: true, previewSource: "live" };
  }
  if (scope === "all") {
    return {
      mode: preference,
      paused: !playing,
      previewSource: "live",
    };
  }
  const objects: Record<string, { paused: boolean; mode: WallMotionPreference }> = {};
  for (const id of BASIC_MOTION_ITEM_IDS) {
    if (id === selectedId) {
      objects[id] = { paused: !playing, mode: preference };
    } else {
      objects[id] = { paused: true, mode: "static" };
    }
  }
  return {
    mode: preference,
    paused: !playing,
    previewSource: "live",
    objects,
  };
}

export function formatBasicMotionSummary(values: BindingValues, locale: DemoLocale): string {
  const en = locale === "en-US";
  const level = values["b05:level"];
  const run = values["b08:run"];
  const colorPart =
    typeof level === "number" && Number.isFinite(level)
      ? en
        ? `B05 level ${level}`
        : `B05 颜色值 ${level}`
      : en
        ? "B05 missing"
        : "B05 缺值";
  const swingPart =
    run === true
      ? en
        ? "B08 running"
        : "B08 运行"
      : run === false
        ? en
          ? "B08 stopped"
          : "B08 停机"
        : en
          ? "B08 unknown"
          : "B08 未知";
  return `${colorPart} · ${swingPart}`;
}

export function createBasicMotionWallDocument(): EditorDocument {
  const connection = createDemoDataConnection();
  const connectionId = connection.id;
  const nodes: NodeInstance[] = [];

  function add(
    id: string,
    type: string,
    name: string,
    bounds: Pick<NodeInstance["visual"], "x" | "y" | "width" | "height">,
    overrides: Partial<NodeInstance["visual"]> = {},
  ): NodeInstance {
    const node: NodeInstance = {
      id,
      type,
      name,
      visual: createVisual({
        ...bounds,
        zIndex: nodes.length,
        fill: "#e0f2fe",
        stroke: "#0284c7",
        strokeWidth: 2,
        ...overrides,
      }),
      businessData: { dataBindings: [] },
    };
    nodes.push(node);
    return node;
  }

  add(
    "wall-title",
    "text_multi",
    "基础动效展示墙 B01–B12 / Basic Motion Wall B01–B12",
    { x: 40, y: 18, width: 640, height: 34 },
    { fill: "#0f172a", stroke: "#0f172a", strokeWidth: 0 },
  );

  const staticStyleById: Record<
    BasicMotionItemId,
    Partial<Pick<NodeInstance["visual"], "fill" | "stroke" | "strokeWidth">>
  > = {
    b01: { fill: "#e2e8f0", stroke: "#475569", strokeWidth: 2 },
    b02: { fill: "#e2e8f0", stroke: "#475569", strokeWidth: 2 },
    b03: { fill: "#e2e8f0", stroke: "#475569", strokeWidth: 2 },
    b04: { fill: "#e2e8f0", stroke: "#475569", strokeWidth: 2 },
    b05: { fill: "#0284c7", stroke: "#0369a1", strokeWidth: 3 },
    b06: { fill: "#fffbeb", stroke: "#f59e0b", strokeWidth: 3 },
    b07: { fill: "#fef2f2", stroke: "#ef4444", strokeWidth: 2 },
    b08: { fill: "#e2e8f0", stroke: "#475569", strokeWidth: 2 },
    b09: { fill: "#fff7ed", stroke: "#f97316", strokeWidth: 2 },
    b10: { fill: "#f0f9ff", stroke: "#0ea5e9", strokeWidth: 4 },
    b11: { fill: "#e2e8f0", stroke: "#475569", strokeWidth: 2 },
    b12: { fill: "#e2e8f0", stroke: "#475569", strokeWidth: 2 },
  };

  const staticCueById: Record<BasicMotionItemId, string> = {
    b01: "↻ 0° 示意",
    b02: "1.0× 基准",
    b03: "(0, 0) 原点",
    b04: "α = 1.0",
    b05: "● 运行色",
    b06: "□ 固定边框",
    b07: "◆ 常亮警示",
    b08: "0° 基准姿态",
    b09: "◆ 原位静止",
    b10: "▭ 完整轮廓",
    b11: "无扫光主体",
    b12: "最终布局",
  };

  const itemNodes = new Map<BasicMotionItemId, NodeInstance>();

  BASIC_MOTION_ITEMS.forEach((item, index) => {
    const col = index % 4;
    const row = Math.floor(index / 4);
    const cardX = 40 + col * 300;
    const cardY = 86 + row * 260;

    const targetNode = add(
      item.id,
      "rect",
      `${item.code} ${item.name.zh} / ${item.name.en}`,
      { x: cardX, y: cardY + 52, width: 108, height: 68 },
      { fill: "#e0f2fe", stroke: "#0284c7", strokeWidth: 2 },
    );
    itemNodes.set(item.id, targetNode);

    // Side-by-side static comparison block + explicit static visual cue (no motion attached).
    add(
      `${item.id}-static`,
      "rect",
      `${item.code} 静态对照 / Static ref`,
      { x: cardX + 150, y: cardY + 52, width: 92, height: 68 },
      staticStyleById[item.id],
    );
    add(
      `${item.id}-static-cue`,
      "text_multi",
      staticCueById[item.id],
      { x: cardX + 156, y: cardY + 74, width: 80, height: 26 },
      {
        fill: item.id === "b05" ? "#ffffff" : "#0f172a",
        stroke: item.id === "b05" ? "#ffffff" : "#0f172a",
        strokeWidth: 0,
      },
    );

    add(
      `${item.id}-label`,
      "text_multi",
      `${item.code} ${item.name.zh} · 目标: ${item.target.zh}\n静态: ${item.staticComparison.zh}`,
      { x: cardX, y: cardY + 140, width: 268, height: 76 },
      { fill: "#334155", stroke: "#334155", strokeWidth: 0 },
    );
  });

  // B01 Rotation
  itemNodes.get("b01")!.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 15,
      pivotX: 50,
      pivotY: 50,
      timing: {
        ...DEFAULT_ROTATION_TIMING,
        stop: "reset",
        stopMs: 400,
      },
    },
  };

  // B02 Scale
  itemNodes.get("b02")!.motion = {
    transform: {
      kind: "scale",
      enabled: true,
      target: "body",
      periodMs: 1200,
      alternate: true,
      x: 1.25,
      y: 1.25,
      uniform: true,
      pivotX: 50,
      pivotY: 50,
    },
  };

  // B03 Move
  itemNodes.get("b03")!.motion = {
    transform: {
      kind: "move",
      enabled: true,
      target: "body",
      periodMs: 1200,
      alternate: true,
      space: "relative",
      fromX: 0,
      fromY: 0,
      toX: 28,
      toY: 0,
    },
  };

  // B04 Opacity
  itemNodes.get("b04")!.motion = {
    transform: {
      kind: "opacity",
      enabled: true,
      target: "body",
      periodMs: 1400,
      alternate: true,
      min: 0.35,
      max: 1,
    },
  };

  // B05 Color (data-driven gradient + text feedback badge)
  itemNodes.get("b05")!.motion = {
    styles: [
      {
        id: "b05-color",
        name: "运行渐变色 / Active gradient",
        propertyId: "level",
        min: 10,
        max: 100,
        enabled: true,
        priority: 50,
        fill: "#0284c7",
        gradientTo: "#f59e0b",
        stroke: "#0369a1",
        strokeWidth: 3,
      },
    ],
  };

  // B06 Glow (strong intrusive: guarded against auto-stacking)
  itemNodes.get("b06")!.motion = {
    emphasis: {
      kind: "glow",
      enabled: true,
      target: "body",
      color: "#f59e0b",
      radius: 12,
      intensity: 0.75,
      frequency: 1,
      count: 3,
    },
  };

  // B07 Blink (strong intrusive: guarded against auto-stacking)
  itemNodes.get("b07")!.motion = {
    emphasis: {
      kind: "blink",
      enabled: true,
      mode: "visibility",
      color: "#ef4444",
      frequency: 1,
      count: 3,
    },
  };

  // B08 Swing (data-driven mechanical swing arm)
  itemNodes.get("b08")!.motion = {
    mechanical: {
      kind: "swing",
      enabled: true,
      propertyId: "run",
      pivotX: 50,
      pivotY: 50,
      baseAngle: 0,
      amplitude: 30,
      reverse: false,
      speed: 1,
    },
  };

  // B09 Shake (strong intrusive: guarded against auto-stacking, resets on stop/reduced)
  itemNodes.get("b09")!.motion = {
    emphasis: {
      kind: "shake",
      enabled: true,
      direction: "horizontal",
      amplitude: 4,
      color: "#f97316",
      frequency: 1,
      count: 3,
    },
  };

  // B10 Path Trace
  itemNodes.get("b10")!.motion = {
    trace: {
      enabled: true,
      color: "#0ea5e9",
      width: 4,
      start: 0,
      progress: 100,
      length: 30,
      reverse: false,
    },
  };

  // B11 Sweep (scene-enter light band; clears on stop/skip/reduced/complete)
  itemNodes.get("b11")!.motion = {
    events: [
      {
        id: "b11-sweep",
        event: "scene-enter",
        effect: "sweep",
        color: "#ffffff",
        delayMs: 0,
        durationMs: 1000,
        angle: 45,
        width: 24,
        intensity: 0.6,
        count: 2,
        intervalMs: 200,
        maskLeft: 0,
        maskTop: 0,
        maskRight: 0,
        maskBottom: 0,
      },
    ],
  };

  // B12 Entrance & Exit (skipEntrance jumps to final design layout; leaveScene runs exit)
  itemNodes.get("b12")!.motion = {
    events: [
      {
        id: "b12-enter",
        event: "scene-enter",
        effect: "transition",
        target: "body",
        color: "#ffffff",
        delayMs: 100,
        durationMs: 800,
        fade: true,
        slideX: 36,
        slideY: 0,
        scale: 0.8,
      },
      {
        id: "b12-exit",
        event: "scene-exit",
        effect: "transition",
        target: "body",
        color: "#ffffff",
        delayMs: 0,
        durationMs: 600,
        fade: true,
        slideX: 0,
        slideY: 20,
        scale: 0.9,
      },
    ],
  };

  return {
    schemaVersion: 6,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 1280, height: 900 },
      backgroundColor: "#f8fafc",
      grid: { enabled: false, size: 24, color: "#cbd5e1", opacity: 1, strokeWidth: 1 },
      motion: {
        purpose: "process",
        scenarios: [createBasicMotionWallScenario(connectionId)],
      },
    },
    nodes,
    topologicalConnections: [],
    dataSources: {
      connections: { [connectionId]: connection },
      bindings: {
        b05: { nodeId: "b05", connectionId, deviceId: "b05" },
        b08: { nodeId: "b08", connectionId, deviceId: "b08" },
      },
    },
  };
}
