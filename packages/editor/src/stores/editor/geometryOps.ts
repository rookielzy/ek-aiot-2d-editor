import type { NodeInstance } from "../../types/schema";

export type AlignKind = "left" | "right" | "top" | "bottom" | "hcenter" | "vcenter";
export type DistributeKind = "hspace" | "vspace";
export type MatchSizeKind = "width" | "height" | "both";

type GeometryPatch = { id: string; patch: Partial<NodeInstance["visual"]> };
type IndexedNode = { node: NodeInstance; sortIndex: number };
type MatchSizeItem = { node: NodeInstance; keepRatio: boolean };

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function isGeometryNodeValid(node: NodeInstance): boolean {
  const visual = node.visual;
  return (
    typeof node.id === "string" &&
    node.id.length > 0 &&
    Number.isFinite(visual.x) &&
    Number.isFinite(visual.y) &&
    isFinitePositive(visual.width) &&
    isFinitePositive(visual.height)
  );
}

function getAlignableNodes(nodes: NodeInstance[]): NodeInstance[] {
  return nodes.filter((node) => isGeometryNodeValid(node));
}

function getDistributableItems(
  items: Array<{ node: NodeInstance; sortIndex: number }>,
): IndexedNode[] {
  return items.filter((item) => isGeometryNodeValid(item.node));
}

function getMatchableItems(items: MatchSizeItem[]): MatchSizeItem[] {
  return items.filter((item) => isGeometryNodeValid(item.node));
}

function bboxOf(nodes: NodeInstance[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  centerX: number;
  centerY: number;
} {
  const first = nodes[0];
  if (!first) throw new Error("bboxOf requires at least 1 node");
  const firstVisual = first.visual;

  let minX = firstVisual.x;
  let minY = firstVisual.y;
  let maxX = firstVisual.x + firstVisual.width;
  let maxY = firstVisual.y + firstVisual.height;

  for (const node of nodes.slice(1)) {
    const visual = node.visual;
    minX = Math.min(minX, visual.x);
    minY = Math.min(minY, visual.y);
    maxX = Math.max(maxX, visual.x + visual.width);
    maxY = Math.max(maxY, visual.y + visual.height);
  }

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  return { minX, minY, maxX, maxY, centerX, centerY };
}

function compareHorizontal(a: IndexedNode, b: IndexedNode): number {
  const xDiff = a.node.visual.x - b.node.visual.x;
  if (xDiff !== 0) return xDiff;

  const yDiff = a.node.visual.y - b.node.visual.y;
  if (yDiff !== 0) return yDiff;

  return a.sortIndex - b.sortIndex;
}

function compareVertical(a: IndexedNode, b: IndexedNode): number {
  const yDiff = a.node.visual.y - b.node.visual.y;
  if (yDiff !== 0) return yDiff;

  const xDiff = a.node.visual.x - b.node.visual.x;
  if (xDiff !== 0) return xDiff;

  return a.sortIndex - b.sortIndex;
}

function buildHorizontalDistributePatches(items: IndexedNode[]): GeometryPatch[] {
  const first = items[0];
  if (!first) return [];

  const last = items[items.length - 1];
  if (!last) return [];

  const span = last.node.visual.x + last.node.visual.width - first.node.visual.x;
  const occupied = items.reduce((sum, item) => sum + item.node.visual.width, 0);
  const gap = (span - occupied) / (items.length - 1);

  const patches: GeometryPatch[] = [];
  let cursor = first.node.visual.x + first.node.visual.width + gap;

  for (let index = 1; index < items.length; index += 1) {
    const item = items[index];
    if (!item) continue;

    const x = cursor;
    if (item.node.visual.x !== x) patches.push({ id: item.node.id, patch: { x } });
    cursor = x + item.node.visual.width + gap;
  }

  return patches;
}

function buildVerticalDistributePatches(items: IndexedNode[]): GeometryPatch[] {
  const first = items[0];
  if (!first) return [];

  const last = items[items.length - 1];
  if (!last) return [];

  const span = last.node.visual.y + last.node.visual.height - first.node.visual.y;
  const occupied = items.reduce((sum, item) => sum + item.node.visual.height, 0);
  const gap = (span - occupied) / (items.length - 1);

  const patches: GeometryPatch[] = [];
  let cursor = first.node.visual.y + first.node.visual.height + gap;

  for (let index = 1; index < items.length; index += 1) {
    const item = items[index];
    if (!item) continue;

    const y = cursor;
    if (item.node.visual.y !== y) patches.push({ id: item.node.id, patch: { y } });
    cursor = y + item.node.visual.height + gap;
  }

  return patches;
}

function resolveTargetSizes(items: MatchSizeItem[]): {
  targetWidth: number;
  targetHeight: number;
} {
  const first = items[0];
  if (!first) throw new Error("resolveTargetSizes requires at least 1 item");

  let targetWidth = first.node.visual.width;
  let targetHeight = first.node.visual.height;

  for (const item of items.slice(1)) {
    targetWidth = Math.max(targetWidth, item.node.visual.width);
    targetHeight = Math.max(targetHeight, item.node.visual.height);
  }

  return { targetWidth, targetHeight };
}

function resolveAspectRatio(node: NodeInstance): number {
  const width = node.visual.width;
  const height = node.visual.height;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 1;
  }

  const ratio = height / width;
  if (!Number.isFinite(ratio) || ratio <= 0) return 1;
  return ratio;
}

