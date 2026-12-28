import { MAX_FRAMES, validFrameAsset, type FrameAsset } from "../materials/frameAsset";
import type { DeepReadonly } from "../commands/types";
import type { MaterialItem } from "../types/schema";

export interface FrameAssetDraft {
  readonly types: readonly string[];
  readonly columns: number;
  readonly rows: number;
  readonly fps: number;
  readonly start: number;
  readonly end: number;
  readonly cycles: number;
  readonly stop: number;
  readonly direction: FrameAsset["direction"];
}

export type FrameAssetDraftValidationResult =
  | { readonly ok: true; readonly asset: FrameAsset }
  | { readonly ok: false; readonly reason: "invalid_asset" | "missing_material" };

export function createFrameAssetDraft(
  asset: DeepReadonly<FrameAsset> | undefined,
): FrameAssetDraft {
  return {
    types: [...(asset?.types ?? [])],
    columns: asset?.grid?.columns ?? 1,
    rows: asset?.grid?.rows ?? 1,
    fps: asset?.fps ?? 12,
    start: (asset?.start ?? 0) + 1,
    end: (asset?.end ?? 0) + 1,
    cycles: asset?.cycles ?? 0,
    stop: typeof asset?.stop === "number" ? asset.stop + 1 : 0,
    direction: asset?.direction ?? "forward",
  };
}

export function computeFrameGridCount(columns: number, rows: number): number {
  if (!Number.isFinite(columns) || !Number.isFinite(rows)) return 0;
  return columns * rows;
}

export function computeDefaultEndFrame(typesCount: number, columns: number, rows: number): number {
  const gridCount = computeFrameGridCount(columns, rows);
  return Math.max(1, typesCount, Number.isFinite(gridCount) ? gridCount : 1);
}

export function canAddFrameType(draft: FrameAssetDraft, selectedType: string): boolean {
  if (!selectedType) return false;
  if (draft.types.length >= MAX_FRAMES) return false;
  const gridCount = computeFrameGridCount(draft.columns, draft.rows);
  if (gridCount > 1 && draft.types.length > 0) return false;
  return true;
}

export function buildFrameAssetFromDraft(draft: FrameAssetDraft): FrameAsset {
  const useGrid = !(draft.columns === 1 && draft.rows === 1);
  return {
    types: [...draft.types],
    ...(useGrid ? { grid: { columns: draft.columns, rows: draft.rows } } : {}),
    fps: draft.fps,
    start: draft.start - 1,
    end: draft.end - 1,
    cycles: draft.cycles,
    stop: draft.stop === 0 ? "hold" : draft.stop - 1,
    direction: draft.direction,
  };
}

export function validateFrameAssetDraft(
  draft: FrameAssetDraft,
  options: readonly DeepReadonly<MaterialItem>[],
): FrameAssetDraftValidationResult {
  const candidate = buildFrameAssetFromDraft(draft);
  if (!validFrameAsset(candidate)) {
    return { ok: false, reason: "invalid_asset" };
  }
  const availableTypes = new Set(options.map((option) => option.type));
  if (candidate.types.some((type) => !availableTypes.has(type))) {
    return { ok: false, reason: "missing_material" };
  }
  return { ok: true, asset: candidate };
}
