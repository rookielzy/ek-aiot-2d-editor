import {
  compareMaterialVersions,
  materialIdentity,
  prepareMaterialRelease,
  type MaterialOverride,
  type MaterialPublisher,
} from "../materials/versions";
import type { DeepReadonly } from "../commands/types";
import type { MaterialItem, NodeInstance } from "../types/schema";

export interface MaterialVersionOption {
  readonly type: string;
  readonly name: string;
  readonly family: string;
  readonly version: string;
  readonly isCurrent: boolean;
  readonly isLatest: boolean;
}

export interface MaterialVersionOverview {
  readonly supported: boolean;
  readonly family: string;
  readonly currentVersion: string;
  readonly currentMaterialMissing: boolean;
  readonly currentName: string;
  readonly latestOption: MaterialVersionOption | null;
  readonly isUpToDate: boolean;
  readonly options: readonly MaterialVersionOption[];
  readonly switchableOptions: readonly MaterialVersionOption[];
  readonly batchTargetOptions: readonly MaterialVersionOption[];
  readonly familyNodeIds: readonly string[];
}

export interface BatchAdoptNodeAssessment {
  readonly nodeId: string;
  readonly nodeName: string;
  readonly currentType: string;
  readonly currentVersion: string;
  readonly alreadyTarget: boolean;
  readonly blocked: boolean;
  readonly repair?: string;
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly renamed: readonly string[];
  readonly overrides: readonly MaterialOverride[];
}

export type MaterialReleasePreviewResult =
  | {
      readonly ok: true;
      readonly plan: ReturnType<typeof prepareMaterialRelease>;
    }
  | {
      readonly ok: false;
      readonly code: "invalid_release";
    };

export function compareVersionStrings(left: string, right: string): number {
  if (left === right) return 0;
  if (!left) return -1;
  if (!right) return 1;
  const leftParts = left.split(/[.-]/);
  const rightParts = right.split(/[.-]/);
  const maxLen = Math.max(leftParts.length, rightParts.length);
  for (let i = 0; i < maxLen; i += 1) {
    const a = leftParts[i] ?? "";
    const b = rightParts[i] ?? "";
    if (a === b) continue;
    const aNum = /^\d+$/.test(a) ? Number(a) : Number.NaN;
    const bNum = /^\d+$/.test(b) ? Number(b) : Number.NaN;
    if (!Number.isNaN(aNum) && !Number.isNaN(bNum)) {
      if (aNum !== bNum) return aNum - bNum;
      continue;
    }
    if (a < b) return -1;
    if (a > b) return 1;
  }
  return left.localeCompare(right);
}

export function canEditMaterialVersions(
  node: DeepReadonly<NodeInstance>,
  catalog: readonly DeepReadonly<MaterialItem>[],
): boolean {
  const { family, version } = materialIdentity(node.type);
  const source = catalog.find((item) => item.type === node.type);
  return Boolean(
    version ||
    (source
      ? ["image", "svg"].includes(source.defaultVisual.renderType)
      : catalog.some((item) => materialIdentity(item.type).family === family)),
  );
}

export function buildMaterialVersionOverview(
  node: DeepReadonly<NodeInstance>,
  nodes: readonly DeepReadonly<NodeInstance>[],
  catalog: readonly DeepReadonly<MaterialItem>[],
): MaterialVersionOverview {
  const { family, version } = materialIdentity(node.type);
  const source = catalog.find((item) => item.type === node.type);
  const supported = canEditMaterialVersions(node, catalog);
  const familyMaterials = catalog.filter((item) => materialIdentity(item.type).family === family);
  const sorted = [...familyMaterials].sort((a, b) =>
    compareVersionStrings(materialIdentity(b.type).version, materialIdentity(a.type).version),
  );
  const latestType = sorted[0]?.type;
  const options: MaterialVersionOption[] = sorted.map((item) => {
    const id = materialIdentity(item.type);
    return {
      type: item.type,
      name: item.name,
      family: id.family,
      version: id.version,
      isCurrent: item.type === node.type,
      isLatest: item.type === latestType,
    };
  });
  const latestOption = options.find((opt) => opt.isLatest) ?? null;
  const switchableOptions = options.filter((opt) => !opt.isCurrent);
  const familyNodes = nodes.filter(
    (candidate) => materialIdentity(candidate.type).family === family,
  );
  const familyNodeIds = familyNodes.map((candidate) => candidate.id);
  const batchTargetOptions = options.filter((opt) =>
    familyNodes.some((candidate) => candidate.type !== opt.type),
  );

  return {
    supported,
    family,
    currentVersion: version,
    currentMaterialMissing: !source,
    currentName: source?.name ?? node.type,
    latestOption,
    isUpToDate: Boolean(source && (!latestOption || latestOption.isCurrent)),
    options,
    switchableOptions,
    batchTargetOptions,
    familyNodeIds,
  };
}

export function assessMaterialAdoptNodes(
  nodes: readonly DeepReadonly<NodeInstance>[],
  targetNodeIds: readonly string[],
  catalog: readonly DeepReadonly<MaterialItem>[],
  targetType: string,
  reset: boolean,
): BatchAdoptNodeAssessment[] {
  if (!catalog.some((item) => item.type === targetType)) {
    return [];
  }
  const targetFamily = materialIdentity(targetType).family;
  const nodesById = new Map(nodes.map((item) => [item.id, item]));
  const result: BatchAdoptNodeAssessment[] = [];

  for (const nodeId of targetNodeIds) {
    const node = nodesById.get(nodeId);
    if (!node) continue;
    const identity = materialIdentity(node.type);
    if (identity.family !== targetFamily) continue;
    if (node.type === targetType) {
      result.push({
        nodeId: node.id,
        nodeName: node.name,
        currentType: node.type,
        currentVersion: identity.version,
        alreadyTarget: true,
        blocked: false,
        added: [],
        removed: [],
        renamed: [],
        overrides: [],
      });
      continue;
    }
    const diff = compareMaterialVersions(node, catalog, targetType, reset);
    result.push({
      nodeId: node.id,
      nodeName: node.name,
      currentType: node.type,
      currentVersion: identity.version,
      alreadyTarget: false,
      blocked: diff.blocked,
      ...(diff.repair ? { repair: diff.repair } : {}),
      added: diff.added,
      removed: diff.removed,
      renamed: diff.renamed,
      overrides: diff.overrides,
    });
  }
  return result;
}

export function prepareMaterialReleasePreview(
  nodes: readonly DeepReadonly<NodeInstance>[],
  node: DeepReadonly<NodeInstance>,
  catalog: readonly DeepReadonly<MaterialItem>[],
  host: MaterialPublisher | undefined,
  input: {
    readonly family: string;
    readonly version: string;
    readonly name: string;
    readonly fork: boolean;
  },
): MaterialReleasePreviewResult {
  const currentFamily = materialIdentity(node.type).family;
  if (!host || input.fork === (input.family === currentFamily)) {
    return { ok: false, code: "invalid_release" };
  }
  if (!input.fork && !host.canPublish(currentFamily)) {
    return { ok: false, code: "invalid_release" };
  }
  try {
    const plan = prepareMaterialRelease(
      nodes,
      node,
      catalog,
      input.family,
      input.version,
      input.name,
    );
    return { ok: true, plan };
  } catch {
    return { ok: false, code: "invalid_release" };
  }
}
