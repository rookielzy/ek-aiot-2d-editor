import { isFlowStyle } from "../runtime/pathEffects";
import { cloneSignedFlow, parseSignedFlow } from "../runtime/signedFlow";
import { hasStandardDeviceEndpoints } from "../data-sources/device-realtime";
import { hasControlChars, isPlainRecord, isUnsafeObjectKey } from "../data-sources/json";
import type {
  NodeInstance,
  PipeDataFieldBinding,
  PipeFlowControlValue,
  PipeGeometryData,
  PipePoint,
} from "../types/schema";
import { MIN_NODE_SIZE } from "../utils/render";
import { issueDocumentCommand } from "./commandIssuer";
import {
  allocateCommandIdentity,
  commandInputTypeError,
  projectClampedNumber,
  requireNonBlankIdentity,
  type JsonIntentProjection,
} from "./contentCommandSupport";
import { DataSourceCommandErrorCode } from "./dataSourceCommands";
import type { DeepReadonly, DocumentCommand } from "./types";

const DEFAULT_PIPE_NAME = "Pipe";

export type AddPipeCommandInput = {
  readonly points: readonly PipePoint[];
  readonly name?: string;
  readonly fallbackName?: string;
};

export type AddPipeCommandOutput = { readonly pipeId: string };

export type UpdatePipeGeometryCommandInput = {
  readonly id: string;
  readonly pointsWorld: readonly PipePoint[];
};

export type PipeStylePatch = Partial<
  Pick<
    PipeGeometryData,
    | "dashed"
    | "cornerRadius"
    | "arrowStart"
    | "arrowEnd"
    | "flowEnabled"
    | "flowActiveValues"
    | "flowReverseValues"
    | "flowStyle"
    | "signedFlow"
    | "flowSpeedMode"
    | "flowSpeed"
  >
> & {
  flowBinding?: PipeDataFieldBinding | null;
  flowSpeedBinding?: PipeDataFieldBinding | null;
};

export type UpdatePipeStyleCommandInput = {
  readonly id: string;
  readonly patch: PipeStylePatch;
};

type ProjectedPipeGeometry = {
  visual: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  localPoints: Array<{ x: number; y: number }>;
};

type AddPipeIntent = {
  readonly pipe: {
    readonly id: string;
    readonly name: string;
    readonly geometry: ProjectedPipeGeometry;
  } | null;
};

type UpdatePipeGeometryIntent = {
  readonly id: string;
  readonly geometry: ProjectedPipeGeometry | null;
};

type PipeBooleanStyleField = "dashed" | "arrowStart" | "arrowEnd" | "flowEnabled";
type PipeDataBindingField = "flowBinding" | "flowSpeedBinding";
type PipeFlowValuesStyleField = "flowActiveValues" | "flowReverseValues";

type PipeStyleOperation =
  | { readonly field: PipeBooleanStyleField; readonly kind: "set"; readonly value: boolean }
  | { readonly field: "cornerRadius"; readonly kind: "set"; readonly value: number }
  | {
      readonly field: PipeDataBindingField;
      readonly kind: "set";
      readonly value: JsonIntentProjection<PipeDataFieldBinding>;
    }
  | { readonly field: PipeDataBindingField; readonly kind: "clear" }
  | {
      readonly field: PipeFlowValuesStyleField;
      readonly kind: "set";
      readonly value: PipeFlowControlValue[];
    }
  | { readonly field: PipeFlowValuesStyleField; readonly kind: "clear" }
  | { readonly field: "flowSpeedMode"; readonly kind: "set"; readonly value: "value" | "signed" }
  | {
      readonly field: "signedFlow";
      readonly kind: "set";
      readonly value: NonNullable<PipeGeometryData["signedFlow"]>;
    }
  | {
      readonly field: "flowStyle";
      readonly kind: "set";
      readonly value: NonNullable<PipeGeometryData["flowStyle"]>;
    }
  | { readonly field: "flowStyle"; readonly kind: "clear" }
  | { readonly field: "signedFlow"; readonly kind: "clear" }
  | { readonly field: "flowSpeedMode"; readonly kind: "clear" }
  | { readonly field: "flowSpeed"; readonly kind: "set"; readonly value: number }
  | { readonly field: "flowSpeed"; readonly kind: "clear" };

