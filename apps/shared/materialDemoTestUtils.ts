import {
  applyStageBindingValues,
  createHeadlessEditor,
  createScenarioPlayer,
  createSetFrameAssetCommand,
  createSetRangeFillCommand,
  createSetRotationRuleCommand,
  createSetSvgPartCommand,
  EditorMode,
  exportProjectPackage,
  openProjectPackage,
  parseEditorDocumentJson,
  projectDataSourceRuntimeValues,
  type BindingValues,
  type EditorDocument,
  type FrameAsset,
  type MaterialItem,
  type RangeFill,
  type RotationRule,
  type StageHandle,
  type SvgPart,
} from "@ek-aiot/2d-editor-core";
import type { DemoLocale } from "./demoControls";
import {
  createDemoStage,
  findKonvaChildren,
  readKonvaRotation,
  readKonvaText,
  readKonvaVisible,
  roundToMicro,
} from "./demoStageTestUtils";
import {
  createMaterialDemoDocument,
  createMaterialDemoMaterials,
  MATERIAL_TYPES,
  materialDemoFrames,
} from "./materialDemo";

type DemoShape = ReturnType<StageHandle["stage"]["find"]>[number];
interface KonvaInspectable {
  image?: () => CanvasImageSource | undefined;
  crop?: () => { x: number; y: number; width: number; height: number };
  offsetX?: () => number;
  offsetY?: () => number;
  zIndex?: () => number;
  clipFunc?: () => ((ctx: CanvasRenderingContext2D) => void) | undefined;
  getParent?: () => (DemoShape & KonvaInspectable) | null;
  opacity?: () => number;
}

export interface MaterialImageHarness {
  readonly images: HTMLImageElement[];
  readonly snapshots: Map<string, HTMLCanvasElement>;
  flushLoads: () => Promise<void>;
}

const SVG_DATA_URL_PREFIX = "data:image/svg+xml;charset=utf-8,";

function parseSvgIntrinsicSize(src: string): { width: number; height: number } {
  if (!src.startsWith(SVG_DATA_URL_PREFIX)) return { width: 120, height: 120 };
  const decoded = decodeURIComponent(src.slice(SVG_DATA_URL_PREFIX.length));
  const widthMatch = /\bwidth="(\d+(?:\.\d+)?)"/.exec(decoded);
  const heightMatch = /\bheight="(\d+(?:\.\d+)?)"/.exec(decoded);
  const width = widthMatch ? Number(widthMatch[1]) : 120;
  const height = heightMatch ? Number(heightMatch[1]) : 120;
  return {
    width: Number.isFinite(width) && width > 0 ? width : 120,
    height: Number.isFinite(height) && height > 0 ? height : 120,
  };
}

/**
 * Deterministic jsdom `Image` stub that reads intrinsic SVG dimensions from canonical
 * `data:image/svg+xml` sources and captures canvas frame snapshots created by `framePlayback`
 * and animated-image static cover creation in `imageCache`.
 */
export function stubMaterialDemoImages(
  stubGlobal: (name: string, value: unknown) => void,
  getContexts: () => readonly unknown[],
): MaterialImageHarness {
  const NativeImage = globalThis.Image;
  const images: HTMLImageElement[] = [];
  const loaded = new WeakSet<HTMLImageElement>();
  const snapshots = new Map<string, HTMLCanvasElement>();

  stubGlobal("Image", function () {
    const img = new NativeImage();
    images.push(img);
    return img;
  });

  async function flushLoads(): Promise<void> {
    for (let pass = 0; pass < 6; pass++) {
      const pending = images.filter((img) => !loaded.has(img) && img.src.length > 0);
      if (pending.length === 0) break;
      for (const img of pending) {
        loaded.add(img);
        const { width, height } = parseSvgIntrinsicSize(img.src);
        Object.defineProperties(img, {
          naturalWidth: { value: width, configurable: true },
          naturalHeight: { value: height, configurable: true },
        });
        const src = img.src;
        const beforeCount = getContexts().length;
        img.dispatchEvent(new Event("load"));
        const createdCanvas = getContexts()[beforeCount];
        if (createdCanvas instanceof HTMLCanvasElement) {
          snapshots.set(src, createdCanvas);
        }
      }
      await Promise.resolve();
      await Promise.resolve();
    }
  }

  return {
    images,
    snapshots,
    flushLoads,
  };
}

export function applyMaterialLiveValues(
  handle: StageHandle,
  doc: EditorDocument,
  values: BindingValues,
): void {
  const projected = projectDataSourceRuntimeValues({
    snapshot: {
      nodes: doc.nodes,
      dataSources: doc.dataSources,
    },
    hostBindingValues: values,
  });
  applyStageBindingValues(handle, projected);
}

