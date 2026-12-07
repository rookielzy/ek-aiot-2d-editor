import type { NodeInstance, PipePoint } from "../types/schema";
import { MIN_NODE_SIZE } from "../utils/render";
import { commandInputTypeError, requireNonBlankIdentity } from "./contentCommandSupport";
import type { DeepReadonly } from "./types";

const MAX_STROKE_WIDTH = 16;

const VISUAL_FIELDS = [
  "x",
  "y",
  "width",
  "height",
  "rotation",
  "scaleX",
  "scaleY",
  "opacity",
  "visible",
  "fill",
  "stroke",
  "strokeWidth",
] as const;

type VisualField = (typeof VISUAL_FIELDS)[number];

type VisualPatchOperation =
  | {
      readonly field: "x" | "y" | "width" | "height" | "rotation" | "opacity" | "strokeWidth";
      readonly value: number;
    }
  | { readonly field: "visible"; readonly value: boolean }
  | { readonly field: "fill" | "stroke"; readonly value: string }
  | { readonly field: "scaleX" | "scaleY"; readonly value: number };

export type ProjectedVisualNodePatch = {
  readonly id: string;
  readonly operations: VisualPatchOperation[];
};

export type RawVisualNodePatch = {
  readonly id: string;
  readonly patch: Partial<NodeInstance["visual"]>;
};