type UpdatePipeStyleIntent = {
  readonly id: string;
  readonly operations: PipeStyleOperation[];
};

function arePipePointsEqual(left: readonly PipePoint[], right: readonly PipePoint[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((point, index) => {
    const other = right[index];
    return other !== undefined && point.x === other.x && point.y === other.y;
  });
}

function areFlowValueListsEqual(
  left: readonly PipeFlowControlValue[] | undefined,
  right: readonly PipeFlowControlValue[] | undefined,
): boolean {
  if (!left || left.length === 0) return !right || right.length === 0;
  if (!right || right.length === 0 || left.length !== right.length) return false;
  return left.every((value, index) => right[index] === value);
}

function arePipeDataFieldBindingsEqual(
  left: DeepReadonly<PipeDataFieldBinding> | undefined,
  right: DeepReadonly<PipeDataFieldBinding> | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return (
    left.connectionId === right.connectionId &&
    left.deviceId === right.deviceId &&
    left.propertyId === right.propertyId
  );
}

function normalizeFlowValues(
  values: readonly PipeFlowControlValue[],
): PipeFlowControlValue[] | undefined {
  const next: PipeFlowControlValue[] = [];
  for (const value of values) {
    if (typeof value === "number") {
      if (Number.isFinite(value)) next.push(value);
      continue;
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed.length > 0) next.push(trimmed);
      continue;
    }
    next.push(value);
  }
  return next.length > 0 ? next : undefined;
}

export function normalizePipeWorldPoints(
  pointsWorld: readonly PipePoint[],
): ProjectedPipeGeometry | null {
  if (!Array.isArray(pointsWorld)) {
    throw commandInputTypeError("pipe points", "expected an array");
  }

  const cleaned: PipePoint[] = [];
  for (const point of pointsWorld) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const previous = cleaned[cleaned.length - 1];
    if (previous && previous.x === point.x && previous.y === point.y) continue;
    cleaned.push({ x: point.x, y: point.y });
  }
  if (cleaned.length < 2) return null;

  const first = cleaned[0];
  if (!first) return null;
  let minX = first.x;
  let maxX = first.x;
  let minY = first.y;
  let maxY = first.y;
  for (const point of cleaned.slice(1)) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }

  const rawWidth = maxX - minX;
  const rawHeight = maxY - minY;
  const width = Math.max(rawWidth, MIN_NODE_SIZE);
  const height = Math.max(rawHeight, MIN_NODE_SIZE);
  const x = minX - (width - rawWidth) / 2;
  const y = minY - (height - rawHeight) / 2;
  return {
    visual: { x, y, width, height },
    localPoints: cleaned.map((point) => ({ x: point.x - x, y: point.y - y })),
  };
}

export function resolvePipeName(params: {
  readonly name?: string;
  readonly fallbackName?: string;
}): string {
  if (typeof params.name === "string" && params.name.trim().length > 0) return params.name;
  if (typeof params.fallbackName === "string" && params.fallbackName.trim().length > 0) {
    return params.fallbackName;
  }
  return DEFAULT_PIPE_NAME;
}

function buildPipeNode(params: {
  readonly id: string;
  readonly name: string;
  readonly geometry: DeepReadonly<ProjectedPipeGeometry>;
  readonly zIndex: number;
}): NodeInstance {
  return {
    id: params.id,
    type: "pipe_path",
    name: params.name,
    visual: {
      ...params.geometry.visual,
      rotation: 0,
      zIndex: params.zIndex,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#0f172a",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "pipe_path",
      points: params.geometry.localPoints.map((point) => ({ ...point })),
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
    },
    businessData: {
      dataBindings: [],
    },
  };
}

export function resolveNodesWithAddedPipe(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<AddPipeIntent>,
): NodeInstance[] | undefined {
  if (!intent.pipe || nodes.some((node) => node.id === intent.pipe?.id)) return undefined;
  const maxZIndex = nodes.reduce(
    (currentMax, node) => Math.max(currentMax, node.visual.zIndex),
    -1,
  );
  return [
    ...nodes,
    buildPipeNode({
      id: intent.pipe.id,
      name: intent.pipe.name,
      geometry: intent.pipe.geometry,
      zIndex: maxZIndex + 1,
    }),
  ];
}