export interface MaterialStageSnapshot {
  builtinPumpRotation: number | undefined;
  hostPumpRotation: number | undefined;
  svgPumpLayerRotations: number[];
  svgPumpRotorOffset: { x: number; y: number } | undefined;
  svgPumpWarning: string | undefined;
  bitmapFanBladeRotation: number | undefined;
  bitmapFanBladeZIndex: number | undefined;
  bitmapFanCoverZIndex: number | undefined;
  bitmapFanWarning: string | undefined;
  maskedVesselHasClip: boolean;
  maskedVesselWaveParentZIndex: number | undefined;
  maskedVesselCoverZIndex: number | undefined;
  maskedVesselTickCount: number;
  maskedVesselGlassCount: number;
  maskedVesselWarning: string | undefined;
  maskedVesselNodeZIndex: number | undefined;
  frameSequenceWarning: string | undefined;
  frameSequenceImage: CanvasImageSource | undefined;
  frameSequenceCrop: { x: number; y: number; width: number; height: number } | undefined;
  frameSpriteWarning: string | undefined;
  frameSpriteCrop: { x: number; y: number; width: number; height: number } | undefined;
  bitmapSingleImageRotation: number | undefined;
  bitmapSingleBodyOpacity: number | undefined;
  bitmapSingleFeedback: string | undefined;
}

export function readMaterialStageState(handle: StageHandle): MaterialStageSnapshot {
  const { stage } = handle;
  const builtinGroup = findKonvaChildren(stage, "#builtin-pump")[0];
  const hostGroup = findKonvaChildren(stage, "#host-pump")[0];
  const svgGroup = findKonvaChildren(stage, "#svg-pump")[0];
  const fanGroup = findKonvaChildren(stage, "#bitmap-fan")[0];
  const vesselGroup = findKonvaChildren(stage, "#masked-vessel")[0] as
    | (DemoShape & KonvaInspectable)
    | undefined;
  const seqGroup = findKonvaChildren(stage, "#frame-sequence")[0];
  const spriteGroup = findKonvaChildren(stage, "#frame-sprite")[0];
  const singleGroup = findKonvaChildren(stage, "#bitmap-single")[0];

  const builtinRot = readKonvaRotation(findKonvaChildren(builtinGroup, ".pump-impeller")[0]);
  const hostRot = readKonvaRotation(findKonvaChildren(hostGroup, ".pump-impeller")[0]);

  const svgImages = findKonvaChildren(svgGroup, "Image");
  const svgRotor = findKonvaChildren(svgGroup, ".svg-rotor")[0] as
    | (DemoShape & KonvaInspectable)
    | undefined;
  const svgWarningNode = findKonvaChildren(svgGroup, "Text").find((node) => {
    const text = readKonvaText(node) ?? "";
    return text.includes("custom_flat_svg_pump");
  });

  const fanBlade = findKonvaChildren(fanGroup, ".bitmap-blade")[0] as
    | (DemoShape & KonvaInspectable)
    | undefined;
  const fanCover = findKonvaChildren(fanGroup, ".bitmap-cover")[0] as
    | (DemoShape & KonvaInspectable)
    | undefined;
  const fanRot = readKonvaRotation(fanBlade);

  const wave = findKonvaChildren(vesselGroup, ".liquid-wave")[0] as
    | (DemoShape & KonvaInspectable)
    | undefined;
  const waveMaskGroup = wave?.getParent?.();
  const waveHostGroup = waveMaskGroup?.getParent?.();
  const vesselCover = findKonvaChildren(vesselGroup, ".bitmap-cover")[0] as
    | (DemoShape & KonvaInspectable)
    | undefined;

  const seqImage = findKonvaChildren(seqGroup, "Image")[0] as
    | (DemoShape & KonvaInspectable)
    | undefined;
  const spriteImage = findKonvaChildren(spriteGroup, "Image")[0] as
    | (DemoShape & KonvaInspectable)
    | undefined;

  const singleImage = findKonvaChildren(singleGroup, "Image")[0] as
    | (DemoShape & KonvaInspectable)
    | undefined;
  const singleMotionOpacity = singleImage?.getParent?.()?.opacity?.();

  return {
    builtinPumpRotation: builtinRot === undefined ? undefined : roundToMicro(builtinRot),
    hostPumpRotation: hostRot === undefined ? undefined : roundToMicro(hostRot),
    svgPumpLayerRotations: svgImages.map((img) => roundToMicro(readKonvaRotation(img) ?? 0)),
    svgPumpRotorOffset:
      svgRotor && typeof svgRotor.offsetX === "function" && typeof svgRotor.offsetY === "function"
        ? { x: roundToMicro(svgRotor.offsetX()), y: roundToMicro(svgRotor.offsetY()) }
        : undefined,
    svgPumpWarning: readKonvaText(svgWarningNode),
    bitmapFanBladeRotation: fanRot === undefined ? undefined : roundToMicro(fanRot),
    bitmapFanBladeZIndex: typeof fanBlade?.zIndex === "function" ? fanBlade.zIndex() : undefined,
    bitmapFanCoverZIndex: typeof fanCover?.zIndex === "function" ? fanCover.zIndex() : undefined,
    bitmapFanWarning: readKonvaText(findKonvaChildren(fanGroup, ".bitmap-warning")[0]),
    maskedVesselHasClip: typeof waveMaskGroup?.clipFunc?.() === "function",
    maskedVesselWaveParentZIndex:
      typeof waveHostGroup?.zIndex === "function" ? waveHostGroup.zIndex() : undefined,
    maskedVesselCoverZIndex:
      typeof vesselCover?.zIndex === "function" ? vesselCover.zIndex() : undefined,
    maskedVesselTickCount: findKonvaChildren(vesselGroup, ".liquid-tick").filter(
      (n) => readKonvaVisible(n) !== false,
    ).length,
    maskedVesselGlassCount: findKonvaChildren(vesselGroup, ".liquid-glass").filter(
      (n) => readKonvaVisible(n) !== false,
    ).length,
    maskedVesselWarning: readKonvaText(findKonvaChildren(vesselGroup, ".bitmap-warning")[0]),
    maskedVesselNodeZIndex:
      typeof vesselGroup?.zIndex === "function" ? vesselGroup.zIndex() : undefined,
    frameSequenceWarning: readKonvaText(findKonvaChildren(seqGroup, ".frame-warning")[0]),
    frameSequenceImage: seqImage?.image?.(),
    frameSequenceCrop: seqImage?.crop?.(),
    frameSpriteWarning: readKonvaText(findKonvaChildren(spriteGroup, ".frame-warning")[0]),
    frameSpriteCrop: spriteImage?.crop?.(),
    bitmapSingleImageRotation:
      singleImage === undefined ? undefined : roundToMicro(readKonvaRotation(singleImage) ?? 0),
    bitmapSingleBodyOpacity:
      singleMotionOpacity === undefined ? undefined : roundToMicro(singleMotionOpacity),
    bitmapSingleFeedback: readKonvaText(findKonvaChildren(singleGroup, ".rotation-feedback")[0]),
  };
}

