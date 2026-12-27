import { hasMotionPart } from "../materials/svgImport";
import { flowKeys } from "../types/schema";
import { createUuid } from "@ek-aiot/uuid";
import { discoverDeviceRealtimeProperties } from "../data-sources/runtime-bridge";
import type { DataDeviceRealtimeItem } from "../data-sources/device-response";
import type {
  MotionEntry,
  EditorDocument,
  PathStyle,
  MotionDevice,
  NodeInstance,
} from "../types/schema";
import { leaves } from "../runtime/conditions";
import type { listMotionRules } from "../runtime/motionManager";
import { issueDocumentCommand } from "./commandIssuer";
import {
  cloneEditorDocument,
  areEditorDocumentsEqual,
  validateEditorDocument,
} from "./documentValue";
import type { ReadonlyEditorDocument, DocumentCommand } from "./types";

type Motion = NonNullable<NodeInstance["motion"]>;
export type CopyOptions = {
  mode?: "adapt" | "visual" | "full";
  merge?: "append" | "replace" | "overwrite";
  mapping?: ReadonlyMap<string, string>;
};
export type CopyIssue = {
  code: "conflict" | "part" | "invalid" | "missing" | "pending" | "type" | "unit" | "enum";
  detail?: string;
};
type Input = { device?: MotionDevice; propertyId?: string };
export type DeviceLookup = (connection: string, device: string) => DataDeviceRealtimeItem | null;
type Materials = NonNullable<Parameters<typeof listMotionRules>[1]>;
type Field = ReturnType<typeof discoverDeviceRealtimeProperties>[number];

export function fieldMismatch(a: Field, b: Field) {
  if (a.valueType !== b.valueType) return "type";
  if (a.unit !== b.unit) return "unit";
  if (
    a.enumEntries.length !== b.enumEntries.length ||
    !a.enumEntries.every((e) => b.enumEntries.some((x) => x.value === e.value && x.desc === e.desc))
  )
    return "enum";
  return "";
}
function mergeRules<T extends { id: string; name?: string }>(
  old: T[],
  added: T[],
  replace: boolean,
) {
  const result = [...old];
  for (const item of added) {
    const index = replace
      ? result.findIndex((r) => (r.name ?? r.id) === (item.name ?? item.id))
      : -1;
    if (index >= 0) result[index] = { ...item, id: result[index]!.id };
    else {
      const base = item.id;
      let i = 1;
      while (result.some((r) => r.id === item.id)) item.id = base + "-" + i++;
      result.push(item);
    }
  }
  return result;
}
function mergeMotion(
  previous: Motion = {},
  m: Motion,
  merge: CopyOptions["merge"],
  issues: CopyIssue[],
) {
  if (merge === "overwrite") return m;
  for (const k of ["rotation", "rangeFill", "travel", "trace", "emphasis", "mechanical"] as const)
    if (m[k] && previous[k] && merge === "append") issues.push({ code: "conflict", detail: k });
  if (m.styles) m.styles = mergeRules(previous.styles ?? [], m.styles, merge === "replace");
  if (m.events) m.events = mergeRules(previous.events ?? [], m.events, merge === "replace");
  if (m.transform && previous.transform) {
    const { additional, ...first } = m.transform;
    const { additional: existing, ...head } = previous.transform;
    const rules = [head, ...(existing ?? [])];
    const replaced = new Set<number>();
    for (const rule of [first, ...(additional ?? [])]) {
      const i =
        merge === "replace"
          ? rules.findIndex((r, index) => r.kind === rule.kind && !replaced.has(index))
          : -1;
      if (i >= 0) {
        rules[i] = rule;
        replaced.add(i);
      } else {
        replaced.add(rules.length);
        rules.push(rule);
      }
    }
    const [primary, ...tail] = rules;
    m.transform = tail.length ? { ...primary!, additional: tail } : primary!;
  }
  return { ...previous, ...m };
}

