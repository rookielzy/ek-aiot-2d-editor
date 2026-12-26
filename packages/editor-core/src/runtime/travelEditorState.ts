import type { DeepReadonly, ReadonlyEditorDocument } from "../commands/types";
import { hasControlChars } from "../data-sources/json";
import { supportsBodyTransform, type NodeInstance, type PathTravel } from "../types/schema";

export interface TravelEditorOptions {
  movableNodes: readonly DeepReadonly<NodeInstance>[];
  pathNodes: readonly DeepReadonly<NodeInstance>[];
  connections: readonly { id: string; name: string }[];
}

export interface TravelDraft {
  nodeId: string;
  pathId: string;
  pathMissing: boolean;
  mode: "measured" | "demo";
  offset: number;
  end: number;
  follow: boolean;
  enabled: boolean;
  connectionId: string;
  deviceId: string;
  propertyId: string;
  max: number;
  durationMs: number;
  loop: boolean;
}

export type TravelDraftErrorCode =
  | "missing_path"
  | "invalid_offset"
  | "invalid_end"
  | "invalid_duration"
  | "missing_connection"
  | "invalid_device"
  | "invalid_property"
  | "invalid_max";

export type BuildTravelRuleResult =
  | { ok: true; rule: PathTravel }
  | { ok: false; errors: readonly TravelDraftErrorCode[] };

function isFiniteInRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

export function listTravelEditorOptions(doc: ReadonlyEditorDocument): TravelEditorOptions {
  return {
    movableNodes: doc.nodes.filter((node) => supportsBodyTransform(node.type)),
    pathNodes: doc.nodes.filter((node) => Boolean(node.geometryData)),
    connections: Object.values(doc.dataSources.connections).map((connection) => ({
      id: connection.id,
      name: connection.name,
    })),
  };
}

export function createTravelDraft(doc: ReadonlyEditorDocument, nodeId: string): TravelDraft {
  const options = listTravelEditorOptions(doc);
  const node = doc.nodes.find((candidate) => candidate.id === nodeId);
  const prior = node?.motion?.travel;
  const measured = prior?.mode === "measured" ? prior : undefined;
  const demo = prior?.mode === "demo" ? prior : undefined;
  const binding = Object.prototype.hasOwnProperty.call(doc.dataSources.bindings, nodeId)
    ? doc.dataSources.bindings[nodeId]
    : undefined;
  const device = measured?.device ?? binding;
  const pathExists = prior?.pathId
    ? options.pathNodes.some((pathNode) => pathNode.id === prior.pathId)
    : false;
  const pathMissing = Boolean(prior?.pathId && !pathExists);

  return {
    nodeId,
    // Keep pathId empty when prior path is missing so authors must explicitly pick a replacement.
    pathId: pathMissing ? "" : pathExists ? prior!.pathId : (options.pathNodes[0]?.id ?? ""),
    pathMissing,
    mode: prior?.mode ?? "measured",
    offset: prior?.offset ?? 0,
    end: prior?.end ?? 100,
    follow: prior?.follow ?? true,
    enabled: measured && !measured.device ? true : (prior?.enabled ?? true),
    connectionId: device?.connectionId ?? options.connections[0]?.id ?? "",
    deviceId: device?.deviceId ?? "",
    propertyId: measured?.propertyId ?? "",
    max: measured?.max ?? 100,
    durationMs: demo?.durationMs ?? 5000,
    loop: demo?.loop ?? false,
  };
}

export function buildTravelRule(
  draft: TravelDraft,
  prior?: DeepReadonly<PathTravel>,
): BuildTravelRuleResult {
  const errors: TravelDraftErrorCode[] = [];
  const pathId = draft.pathId.trim();
  if (!pathId) errors.push("missing_path");
  if (!isFiniteInRange(draft.offset, -100000, 100000)) errors.push("invalid_offset");
  if (!isFiniteInRange(draft.end, 0, 100)) errors.push("invalid_end");

  const enabled = prior?.mode === "measured" && !prior.device ? true : draft.enabled;

  if (draft.mode === "demo") {
    if (!isFiniteInRange(draft.durationMs, 100, 86400000)) errors.push("invalid_duration");
    if (errors.length > 0) return { ok: false, errors };
    return {
      ok: true,
      rule: {
        mode: "demo",
        enabled,
        pathId,
        offset: draft.offset,
        end: draft.end,
        follow: draft.follow,
        durationMs: draft.durationMs,
        loop: draft.loop,
      },
    };
  }

  const connectionId = draft.connectionId.trim();
  const deviceId = draft.deviceId.trim();
  const propertyId = draft.propertyId.trim();

  if (!connectionId) errors.push("missing_connection");
  if (!deviceId || hasControlChars(deviceId) || deviceId.includes(":")) {
    errors.push("invalid_device");
  }
  if (!propertyId || hasControlChars(propertyId) || propertyId.includes(":")) {
    errors.push("invalid_property");
  }
  if (!Number.isFinite(draft.max) || draft.max <= 0) {
    errors.push("invalid_max");
  }

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    rule: {
      mode: "measured",
      enabled,
      pathId,
      offset: draft.offset,
      end: draft.end,
      follow: draft.follow,
      device: { connectionId, deviceId },
      propertyId,
      max: draft.max,
    },
  };
}