export const EDITED_VESSEL_MASK_PATH = "M16 18 H84 L90 88 Q50 96 10 88 Z";

export interface MaterialDemoCanonicalEdits {
  readonly svgPart: SvgPart;
  readonly svgRotation: RotationRule;
  readonly maskedVesselFill: RangeFill;
  readonly frameSequenceAsset: FrameAsset;
}

export function readVesselWaveMask(doc: EditorDocument) {
  const fill = doc.nodes.find((n) => n.id === "masked-vessel")?.motion?.rangeFill;
  return fill?.kind === "level" ? fill.parts?.wave : undefined;
}

export function getMaterialDemoCanonicalEdits(doc: EditorDocument): MaterialDemoCanonicalEdits {
  const svgNode = doc.nodes.find((n) => n.id === "svg-pump");
  const vesselNode = doc.nodes.find((n) => n.id === "masked-vessel");
  const seqNode = doc.nodes.find((n) => n.id === "frame-sequence");

  if (!svgNode?.svgPart || !svgNode.motion?.rotation) {
    throw new Error("Expected svgPart and rotation rule on #svg-pump");
  }
  if (!vesselNode?.motion?.rangeFill || vesselNode.motion.rangeFill.kind !== "level") {
    throw new Error("Expected level rangeFill rule on #masked-vessel");
  }
  if (!seqNode?.frameAsset) {
    throw new Error("Expected frameAsset on #frame-sequence");
  }

  return {
    svgPart: {
      ...svgNode.svgPart,
      layers: [...svgNode.svgPart.layers],
      pivotX: 34,
      pivotY: 42,
      rpm: 60,
    },
    svgRotation: {
      ...svgNode.motion.rotation,
      pivotX: 34,
      pivotY: 42,
      rpm: 60,
    },
    maskedVesselFill: {
      ...vesselNode.motion.rangeFill,
      parts: {
        wave: { kind: "path", data: EDITED_VESSEL_MASK_PATH },
      },
    },
    frameSequenceAsset: {
      ...seqNode.frameAsset,
      types: [...seqNode.frameAsset.types],
      fps: 4,
      direction: "reverse",
      cycles: 2,
      stop: 1,
    },
  };
}