function clampFloat(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function canonicalizeCommandTargetIds(targetIds: readonly string[]): string[] {
  if (!Array.isArray(targetIds)) {
    throw commandInputTypeError("target IDs", "expected an array");
  }

  const canonical = new Set<string>();
  for (const targetId of targetIds) {
    canonical.add(requireNonBlankIdentity(targetId, "Target ID"));
  }
  return [...canonical].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

export function encodeCanonicalTargetKey(targetIds: readonly string[]): string {
  return JSON.stringify(targetIds);
}

function isEnumerableField(value: object, field: VisualField): boolean {
  return Object.prototype.propertyIsEnumerable.call(value, field);
}

function projectOperation(field: VisualField, value: unknown): VisualPatchOperation | undefined {
  switch (field) {
    case "x":
    case "y":
    case "width":
    case "height":
    case "rotation":
    case "opacity":
    case "strokeWidth":
      return typeof value === "number" && Number.isFinite(value) ? { field, value } : undefined;
    case "visible":
      return typeof value === "boolean" ? { field, value } : undefined;
    case "fill":
    case "stroke":
      return typeof value === "string" && value.length > 0 ? { field, value } : undefined;
    case "scaleX":
    case "scaleY":
      return typeof value === "number" && Number.isFinite(value) ? { field, value } : undefined;
  }
}

function projectVisualPatchesInternal(
  patches: readonly RawVisualNodePatch[],
  allowedFields: readonly VisualField[],
  validateIdentities: boolean,
): ProjectedVisualNodePatch[] {
  if (!Array.isArray(patches)) {
    throw commandInputTypeError("visual patches", "expected an array");
  }

  const merged = new Map<string, Map<VisualField, unknown>>();
  for (const item of patches) {
    if (typeof item !== "object" || item === null) {
      throw commandInputTypeError("visual patch", "expected an object");
    }
    const id = validateIdentities ? requireNonBlankIdentity(item.id, "Target ID") : item.id;
    const rawPatch = item.patch;
    if (typeof rawPatch !== "object" || rawPatch === null) continue;

    const fields = merged.get(id) ?? new Map<VisualField, unknown>();
    for (const field of allowedFields) {
      if (isEnumerableField(rawPatch, field)) fields.set(field, Reflect.get(rawPatch, field));
    }
    merged.set(id, fields);
  }

  const ids = validateIdentities
    ? canonicalizeCommandTargetIds([...merged.keys()])
    : [...merged.keys()];
  return ids.map((id) => {
    const fields = merged.get(id);
    const operations: VisualPatchOperation[] = [];
    if (fields) {
      for (const field of allowedFields) {
        if (!fields.has(field)) continue;
        const operation = projectOperation(field, fields.get(field));
        if (operation) operations.push(operation);
      }
    }
    return { id, operations };
  });
}

export function projectVisualPatches(
  patches: readonly RawVisualNodePatch[],
  allowedFields: readonly VisualField[],
): ProjectedVisualNodePatch[] {
  return projectVisualPatchesInternal(patches, allowedFields, true);
}

export function projectLegacyVisualPatches(
  patches: readonly RawVisualNodePatch[],
): ProjectedVisualNodePatch[] {
  return projectVisualPatchesInternal(patches, VISUAL_FIELDS, false);
}

export function resolveNodesWithVisualPatches(
  nodes: readonly NodeInstance[],
  patches: readonly {
    readonly id: string;
    readonly operations: readonly VisualPatchOperation[];
  }[],
): NodeInstance[] | undefined {
  if (patches.length === 0) return undefined;
  const byId = new Map(patches.map((patch) => [patch.id, patch.operations]));
  let changed = false;
  const nextNodes = nodes.map((node) => {
    const operations = byId.get(node.id);
    if (!operations || operations.length === 0) return node;

    const isPipe = node.type === "pipe_path" || node.geometryData?.kind === "pipe_path";
    const nextVisual = { ...node.visual };
    let visualChanged = false;

    for (const operation of operations) {
      switch (operation.field) {
        case "x":
        case "y":
        case "rotation":
          if (isPipe && operation.field === "rotation") break;
          if (operation.value !== nextVisual[operation.field]) {
            nextVisual[operation.field] = operation.value;
            visualChanged = true;
          }
          break;
        case "width":
        case "height": {
          if (isPipe) break;
          const value = Math.max(MIN_NODE_SIZE, operation.value);
          if (value !== nextVisual[operation.field]) {
            nextVisual[operation.field] = value;
            visualChanged = true;
          }
          break;
        }
        case "opacity": {
          const value = clampFloat(operation.value, 0, 1);
          if (value !== nextVisual.opacity) {
            nextVisual.opacity = value;
            visualChanged = true;
          }
          break;
        }
        case "strokeWidth": {
          const value = clampFloat(operation.value, 0, MAX_STROKE_WIDTH);
          if (value !== nextVisual.strokeWidth) {
            nextVisual.strokeWidth = value;
            visualChanged = true;
          }
          break;
        }
        case "visible":
          if (operation.value !== nextVisual.visible) {
            nextVisual.visible = operation.value;
            visualChanged = true;
          }
          break;
        case "fill":
        case "stroke":
          if (operation.value !== nextVisual[operation.field]) {
            nextVisual[operation.field] = operation.value;
            visualChanged = true;
          }
          break;
        case "scaleX":
        case "scaleY": {
          const value = operation.value < 0 ? -1 : 1;
          if (!isPipe && nextVisual[operation.field] !== value) {
            nextVisual[operation.field] = value;
            visualChanged = true;
          }
          break;
        }
      }
    }

    if (!visualChanged) return node;
    changed = true;
    return { ...node, visual: nextVisual };
  });

  return changed ? nextNodes : undefined;
}

export function projectNodeWorldPoint(
  node: DeepReadonly<NodeInstance>,
  point: Readonly<PipePoint>,
): PipePoint {
  const { x, y, rotation, scaleX, scaleY } = node.visual;
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const scaledX = point.x * scaleX;
  const scaledY = point.y * scaleY;
  return {
    x: x + scaledX * cos - scaledY * sin,
    y: y + scaledX * sin + scaledY * cos,
  };
}

export function projectNodeWorldCorners(node: DeepReadonly<NodeInstance>): PipePoint[] {
  const { width, height } = node.visual;
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ].map((corner) => projectNodeWorldPoint(node, corner));
}