export function hasMotionFlow(n: {
  readonly geometryData?: import("./types").DeepReadonly<PathStyle>;
}) {
  const g = n.geometryData;
  return (
    !!g && (g.flowEnabled !== undefined || !!g.flowStyle || !!g.flowBinding || !!g.flowSpeedBinding)
  );
}
export function planMotionCopy(
  document: ReadonlyEditorDocument,
  sourceId: string,
  materials: Materials,
  lookup: DeviceLookup,
  options: CopyOptions = {},
) {
  const snapshot = cloneEditorDocument(document);
  const source = snapshot.nodes.find((n) => n.id === sourceId);
  if (!source || (!source.motion && !hasMotionFlow(source)))
    throw new Error("Missing motion source");

  return buildPlan(
    snapshot,
    source,
    snapshot.dataSources.bindings[sourceId],
    materials,
    lookup,
    options,
  );
}

function preserveInputs(next: Motion, old: Motion, issues: CopyIssue[]) {
  function keep(input: Input | undefined, prior: Input | undefined) {
    if (!input || !prior) return;
    if (prior.device) input.device = { ...prior.device };
    else delete input.device;
  }
  const r = next.rotation,
    prev = old.rotation;
  if (r && prev) {
    if (r.target?.kind === "impeller" && prev.target?.kind === "impeller") {
      // A template changes behavior. Each subscriber owns its adopted part.
      r.target = { ...prev.target };
      r.pivotX = prev.pivotX;
      r.pivotY = prev.pivotY;
    }
    keep(r.feedback, prev.feedback);
    keep(r.directionInput, prev.directionInput);
    if (r.parameter?.source !== "constant" && prev.parameter?.source !== "constant")
      keep(r.parameter, prev.parameter);
    if (r.target?.kind === "valve" && prev.target?.kind === "valve") {
      r.target.partId = prev.target.partId;
      r.target.version = prev.target.version;
      r.pivotX = prev.pivotX;
      r.pivotY = prev.pivotY;
      keep(r.target, prev.target);
    }
    if (r.conditions && prev.conditions) {
      const prior = leaves(prev.conditions);
      if (
        leaves(r.conditions).some(
          (x, i) =>
            prior[i] &&
            (x.device.connectionId !== prior[i]!.device.connectionId ||
              x.device.deviceId !== prior[i]!.device.deviceId),
        )
      )
        issues.push({ code: "conflict", detail: "conditions" });
    }
  }
  if (next.travel?.mode === "measured" && old.travel?.mode === "measured")
    keep(next.travel, old.travel);
  keep(next.rangeFill, old.rangeFill);
  keep(next.mechanical, old.mechanical);
  for (const style of next.styles ?? [])
    keep(
      style,
      old.styles?.find((x) => x.id === style.id),
    );
}
function buildPlan(
  snapshot: EditorDocument,
  source: { motion?: Motion; geometryData?: PathStyle },
  owner: MotionDevice | undefined,
  materials: Materials,
  lookup: DeviceLookup,
  options: CopyOptions,
  entry?: MotionEntry,
  previousVersion?: string,
) {
  const { bindings } = snapshot.dataSources;
  const publishing = previousVersion !== undefined;

  const { mode = "adapt", merge = "append", mapping } = options;
  const fields = new Map<string, readonly Field[]>();
  function find(device: MotionDevice | undefined, key: string) {
    if (!device) return;
    const id = JSON.stringify([device.connectionId, device.deviceId]);
    if (!fields.has(id)) {
      const data = lookup(device.connectionId, device.deviceId);
      fields.set(
        id,
        data?.deviceId === device.deviceId ? discoverDeviceRealtimeProperties(data) : [],
      );
    }
    return fields.get(id)?.find((f) => f.key === key);
  }
  const local = new Set<string>(),
    external = new Set<string>();
  const changes = new Map<string, NodeInstance>();
  const rows = snapshot.nodes
    .filter((n) =>
      publishing
        ? n.motionTemplate?.id === entry?.id && n.motionTemplate?.version === previousVersion
        : n !== source,
    )
    .map((target) => {
      const issues: CopyIssue[] = [];
      const dest = bindings[target.id];
      const m: Motion = structuredClone(source.motion ?? {});
      if (publishing && target.motion) preserveInputs(m, target.motion, issues);
      function checkExternal(from: MotionDevice | undefined, key: string) {
        external.add([from?.connectionId, from?.deviceId, key].join(" / "));
        if (!from || !find(from, key)) issues.push({ code: "missing", detail: key });
      }
      function adaptInput(input: Input) {
        const key = input.propertyId;
        if (!key) {
          issues.push({ code: "pending" });
          return;
        }
        const from = input.device ?? owner;
        if (input.device || mode === "full") {
          checkExternal(from, key);
          if (from) input.device = { connectionId: from.connectionId, deviceId: from.deviceId };
          return;
        }
        local.add(key);
        const next = mapping?.get(key) || key;
        const a = find(owner, key),
          b = find(dest, next);
        const issue = a && b ? fieldMismatch(a, b) : "missing";
        if (issue) issues.push({ code: issue, detail: next });
        input.propertyId = next;
      }
      const r = m.rotation;
      if (r) {
        const t = r.target;
        if (t && t.kind !== "marker") {
          const material = materials.find((x) => x.type === target.type);
          if (!hasMotionPart(target, material, t, materials))
            issues.push({ code: "part", detail: t.partId });
        }
        if (
          mode === "visual" &&
          (r.feedback ||
            r.conditions ||
            r.directionInput ||
            (r.parameter && r.parameter.source !== "constant"))
        ) {
          r.enabled = false;
          delete r.conditions;
          delete r.trigger;
          delete r.directionInput;
          delete r.parameterPending;
          delete r.fallback;
          if (t?.kind === "valve") {
            delete t.device;
            delete t.closedPropertyId;
            if (r.parameter?.source === "linear") {
              delete r.parameter.device;
              r.parameter.propertyId = "";
            }
          } else {
            r.feedback = {};
            if (r.parameter?.source !== "constant") delete r.parameter;
          }
        } else {
          if (r.feedback) adaptInput(r.feedback);
          if (r.parameter && r.parameter.source !== "constant") adaptInput(r.parameter);
        }
        if (r.directionInput) adaptInput(r.directionInput);
        if (r.conditions)
          for (const leaf of leaves(r.conditions)) checkExternal(leaf.device, leaf.propertyId);
        if (t?.kind === "valve" && t.closedPropertyId) {
          const input: Input = { device: t.device, propertyId: t.closedPropertyId };
          adaptInput(input);
          t.closedPropertyId = input.propertyId!;
          if (input.device) t.device = input.device;
        }
      }
      for (const rule of [...(m.styles ?? []), ...(m.rangeFill ? [m.rangeFill] : [])]) {
        if (mode === "visual") {
          rule.enabled = false;
          delete rule.device;
          rule.propertyId = "";
        } else adaptInput(rule);
      }
      if (m.travel) {
        if (
          !snapshot.nodes.some((n) => n.id === m.travel?.pathId && n.geometryData) &&
          mode !== "visual"
        )
          issues.push({ code: "missing", detail: m.travel.pathId });
        if (m.travel.mode === "measured") {
          if (mode === "visual") {
            const { pathId, follow, end, offset, max } = m.travel;
            m.travel = {
              mode: "measured",
              pathId,
              follow,
              end,
              offset,
              max,
              enabled: false,
              propertyId: "",
            };
          } else adaptInput(m.travel);
        }
      }
      const mech = m.mechanical;
      if (mech) {
        if (mode === "visual") {
          mech.enabled = false;
          delete mech.device;
        }
        function remap(key: string) {
          if (mode === "visual") return "";
          const input: Input = { propertyId: key, device: mech?.device };
          adaptInput(input);
          if (input.device && mech) mech.device = input.device;
          return input.propertyId!;
        }
        mech.propertyId = remap(mech.propertyId);
        if (mech.kind === "compressor") mech.loadPropertyId = remap(mech.loadPropertyId);
        if (mech.kind === "dryer") mech.faultPropertyId = remap(mech.faultPropertyId);
        if (mech.kind === "belt" && mech.speedPropertyId)
          mech.speedPropertyId = remap(mech.speedPropertyId);
      }
      for (const event of m.events ?? [])
        if (event.sourceId) {
          if (mode === "visual") {
            delete event.sourceId;
            delete event.sourceRuleId;
            event.enabled = false;
          } else {
            external.add(event.sourceId);
            if (!snapshot.nodes.some((n) => n.id === event.sourceId))
              issues.push({ code: "missing", detail: event.sourceId });
          }
        }
      const candidate = structuredClone(target);

      if (entry?.kind === "template")
        candidate.motionTemplate = { id: entry.id, version: entry.version };
      else if (entry || merge === "overwrite") delete candidate.motionTemplate;
      const motion = mergeMotion(target.motion, m, merge, issues);
      if (Object.keys(motion).length) candidate.motion = motion;
      else delete candidate.motion;
      const geometry = candidate.geometryData;
      if (geometry && (merge === "overwrite" || hasMotionFlow(source)))
        for (const key of flowKeys) delete geometry[key];
      if (hasMotionFlow(source)) {
        const g = structuredClone(source.geometryData!);
        if (publishing)
          for (const key of ["flowBinding", "flowSpeedBinding"] as const) {
            const prior = target.geometryData?.[key];
            if (prior && g[key]) g[key] = { ...prior, propertyId: g[key].propertyId };
          }
        if (!geometry) issues.push({ code: "invalid", detail: "flow" });
        else {
          if (merge === "append" && hasMotionFlow(target))
            issues.push({ code: "conflict", detail: "flow" });
          for (const key of flowKeys)
            if (g[key] !== undefined) Object.assign(geometry, { [key]: g[key] });
          if (mode === "visual" && (g.flowBinding || g.flowSpeedBinding)) {
            if (g.flowBinding) geometry.flowPending = true;
            delete geometry.flowBinding;
            delete geometry.flowSpeedBinding;
            geometry.flowEnabled = false;
          } else
            for (const binding of [g.flowBinding, g.flowSpeedBinding])
              if (binding) checkExternal(binding, binding.propertyId);
        }
      }
      if (!issues.length) {
        const checked = validateEditorDocument({
          ...snapshot,
          nodes: [candidate],
          topologicalConnections: [],
          dataSources: { ...snapshot.dataSources, bindings: dest ? { [target.id]: dest } : {} },
        });
        if (!checked.ok) issues.push({ code: "invalid", detail: checked.error.path });
        else changes.set(target.id, candidate);
      }
      return {
        id: target.id,
        name: target.name,
        device: dest ? [dest.connectionId, dest.deviceId].join(" / ") : undefined,
        issues,
      };
    });
  const subscribers = publishing ? rows.map((r) => r.id) : [];
  return {
    rows,
    local: [...local],
    external: [...external],
    entry: entry
      ? { id: entry.id, version: entry.version, name: entry.name, kind: entry.kind }
      : undefined,
    candidate(id: string): Readonly<NodeInstance> | undefined {
      const candidate = changes.get(id);
      return candidate ? structuredClone(candidate) : undefined;
    },
    command(ids: string[] = subscribers, skipped?: "keepPrevious"): DocumentCommand {
      return issueDocumentCommand({ type: "node.motion.copy" }, { ids }, (draft, intent) => {
        const selected = new Set(intent.ids);
        if (
          !selected.size ||
          (publishing && skipped !== "keepPrevious" && selected.size !== subscribers.length) ||
          !areEditorDocumentsEqual(snapshot, draft) ||
          intent.ids.some((id) => !changes.has(id))
        )
          return {
            domainError: {
              code: "motion-copy-invalid",
              message: "Refresh motion copy preview",
              details: {},
            },
          };

        if (publishing && entry) {
          const library = draft.canvas.motion!.library!;
          draft.canvas.motion!.library = library.map((x) =>
            x.id === entry.id ? structuredClone(entry) : x,
          );
        }
        for (const n of draft.nodes)
          if (selected.has(n.id)) {
            const candidate = structuredClone(changes.get(n.id)!);
            if (candidate.motionTemplate) n.motionTemplate = candidate.motionTemplate;
            else delete n.motionTemplate;
            if (candidate.motion) n.motion = candidate.motion;
            else delete n.motion;
            if (candidate.geometryData) n.geometryData = candidate.geometryData;
          }
        return {};
      });
    },
  };
}