/**
 * Canonical edited custom material document & full project package for Vue/React parity:
 * - #svg-pump local pivot calibrated (46, 50) -> (34, 42) and speed 40 -> 60 rpm
 * - #masked-vessel irregular SVG mask path updated
 * - #frame-sequence updated to 4 fps, reverse, 2 cycles, stop frame 1
 */
export function createCanonicalEditedMaterialDemoDocument(): EditorDocument {
  const parsed = parseEditorDocumentJson(JSON.stringify(createMaterialDemoDocument()));
  if (!parsed.ok) throw new Error(parsed.error);
  const initial = parsed.value;
  const editor = createHeadlessEditor({ initialDocument: initial });
  const edits = getMaterialDemoCanonicalEdits(initial);
  editor.execute(createSetSvgPartCommand("svg-pump", edits.svgPart));
  editor.execute(createSetRotationRuleCommand("svg-pump", edits.svgRotation));
  editor.execute(createSetRangeFillCommand("masked-vessel", edits.maskedVesselFill));
  editor.execute(createSetFrameAssetCommand("frame-sequence", edits.frameSequenceAsset));
  return editor.exportDocument();
}

export async function createCanonicalEditedMaterialDemoPackage(
  builtinMaterials: readonly MaterialItem[],
): Promise<string> {
  const doc = createCanonicalEditedMaterialDemoDocument();
  const catalog = [...builtinMaterials, ...createMaterialDemoMaterials()];
  return exportProjectPackage(doc, catalog);
}

export interface OfflineEditedReplaySnapshots {
  readonly k0: MaterialStageSnapshot;
  readonly k250: MaterialStageSnapshot;
  readonly k500: MaterialStageSnapshot;
  readonly k1500: MaterialStageSnapshot;
  readonly beforeStatic: MaterialStageSnapshot;
  readonly still: MaterialStageSnapshot;
  readonly scenario500: MaterialStageSnapshot;
  readonly frame1Snapshot: HTMLCanvasElement | undefined;
  readonly frame2Snapshot: HTMLCanvasElement | undefined;
  readonly frame3Snapshot: HTMLCanvasElement | undefined;
}

/**
 * Reopens an edited `.ekproject` package in a clean offline Stage with zero original catalog,
 * sweeps all 5 conditions, samples deterministic keyframes (`0 / 250 / 500 / 1500 ms`),
 * verifies static freeze, and replays the embedded scenario at `500 ms`.
 */
export async function replayEditedMaterialPackageOffline(
  packageJson: string,
  images: MaterialImageHarness,
  frame: (ms: number) => void,
  locale: DemoLocale,
): Promise<OfflineEditedReplaySnapshots> {
  const reopened = openProjectPackage(packageJson);
  const { handle, container } = createDemoStage(reopened.materials, reopened.document, locale);
  try {
    handle.setMode(EditorMode.DISPLAY);
    handle.setMotionViewer({ mode: "full", previewSource: "live" });
    for (const key of ["standby", "overload", "offline", "disconnected", "running"] as const) {
      applyMaterialLiveValues(handle, reopened.document, materialDemoFrames[key].values);
    }
    await images.flushLoads();

    const frame1Src = reopened.materials.find((m) => m.type === MATERIAL_TYPES.frame1)!
      .defaultVisual.src!;
    const frame2Src = reopened.materials.find((m) => m.type === MATERIAL_TYPES.frame2)!
      .defaultVisual.src!;
    const frame3Src = reopened.materials.find((m) => m.type === MATERIAL_TYPES.frame3)!
      .defaultVisual.src!;

    frame(0);
    const k0 = readMaterialStageState(handle);
    frame(250);
    const k250 = readMaterialStageState(handle);
    frame(500);
    const k500 = readMaterialStageState(handle);
    frame(1500);
    const k1500 = readMaterialStageState(handle);

    const beforeStatic = k1500;
    handle.setMotionViewer({ mode: "static", previewSource: "live" });
    await images.flushLoads();
    frame(2000);
    frame(2500);
    const still = readMaterialStageState(handle);

    handle.setMode(EditorMode.PREVIEW);
    handle.setMotionViewer({ mode: "full", previewSource: "live" });
    const player = createScenarioPlayer(
      () => handle,
      () => undefined,
    );
    player.load(
      { nodes: reopened.document.nodes, dataSources: reopened.document.dataSources },
      reopened.document.canvas.motion?.scenarios?.[0],
    );
    player.seek(500);
    const scenario500 = readMaterialStageState(handle);
    player.close();

    return {
      k0,
      k250,
      k500,
      k1500,
      beforeStatic,
      still,
      scenario500,
      frame1Snapshot: images.snapshots.get(frame1Src),
      frame2Snapshot: images.snapshots.get(frame2Src),
      frame3Snapshot: images.snapshots.get(frame3Src),
    };
  } finally {
    handle.destroy();
    container.remove();
  }
}
