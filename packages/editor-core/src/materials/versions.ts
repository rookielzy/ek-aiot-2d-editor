import { cloneNodeInstance } from "../commands/documentOperations";
import { issueDocumentCommand } from "../commands/commandIssuer";
import { cloneSvgPart } from "./svgPart";
import type { DeepReadonly } from "../commands/types";
import type { MaterialItem, NodeInstance } from "../types/schema";
import { copyMaterialAssets, cloneMaterialItem } from "./materialContract";
import { resolvePartMaterial } from "./svgImport";
import { copyFrameAsset } from "./frameAsset";

type Node = DeepReadonly<NodeInstance>;
export type MaterialOverride = "bitmapLayers" | "frameAsset" | "svgPart" | "pivot";
type Catalog = DeepReadonly<MaterialItem[]>;
export interface MaterialPublisher {
  canPublish: (family: string) => boolean;
  save: (material: MaterialItem) => boolean | void;
}
export function materialIdentity(type: string) {
  const match = /^@release\/([^/]+)\/([^/]+)$/.exec(type);
  if (match)
    try {
      const family = decodeURIComponent(match[1]!);
      if (encodeURIComponent(family) === match[1]) return { family, version: match[2]! };
    } catch {
      /* Legacy types remain opaque. */
    }
  return { family: type, version: "" };
}
export function prepareMaterialRelease(
  nodes: readonly Node[],
  node: Node,
  catalog: Catalog,
  family: string,
  version: string,
  name: string,
) {
  const current = materialIdentity(node.type).family;
  const type = "@release/" + encodeURIComponent(family) + "/" + version;
  const source = catalog.find((m) => m.type === node.type);
  if (
    !source ||
    !family.trim() ||
    family !== family.trim() ||
    family.startsWith("@release/") ||
    !name.trim() ||
    !/^[\w.-]+$/.test(version) ||
    catalog.some(
      (m) => m.type === type || (current !== family && materialIdentity(m.type).family === family),
    )
  )
    throw new Error("Invalid or duplicate release");
  const item = cloneMaterialItem(source);
  item.type = type;
  item.name = name.trim();
  const resolved = resolvePartMaterial(node, source, catalog);
  if (node.bitmapLayers && !resolved?.impeller) throw new Error("Unresolved bitmap layers");
  if (item.impeller?.bitmap) delete item.impeller;
  if (node.svgPart !== undefined || node.bitmapLayers) {
    if (node.svgPart && !resolved?.impeller) throw new Error("Unresolved SVG part");
    if (resolved?.impeller)
      item.impeller = cloneMaterialItem({ ...source, impeller: resolved.impeller }).impeller;
    else delete item.impeller;
  }
  if (node.bitmapLayers) item.bitmapLayers = node.bitmapLayers.map((l) => ({ ...l }));
  else delete item.bitmapLayers;
  if (node.frameAsset) item.frameAsset = copyFrameAsset(node.frameAsset);
  else delete item.frameAsset;
  const r = node.motion?.rotation;
  const part = r?.target?.kind === "valve" ? item.valveHandle : item.impeller;
  if (
    part &&
    r?.target &&
    r.target.kind !== "marker" &&
    r.target.partId === part.partId &&
    r.target.version === part.version
  ) {
    Object.assign(part, { pivotX: r.pivotX, pivotY: r.pivotY });
    if (part === item.impeller) {
      Object.assign(part, { rpm: r.rpm, direction: r.direction });
      const def = item.impeller?.svg?.definition;
      if (def && item.impeller?.svg)
        item.impeller.svg.definition = {
          ...def,
          pivotX: r.pivotX,
          pivotY: r.pivotY,
          rpm: r.rpm,
          direction: r.direction,
        };
    }
  }
  const release = cloneMaterialItem(item);
  const affected = nodes.filter((n) => materialIdentity(n.type).family === family).map((n) => n.id);
  return {
    affected,
    type,
    publish(host: MaterialPublisher) {
      if (current === family && !host.canPublish(family)) return false;
      return host.save(cloneMaterialItem(release)) !== false;
    },
  };
}