export function resolveNodesWithUpdatedPipeGeometry(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<UpdatePipeGeometryIntent>,
): NodeInstance[] | undefined {
  if (!intent.geometry) return undefined;
  const index = nodes.findIndex((node) => node.id === intent.id);
  const node = nodes[index];
  if (!node || node.type !== "pipe_path") return undefined;
  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return undefined;

  const nextVisualBase = intent.geometry.visual;
  const visualChanged =
    node.visual.x !== nextVisualBase.x ||
    node.visual.y !== nextVisualBase.y ||
    node.visual.width !== nextVisualBase.width ||
    node.visual.height !== nextVisualBase.height;
  if (!visualChanged && arePipePointsEqual(geometry.points, intent.geometry.localPoints)) {
    return undefined;
  }

  const nextNodes = [...nodes];
  nextNodes.splice(index, 1, {
    ...node,
    visual: { ...node.visual, ...nextVisualBase },
    geometryData: {
      ...geometry,
      points: intent.geometry.localPoints.map((point) => ({ ...point })),
    },
  });
  return nextNodes;
}

function projectPipeDataFieldBinding(
  field: PipeDataBindingField,
  value: unknown,
): PipeDataFieldBinding {
  if (!isPlainRecord(value)) {
    throw commandInputTypeError(field, "expected a pipe data field binding object");
  }
  const connectionId = typeof value.connectionId === "string" ? value.connectionId.trim() : "";
  const deviceId = typeof value.deviceId === "string" ? value.deviceId.trim() : "";
  const propertyId = typeof value.propertyId === "string" ? value.propertyId.trim() : "";

  if (!connectionId || isUnsafeObjectKey(connectionId)) {
    throw commandInputTypeError(`${field}.connectionId`, "expected a valid non-empty connectionId");
  }
  if (!deviceId || hasControlChars(deviceId) || deviceId.includes(":")) {
    throw commandInputTypeError(
      `${field}.deviceId`,
      "expected a non-empty deviceId without control characters or colons",
    );
  }
  if (!propertyId || hasControlChars(propertyId) || propertyId.includes(":")) {
    throw commandInputTypeError(
      `${field}.propertyId`,
      "expected a non-empty propertyId without control characters or colons",
    );
  }

  return { connectionId, deviceId, propertyId };
}

function projectPipeDataBindingOperation(
  operations: PipeStyleOperation[],
  field: PipeDataBindingField,
  patch: PipeStylePatch,
): void {
  if (!(field in patch)) return;
  const value = patch[field];
  if (value === null || value === undefined) {
    operations.push({ field, kind: "clear" });
    return;
  }
  operations.push({
    field,
    kind: "set",
    value: projectPipeDataFieldBinding(field, value),
  });
}

function projectFlowValuesOperation(
  operations: PipeStyleOperation[],
  field: PipeFlowValuesStyleField,
  value: readonly PipeFlowControlValue[] | undefined,
): void {
  if (value === undefined) return;
  const normalized = normalizeFlowValues(value);
  operations.push(
    normalized ? { field, kind: "set", value: normalized } : { field, kind: "clear" },
  );
}