function capture(
  doc: EditorDocument,
  node: NodeInstance,
  id: string,
  version: string,
  name: string,
  kind: MotionEntry["kind"],
) {
  const entry: MotionEntry = { id, version, name, kind, type: node.type };
  const owner = doc.dataSources.bindings[node.id];
  if (owner) entry.device = { connectionId: owner.connectionId, deviceId: owner.deviceId };
  if (node.motion) entry.motion = structuredClone(node.motion);
  if (hasMotionFlow(node)) {
    entry.flow = {};
    for (const key of flowKeys) {
      const value = node.geometryData![key];
      if (value !== undefined) Object.assign(entry.flow, { [key]: structuredClone(value) });
    }
  }
  return entry;
}
export function saveMotionEntry(
  nodeId: string,
  name: string,
  kind: MotionEntry["kind"],
  identity?: { id?: string; version?: string },
) {
  return issueDocumentCommand(
    { type: "node.motion.save" },
    {
      nodeId,
      name: name.trim(),
      kind,
      id: identity?.id ?? createUuid(),
      version: identity?.version ?? createUuid(),
    },
    (draft, x) => {
      const node = draft.nodes.find((n) => n.id === x.nodeId);
      if (!node || !x.name || (!node.motion && !hasMotionFlow(node)))
        return {
          domainError: {
            code: "motion-source-invalid",
            message: "Missing motion or name",
            details: {},
          },
        };
      const motion = (draft.canvas.motion ??= { purpose: "monitoring" });
      motion.library = [
        ...(motion.library ?? []),
        capture(draft, node, x.id, x.version, x.name, x.kind),
      ];
      if (x.kind === "template") node.motionTemplate = { id: x.id, version: x.version };
      return { output: { entryId: x.id, version: x.version } };
    },
  );
}
export function detachMotionTemplate(nodeId: string) {
  return issueDocumentCommand({ type: "node.motion.detach" }, { nodeId }, (draft, x) => {
    const node = draft.nodes.find((n) => n.id === x.nodeId);
    if (node) delete node.motionTemplate;
    return {};
  });
}
export function deleteMotionEntry(entryId: string) {
  return issueDocumentCommand({ type: "node.motion.delete-entry" }, { entryId }, (draft, x) => {
    const library = draft.canvas.motion?.library;
    if (!library?.length) return {};
    const next = library.filter((entry) => entry.id !== x.entryId);
    if (next.length === library.length) return {};
    if (next.length) draft.canvas.motion!.library = next;
    else delete draft.canvas.motion!.library;
    return {};
  });
}
export function planMotionEntry(
  document: ReadonlyEditorDocument,
  id: string,
  materials: Materials,
  lookup: DeviceLookup,
  publishFrom?: string,
  options: CopyOptions = {},
) {
  const doc = cloneEditorDocument(document);
  const saved = doc.canvas.motion?.library?.find((x) => x.id === id);
  if (!saved) throw new Error("Missing motion entry");
  let entry = structuredClone(saved) as MotionEntry;
  if (publishFrom !== undefined) {
    const source = doc.nodes.find((n) => n.id === publishFrom);
    if (
      !source ||
      saved.kind !== "template" ||
      source.motionTemplate?.id !== id ||
      source.motionTemplate.version !== saved.version ||
      (!source.motion && !hasMotionFlow(source))
    )
      throw new Error("Invalid motion template source");
    entry = capture(doc, source, id, createUuid(), saved.name, saved.kind);
  }
  return buildPlan(
    doc,
    { motion: entry.motion, geometryData: entry.flow },
    entry.device,
    materials,
    lookup,
    { merge: "overwrite", ...options },
    entry,
    publishFrom === undefined ? undefined : saved.version,
  );
}