function parts(material?: Catalog[number]) {
  const entries = new Map<string, string>();
  if (material?.impeller)
    entries.set(material.impeller.partId, material.impeller.svg?.name ?? material.impeller.partId);
  if (material?.valveHandle) entries.set(material.valveHandle.partId, material.valveHandle.partId);
  if (material?.bitmapLayers) entries.set("bitmap-blade", "bitmap-blade");
  return entries;
}
function defaults(
  node: Node,
  source: Catalog[number] | undefined,
  next: Catalog[number],
  reset: boolean,
) {
  const overrides: MaterialOverride[] = [];
  const result: Pick<NodeInstance, "bitmapLayers" | "frameAsset" | "svgPart"> = {};
  for (const key of ["bitmapLayers", "frameAsset", "svgPart"] as const) {
    const local = node[key];
    if (
      local !== undefined &&
      (key === "svgPart" || JSON.stringify(local) !== JSON.stringify(source?.[key]))
    ) {
      overrides.push(key);
      if (!reset) {
        Object.assign(result, { [key]: local });
        continue;
      }
    }
    if (key !== "svgPart" && next[key]) Object.assign(result, { [key]: next[key] });
  }
  return { result, overrides };
}
export function compareMaterialVersions(node: Node, catalog: Catalog, type: string, reset = false) {
  const source = catalog.find((m) => m.type === node.type),
    next = catalog.find((m) => m.type === type);
  if (!next || materialIdentity(node.type).family !== materialIdentity(type).family)
    throw new Error("Unknown material version");
  const a = parts(source),
    b = parts(next);
  const { result, overrides } = defaults(node, source, next, reset);
  const r = node.motion?.rotation,
    t = r?.target;
  const old = resolvePartMaterial(node, source, catalog);
  const candidate = resolvePartMaterial(result, next, catalog);
  const original = t?.kind === "valve" ? old?.valveHandle : old?.impeller;
  const part = t?.kind === "valve" ? candidate?.valveHandle : candidate?.impeller;
  if (t && t.kind !== "marker" && (original?.pivotX !== r.pivotX || original.pivotY !== r.pivotY))
    overrides.push("pivot");
  return {
    added: [...b.keys()].filter((id) => !a.has(id)),
    removed: [...a.keys()].filter((id) => !b.has(id)),
    renamed: [...a.keys()]
      .filter((id) => b.has(id) && a.get(id) !== b.get(id))
      .map((id) => id + " · " + a.get(id) + " → " + b.get(id)),
    overrides,
    blocked: !!(
      (t && t.kind !== "marker" && !part) ||
      (result.svgPart && !candidate?.impeller) ||
      (result.bitmapLayers && !candidate?.impeller)
    ),
    repair: t && t.kind !== "marker" && part && t.partId !== part.partId ? part.partId : undefined,
    part,
    result,
  };
}
export function createAdoptMaterialCommand(
  node: Node,
  catalog: Catalog,
  type: string,
  repair?: string,
  reset = false,
) {
  const diff = compareMaterialVersions(node, catalog, type, reset);
  if (diff.blocked || diff.repair !== repair)
    throw new Error("Confirm part mapping or restore material defaults");
  const before = JSON.stringify(cloneNodeInstance(node));
  const { bitmapLayers, frameAsset, svgPart } = diff.result;
  const assets = {
    ...copyMaterialAssets({ bitmapLayers, frameAsset }),
    ...(svgPart !== undefined ? { svgPart: svgPart ? cloneSvgPart(svgPart) : null } : {}),
  };
  const part = diff.part ? { ...diff.part } : undefined;
  return issueDocumentCommand(
    { type: "node.adopt-material" },
    { id: node.id, type },
    (draft, x) => {
      const n = draft.nodes.find((v) => v.id === x.id);
      if (!n || JSON.stringify(cloneNodeInstance(n)) !== before)
        return {
          domainError: {
            code: "material-stale",
            message: "Refresh material comparison",
            details: {},
          },
        };
      n.type = x.type;
      delete n.svgPart;
      delete n.frameAsset;
      delete n.bitmapLayers;
      Object.assign(n, structuredClone(assets));
      const r = n.motion?.rotation;
      if (r?.target && r.target.kind !== "marker" && part) {
        r.target = { ...r.target, partId: part.partId, version: part.version };
        if (reset || !diff.overrides.includes("pivot")) {
          r.pivotX = part.pivotX;
          r.pivotY = part.pivotY;
        }
      }
      return {};
    },
  );
}

export interface BatchAdoptMaterialSelection {
  readonly nodeId: string;
  readonly repair?: string;
}

export function createBatchAdoptMaterialCommand(
  nodes: readonly Node[],
  selections: readonly BatchAdoptMaterialSelection[],
  catalog: Catalog,
  type: string,
  reset = false,
) {
  if (!selections.length) {
    throw new Error("Select at least one instance to adopt material version");
  }
  const nodesById = new Map(nodes.map((item) => [item.id, item]));
  const plans = selections.map((selection) => {
    const node = nodesById.get(selection.nodeId);
    if (!node) throw new Error("Unknown target node");
    const diff = compareMaterialVersions(node, catalog, type, reset);
    if (diff.blocked || diff.repair !== selection.repair) {
      throw new Error("Confirm part mapping or restore material defaults");
    }
    const { bitmapLayers, frameAsset, svgPart } = diff.result;
    return {
      nodeId: node.id,
      before: JSON.stringify(cloneNodeInstance(node)),
      assets: {
        ...copyMaterialAssets({ bitmapLayers, frameAsset }),
        ...(svgPart !== undefined ? { svgPart: svgPart ? cloneSvgPart(svgPart) : null } : {}),
      },
      part: diff.part ? { ...diff.part } : undefined,
      keepPivot: !reset && diff.overrides.includes("pivot"),
    };
  });

  return issueDocumentCommand(
    { type: "node.adopt-material-batch" },
    { nodeIds: plans.map((plan) => plan.nodeId), type },
    (draft, intent) => {
      for (const plan of plans) {
        const current = draft.nodes.find((candidate) => candidate.id === plan.nodeId);
        if (!current || JSON.stringify(cloneNodeInstance(current)) !== plan.before) {
          return {
            domainError: {
              code: "material-stale",
              message: "Refresh material comparison",
              details: { nodeId: plan.nodeId },
            },
          };
        }
      }
      for (const plan of plans) {
        const current = draft.nodes.find((candidate) => candidate.id === plan.nodeId);
        if (!current) continue;
        current.type = intent.type;
        delete current.svgPart;
        delete current.frameAsset;
        delete current.bitmapLayers;
        Object.assign(current, structuredClone(plan.assets));
        const rotation = current.motion?.rotation;
        if (rotation?.target && rotation.target.kind !== "marker" && plan.part) {
          rotation.target = {
            ...rotation.target,
            partId: plan.part.partId,
            version: plan.part.version,
          };
          if (!plan.keepPivot) {
            rotation.pivotX = plan.part.pivotX;
            rotation.pivotY = plan.part.pivotY;
          }
        }
      }
      return {};
    },
  );
}