function buildMatchWidthPatches(items: MatchSizeItem[], targetWidth: number): GeometryPatch[] {
  const patches: GeometryPatch[] = [];

  for (const item of items) {
    const patch: Partial<NodeInstance["visual"]> = {};

    if (item.node.visual.width !== targetWidth) {
      patch.width = targetWidth;
    }

    if (item.keepRatio) {
      const nextHeight = targetWidth * resolveAspectRatio(item.node);
      if (item.node.visual.height !== nextHeight) {
        patch.height = nextHeight;
      }
    }

    if (patch.width !== undefined || patch.height !== undefined) {
      patches.push({ id: item.node.id, patch });
    }
  }

  return patches;
}

function buildMatchHeightPatches(items: MatchSizeItem[], targetHeight: number): GeometryPatch[] {
  const patches: GeometryPatch[] = [];

  for (const item of items) {
    const patch: Partial<NodeInstance["visual"]> = {};

    if (item.node.visual.height !== targetHeight) {
      patch.height = targetHeight;
    }

    if (item.keepRatio) {
      const ratio = resolveAspectRatio(item.node);
      const nextWidth = targetHeight / ratio;
      if (item.node.visual.width !== nextWidth) {
        patch.width = nextWidth;
      }
    }

    if (patch.width !== undefined || patch.height !== undefined) {
      patches.push({ id: item.node.id, patch });
    }
  }

  return patches;
}

function buildMatchBothPatches(
  items: MatchSizeItem[],
  targetWidth: number,
  targetHeight: number,
): GeometryPatch[] {
  const patches: GeometryPatch[] = [];

  for (const item of items) {
    const patch: Partial<NodeInstance["visual"]> = {};

    if (item.node.visual.width !== targetWidth) {
      patch.width = targetWidth;
    }

    if (item.node.visual.height !== targetHeight) {
      patch.height = targetHeight;
    }

    if (patch.width !== undefined || patch.height !== undefined) {
      patches.push({ id: item.node.id, patch });
    }
  }

  return patches;
}

export function buildAlignPatches(params: {
  nodes: NodeInstance[];
  kind: AlignKind;
}): GeometryPatch[] {
  const nodes = getAlignableNodes(params.nodes);
  if (nodes.length < 2) return [];

  const box = bboxOf(nodes);

  const patches: GeometryPatch[] = [];
  for (const node of nodes) {
    const visual = node.visual;

    if (params.kind === "left") {
      if (visual.x !== box.minX) patches.push({ id: node.id, patch: { x: box.minX } });
      continue;
    }

    if (params.kind === "right") {
      const x = box.maxX - visual.width;
      if (visual.x !== x) patches.push({ id: node.id, patch: { x } });
      continue;
    }

    if (params.kind === "hcenter") {
      const x = box.centerX - visual.width / 2;
      if (visual.x !== x) patches.push({ id: node.id, patch: { x } });
      continue;
    }

    if (params.kind === "top") {
      if (visual.y !== box.minY) patches.push({ id: node.id, patch: { y: box.minY } });
      continue;
    }

    if (params.kind === "bottom") {
      const y = box.maxY - visual.height;
      if (visual.y !== y) patches.push({ id: node.id, patch: { y } });
      continue;
    }

    const y = box.centerY - visual.height / 2;
    if (visual.y !== y) patches.push({ id: node.id, patch: { y } });
  }

  return patches;
}

export function buildDistributePatches(params: {
  items: Array<{ node: NodeInstance; sortIndex: number }>;
  kind: DistributeKind;
}): GeometryPatch[] {
  const items = getDistributableItems(params.items);
  if (items.length < 3) return [];

  const sorted = [...items].sort(params.kind === "hspace" ? compareHorizontal : compareVertical);

  return params.kind === "hspace"
    ? buildHorizontalDistributePatches(sorted)
    : buildVerticalDistributePatches(sorted);
}

export function buildMatchSizePatches(params: {
  items: Array<{ node: NodeInstance; keepRatio: boolean }>;
  kind: MatchSizeKind;
}): GeometryPatch[] {
  const items = getMatchableItems(params.items);
  if (items.length < 2) return [];

  const { targetWidth, targetHeight } = resolveTargetSizes(items);

  if (params.kind === "width") {
    return buildMatchWidthPatches(items, targetWidth);
  }

  if (params.kind === "height") {
    return buildMatchHeightPatches(items, targetHeight);
  }

  return buildMatchBothPatches(items, targetWidth, targetHeight);
}