export interface MotionTemplateReferenceSummary {
  nodeId: string;
  object: string;
  id: string;
  name: string;
  status: "missing" | "linked" | "conflict";
}

export function motionReferences(doc: ReadonlyEditorDocument): MotionTemplateReferenceSummary[] {
  const library = new Map(doc.canvas.motion?.library?.map((x) => [x.id, x]));
  return doc.nodes.flatMap((node) => {
    const ref = node.motionTemplate;
    if (!ref) return [];
    const entry = library.get(ref.id);
    const status = !entry
      ? "missing"
      : entry.kind === "template" && entry.version === ref.version
        ? "linked"
        : "conflict";
    return [
      { nodeId: node.id, object: node.name, id: ref.id, name: entry?.name ?? ref.id, status },
    ];
  });
}

export interface MotionLibraryEntryProjection {
  entry: import("./types").DeepReadonly<MotionEntry>;
  linkedRefs: readonly MotionTemplateReferenceSummary[];
  conflictRefs: readonly MotionTemplateReferenceSummary[];
  totalRefCount: number;
  publishCandidateNodeIds: readonly string[];
  hasConflict: boolean;
}

export interface MotionLibraryWorkbenchProjection {
  templates: readonly MotionLibraryEntryProjection[];
  presets: readonly MotionLibraryEntryProjection[];
  orphanRefs: readonly MotionTemplateReferenceSummary[];
  allRefs: readonly MotionTemplateReferenceSummary[];
  issueCount: number;
}