export function projectPipeStyleOperations(patch: PipeStylePatch): PipeStyleOperation[] {
  if (typeof patch !== "object" || patch === null || Array.isArray(patch)) {
    throw commandInputTypeError("pipe style patch", "expected an object");
  }

  const operations: PipeStyleOperation[] = [];
  for (const field of ["dashed", "arrowStart", "arrowEnd", "flowEnabled"] as const) {
    const value = patch[field];
    if (typeof value === "boolean") operations.push({ field, kind: "set", value });
  }
  if (typeof patch.cornerRadius === "number" && Number.isFinite(patch.cornerRadius)) {
    operations.push({
      field: "cornerRadius",
      kind: "set",
      value: patch.cornerRadius <= 0 ? 0 : 1,
    });
  }
  projectPipeDataBindingOperation(operations, "flowBinding", patch);
  projectFlowValuesOperation(operations, "flowActiveValues", patch.flowActiveValues);
  projectFlowValuesOperation(operations, "flowReverseValues", patch.flowReverseValues);
  if ("flowStyle" in patch) {
    if (patch.flowStyle === undefined) operations.push({ field: "flowStyle", kind: "clear" });
    else if (isFlowStyle(patch.flowStyle))
      operations.push({ field: "flowStyle", kind: "set", value: { ...patch.flowStyle } });
    else throw commandInputTypeError("flowStyle", "invalid flow style");
  }
  if ("signedFlow" in patch) {
    if (patch.signedFlow === undefined) operations.push({ field: "signedFlow", kind: "clear" });
    else {
      const value = parseSignedFlow(patch.signedFlow);
      if (!value) throw commandInputTypeError("signedFlow", "invalid mapping");
      operations.push({ field: "signedFlow", kind: "set", value });
    }
  }
  if ("flowSpeedMode" in patch) {
    operations.push(
      patch.flowSpeedMode === "value" || patch.flowSpeedMode === "signed"
        ? { field: "flowSpeedMode", kind: "set", value: patch.flowSpeedMode }
        : { field: "flowSpeedMode", kind: "clear" },
    );
  }
  if ("flowSpeed" in patch) {
    const flowSpeed =
      typeof patch.flowSpeed === "number" ? projectClampedNumber(patch.flowSpeed, 0, 2000) : null;
    operations.push(
      flowSpeed !== null
        ? {
            field: "flowSpeed",
            kind: "set",
            value: flowSpeed,
          }
        : { field: "flowSpeed", kind: "clear" },
    );
  }
  projectPipeDataBindingOperation(operations, "flowSpeedBinding", patch);
  return operations;
}

export function resolveNodesWithUpdatedPipeStyle(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<UpdatePipeStyleIntent>,
): NodeInstance[] | undefined {
  if (intent.operations.length === 0) return undefined;
  const index = nodes.findIndex((node) => node.id === intent.id);
  const node = nodes[index];
  if (!node?.geometryData || node.type !== node.geometryData.kind) return undefined;
  const nextGeometry = { ...node.geometryData };
  let changed = false;
  for (const operation of intent.operations) {
    switch (operation.field) {
      case "dashed":
        if (nextGeometry.kind === "pipe_path" && nextGeometry.dashed !== operation.value) {
          nextGeometry.dashed = operation.value;
          changed = true;
        }
        break;
      case "arrowStart":
      case "arrowEnd":
      case "flowEnabled":
        if (operation.field === "flowEnabled" && operation.value) delete nextGeometry.flowPending;
        if (nextGeometry[operation.field] !== operation.value) {
          nextGeometry[operation.field] = operation.value;
          changed = true;
        }
        break;
      case "cornerRadius":
        if (nextGeometry.kind === "pipe_path" && nextGeometry.cornerRadius !== operation.value) {
          nextGeometry.cornerRadius = operation.value;
          changed = true;
        }
        break;
      case "flowBinding":
      case "flowSpeedBinding":
        if (operation.kind === "clear") {
          if (operation.field in nextGeometry) {
            delete nextGeometry[operation.field];
            changed = true;
          }
        } else if (!arePipeDataFieldBindingsEqual(nextGeometry[operation.field], operation.value)) {
          if (operation.field === "flowBinding") delete nextGeometry.flowPending;
          nextGeometry[operation.field] = {
            connectionId: operation.value.connectionId,
            deviceId: operation.value.deviceId,
            propertyId: operation.value.propertyId,
          };
          changed = true;
        }
        break;
      case "flowActiveValues":
      case "flowReverseValues":
        if (operation.kind === "clear") {
          if (operation.field in nextGeometry) {
            delete nextGeometry[operation.field];
            changed = true;
          }
        } else if (!areFlowValueListsEqual(nextGeometry[operation.field], operation.value)) {
          nextGeometry[operation.field] = [...operation.value];
          changed = true;
        }
        break;
      case "flowStyle":
        if (operation.kind === "clear") {
          if (nextGeometry.flowStyle) {
            delete nextGeometry.flowStyle;
            changed = true;
          }
        } else if (JSON.stringify(nextGeometry.flowStyle) !== JSON.stringify(operation.value)) {
          nextGeometry.flowStyle = { ...operation.value };
          changed = true;
        }
        break;
      case "signedFlow":
        if (operation.kind === "clear") {
          if (nextGeometry.signedFlow) {
            delete nextGeometry.signedFlow;
            changed = true;
          }
        } else if (JSON.stringify(nextGeometry.signedFlow) !== JSON.stringify(operation.value)) {
          nextGeometry.signedFlow = cloneSignedFlow(operation.value);
          changed = true;
        }
        break;
      case "flowSpeedMode":
        if (operation.kind === "clear") {
          if ("flowSpeedMode" in nextGeometry) {
            delete nextGeometry.flowSpeedMode;
            changed = true;
          }
        } else if (nextGeometry.flowSpeedMode !== operation.value) {
          nextGeometry.flowSpeedMode = operation.value;
          changed = true;
        }
        break;
      case "flowSpeed":
        if (operation.kind === "clear") {
          if ("flowSpeed" in nextGeometry) {
            delete nextGeometry.flowSpeed;
            changed = true;
          }
        } else if (nextGeometry.flowSpeed !== operation.value) {
          nextGeometry.flowSpeed = operation.value;
          changed = true;
        }
        break;
    }
  }
  if (!changed) return undefined;

  const nextNodes = [...nodes];
  nextNodes.splice(index, 1, { ...node, geometryData: nextGeometry });
  return nextNodes;
}

