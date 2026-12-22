import { discoverDeviceRealtimeProperties } from "../data-sources/runtime-bridge";
import type { DataDeviceRealtimeItem } from "../data-sources/device-response";
import type { MotionDevice, NodeInstance } from "../types/schema";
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
type CopyIssue = {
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
  for (const k of ["rotation", "rangeFill", "trace", "emphasis", "mechanical"] as const)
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

const flowKeys = [
  "flowPending",
  "flowEnabled",
  "flowStyle",
  "flowBinding",
  "flowSpeedBinding",
  "flowSpeedMode",
  "flowSpeed",
  "flowActiveValues",
  "flowReverseValues",
  "signedFlow",
] as const;
function hasFlow(n: NodeInstance) {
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
  if (!source || (!source.motion && !hasFlow(source))) throw new Error("Missing motion source");
  const { bindings } = snapshot.dataSources;
  const owner = bindings[sourceId];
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
    .filter((n) => n !== source)
    .map((target) => {
      const issues: CopyIssue[] = [];
      const dest = bindings[target.id];
      const m: Motion = structuredClone(source.motion ?? {});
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
          const part = t.kind === "valve" ? material?.valveHandle : material?.impeller;
          if (!part || part.partId !== t.partId || part.version !== t.version)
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
      const motion = mergeMotion(target.motion, m, merge, issues);
      if (Object.keys(motion).length) candidate.motion = motion;
      else delete candidate.motion;
      const geometry = candidate.geometryData;
      if (geometry && (merge === "overwrite" || hasFlow(source)))
        for (const key of flowKeys) delete geometry[key];
      if (hasFlow(source)) {
        const g = source.geometryData!;
        if (!geometry) issues.push({ code: "invalid", detail: "flow" });
        else {
          if (merge === "append" && hasFlow(target))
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
  return {
    rows,
    local: [...local],
    external: [...external],
    command(ids: string[]): DocumentCommand {
      return issueDocumentCommand({ type: "node.motion.copy" }, { ids }, (draft, intent) => {
        const selected = new Set(intent.ids);
        if (
          !selected.size ||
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
        for (const n of draft.nodes)
          if (selected.has(n.id)) {
            const candidate = structuredClone(changes.get(n.id)!);
            if (candidate.motion) n.motion = candidate.motion;
            else delete n.motion;
            if (candidate.geometryData) n.geometryData = candidate.geometryData;
          }
        return {};
      });
    },
  };
}
