import { hasMotionPart } from "../materials/svgImport";
import {
  motionInputs,
  type MotionDevice,
  type MaterialItem,
  type NodeInstance,
} from "../types/schema";
import type { ReadonlyEditorDocument } from "../commands/types";
import { mechanicalProperties } from "./mechanical";
import type { MotionReport } from "./motionDiagnostics";

type Kind = keyof NonNullable<NodeInstance["motion"]> | "flow";
export function motionKey(node: string, kind: Kind, id = "") {
  return JSON.stringify([node, kind, id]);
}
export type MotionRow = {
  key: string;
  nodeId: string;
  object: string;
  layer: string;
  kind: Kind;
  eventId?: string;
  detail: string;
  fields: [string, string, string][];
  devices: [string, string][];
  enabled: boolean;
  status: "pending" | "error" | "enabled" | "disabled" | "active";
  playback?: string;
};
export function canEnableMotion(row: MotionRow) {
  return !row.enabled && row.status !== "error" && row.status !== "pending";
}
type Input = { device?: MotionDevice; propertyId?: string };
export function listMotionRules(
  doc: ReadonlyEditorDocument,
  materials?: readonly (Pick<MaterialItem, "type" | "impeller" | "valveHandle" | "svgStaticOnly"> &
    Partial<Pick<MaterialItem, "defaultVisual">>)[],
  inspect?: (id: string) => MotionReport | undefined,
) {
  const rows: MotionRow[] = [];
  const { bindings, connections } = doc.dataSources;
  const nodes = new Map(doc.nodes.map((n) => [n.id, n]));
  for (const n of doc.nodes) {
    const m = n.motion,
      g = n.geometryData;
    const owner = Object.prototype.hasOwnProperty.call(bindings, n.id) ? bindings[n.id] : undefined;
    const report = (m || g) && inspect?.(n.id);
    function add(
      kind: Kind,
      enabled: boolean,
      detail = "",
      inputs: Input[] = [],
      id = "",
      invalid = false,
      pending = false,
      playback?: string,
    ) {
      const fields = new Map<string, [string, string, string]>(),
        devices = new Map<string, [string, string]>();
      for (const input of inputs) {
        const device = input.device ?? owner;
        if (!device || !input.propertyId) pending = true;
        if (device && !Object.prototype.hasOwnProperty.call(connections, device.connectionId))
          invalid = true;
        const pair: [string, string] = [device?.connectionId ?? "", device?.deviceId ?? ""];
        devices.set(JSON.stringify(pair), pair);
        const field: [string, string, string] = [...pair, input.propertyId ?? ""];
        fields.set(JSON.stringify(field), field);
      }
      if (!devices.size && owner) devices.set("owner", [owner.connectionId, owner.deviceId]);
      if (report?.activeEffects?.includes(id ? kind + ":" + id : kind)) playback = "active";
      const status =
        invalid || playback === "missingPart" || playback === "degraded"
          ? "error"
          : pending
            ? "pending"
            : !enabled
              ? "disabled"
              : ["playing", "positioned", "active"].includes(playback ?? "")
                ? "active"
                : "enabled";
      rows.push({
        key: motionKey(n.id, kind, id),
        nodeId: n.id,
        object: n.name + " · " + n.id,
        layer: String(n.visual.zIndex),
        kind,
        ...(kind === "events" ? { eventId: id } : {}),
        detail,
        fields: [...fields.values()],
        devices: [...devices.values()],
        enabled,
        status,
        playback,
      });
    }
    const rot = m?.rotation;
    if (rot) {
      const t = rot.target,
        material = materials?.find((x) => x.type === n.type);
      const invalid =
        !!materials && !!t && t.kind !== "marker" && !hasMotionPart(n, material, t, materials);
      add(
        "rotation",
        rot.enabled,
        t?.kind ?? "",
        motionInputs({ rotation: rot }).filter((i) => !!i.propertyId),
        "",
        invalid,
        rot.parameterPending ||
          (t?.kind === "valve" &&
            rot.parameter?.source === "linear" &&
            !rot.parameter.propertyId) ||
          (!!rot.feedback && (rot.feedback.running === undefined || !rot.feedback.propertyId)),
        report?.rotation?.status,
      );
    }
    for (const s of m?.styles ?? [])
      add(
        "styles",
        s.enabled,
        s.name,
        [s],
        s.id,
        false,
        false,
        report?.styles.find((x) => x.id === s.id)?.status,
      );
    if (m?.rangeFill) add("rangeFill", m.rangeFill.enabled, m.rangeFill.kind, [m.rangeFill]);
    if (m?.mechanical)
      add(
        "mechanical",
        m.mechanical.enabled,
        m.mechanical.kind,
        mechanicalProperties(m.mechanical).map((propertyId) => ({
          propertyId,
          device: m.mechanical?.device,
        })),
      );
    if (m?.transform)
      [m.transform, ...(m.transform.additional ?? [])].forEach((t, i) =>
        add("transform", t.enabled, t.kind, [], String(i)),
      );
    if (m?.emphasis) add("emphasis", m.emphasis.enabled !== false, m.emphasis.kind);
    if (m?.travel) {
      const t = m.travel;
      const path = nodes.get(t.pathId);
      add("travel", t.enabled, t.pathId, t.mode === "measured" ? [t] : [], "", !path?.geometryData);
    }
    if (m?.trace) add("trace", m.trace.enabled !== false);
    for (const e of m?.events ?? []) {
      const source = nodes.get(e.sourceId ?? n.id);
      add(
        "events",
        e.enabled !== false,
        [e.event, e.effect, e.name, e.sourceId, e.sourceRuleId, e.id].filter(Boolean).join(" · "),
        [],
        e.id,
        !source ||
          (!!e.sourceRuleId && !source.motion?.events?.some((rule) => rule.id === e.sourceRuleId)),
      );
    }
    if (g && (g.flowEnabled !== undefined || g.flowBinding || g.flowSpeedBinding || g.flowStyle))
      add(
        "flow",
        !!g.flowEnabled,
        g.flowStyle?.kind,
        [g.flowBinding, g.flowSpeedBinding]
          .filter((x) => !!x)
          .map((x) => ({ device: x, propertyId: x.propertyId })),
        "",
        false,
        g.flowPending ||
          ((g.flowSpeedMode === "signed" || g.flowSpeedMode === "value") && !g.flowSpeedBinding),
      );
  }
  return rows;
}