export function createAddPipeCommand(
  input: AddPipeCommandInput,
): DocumentCommand<AddPipeCommandOutput> {
  const geometry = normalizePipeWorldPoints(input.points);
  const intent: AddPipeIntent = {
    pipe: geometry
      ? {
          id: allocateCommandIdentity("Pipe ID"),
          name: resolvePipeName(input),
          geometry,
        }
      : null,
  };
  return issueDocumentCommand({ type: "pipe.add" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithAddedPipe(draft.nodes, frozenIntent);
    if (!nextNodes || !frozenIntent.pipe) return {};
    draft.nodes = nextNodes;
    return {
      output: { pipeId: frozenIntent.pipe.id },
      selectionHint: { kind: "replace", nodeIds: [frozenIntent.pipe.id] },
    };
  });
}

export function createUpdatePipeGeometryCommand(
  input: UpdatePipeGeometryCommandInput,
): DocumentCommand {
  const intent: UpdatePipeGeometryIntent = {
    id: requireNonBlankIdentity(input.id, "Pipe ID"),
    geometry: normalizePipeWorldPoints(input.pointsWorld),
  };
  return issueDocumentCommand({ type: "pipe.update-geometry" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithUpdatedPipeGeometry(draft.nodes, frozenIntent);
    if (nextNodes) draft.nodes = nextNodes;
    return {};
  });
}

export function createUpdatePipeStyleCommand(input: UpdatePipeStyleCommandInput): DocumentCommand {
  const intent: UpdatePipeStyleIntent = {
    id: requireNonBlankIdentity(input.id, "Pipe ID"),
    operations: projectPipeStyleOperations(input.patch),
  };
  return issueDocumentCommand({ type: "pipe.update-style" }, intent, (draft, frozenIntent) => {
    for (const operation of frozenIntent.operations) {
      if (
        (operation.field === "flowBinding" || operation.field === "flowSpeedBinding") &&
        operation.kind === "set"
      ) {
        const connectionId = operation.value.connectionId;
        const connection = Object.prototype.hasOwnProperty.call(
          draft.dataSources.connections,
          connectionId,
        )
          ? draft.dataSources.connections[connectionId]
          : undefined;
        if (!connection) {
          return {
            domainError: {
              code: DataSourceCommandErrorCode.CONNECTION_NOT_FOUND,
              message: `Connection ${connectionId} does not exist.`,
              details: { pipeId: frozenIntent.id, field: operation.field, connectionId },
            },
          };
        }
        if (!hasStandardDeviceEndpoints(connection)) {
          return {
            domainError: {
              code: DataSourceCommandErrorCode.CONNECTION_ENDPOINTS_INCOMPLETE,
              message: `Connection ${connectionId} must configure both deviceList and deviceRealtime endpoints.`,
              details: { pipeId: frozenIntent.id, field: operation.field, connectionId },
            },
          };
        }
      }
    }

    const nextNodes = resolveNodesWithUpdatedPipeStyle(draft.nodes, frozenIntent);
    if (nextNodes) draft.nodes = nextNodes;
    return {};
  });
}