export function projectMotionLibraryWorkbench(
  doc: ReadonlyEditorDocument,
): MotionLibraryWorkbenchProjection {
  const library = doc.canvas.motion?.library ?? [];
  const allRefs = motionReferences(doc);
  const nodesById = new Map(doc.nodes.map((node) => [node.id, node]));
  const templates: MotionLibraryEntryProjection[] = [];
  const presets: MotionLibraryEntryProjection[] = [];

  for (const entry of library) {
    const refs = allRefs.filter((ref) => ref.id === entry.id);
    const linkedRefs = refs.filter((ref) => ref.status === "linked");
    const conflictRefs = refs.filter((ref) => ref.status === "conflict");
    const publishCandidateNodeIds =
      entry.kind === "template"
        ? linkedRefs
            .filter((ref) => {
              const node = nodesById.get(ref.nodeId);
              return Boolean(node && (node.motion || hasMotionFlow(node)));
            })
            .map((ref) => ref.nodeId)
        : [];
    const projected: MotionLibraryEntryProjection = {
      entry,
      linkedRefs,
      conflictRefs,
      totalRefCount: refs.length,
      publishCandidateNodeIds,
      hasConflict: conflictRefs.length > 0,
    };
    if (entry.kind === "template") templates.push(projected);
    else presets.push(projected);
  }

  const orphanRefs = allRefs.filter((ref) => ref.status === "missing");
  const issueCount = allRefs.filter((ref) => ref.status !== "linked").length;

  return {
    templates,
    presets,
    orphanRefs,
    allRefs,
    issueCount,
  };
}
