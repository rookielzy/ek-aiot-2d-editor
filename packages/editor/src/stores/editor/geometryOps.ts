import type { NodeInstance } from "../../types/schema";

export type AlignKind = "left" | "right" | "top" | "bottom" | "hcenter" | "vcenter";

type AlignPatch = { id: string; patch: Partial<NodeInstance["visual"]> };

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function getAlignableNodes(nodes: NodeInstance[]): NodeInstance[] {
  return nodes.filter((node) => {
    const visual = node.visual;
    return (
      typeof node.id === "string" &&
      node.id.length > 0 &&
      Number.isFinite(visual.x) &&
      Number.isFinite(visual.y) &&
      isFinitePositive(visual.width) &&
      isFinitePositive(visual.height)
    );
  });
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

export function buildAlignPatches(params: {
  nodes: NodeInstance[];
  kind: AlignKind;
}): AlignPatch[] {
  const nodes = getAlignableNodes(params.nodes);
  if (nodes.length < 2) return [];

  const box = bboxOf(nodes);

  const patches: AlignPatch[] = [];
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
