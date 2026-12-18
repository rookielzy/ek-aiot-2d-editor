import type { CoreDataService } from "./service";
import type { EditBindingOverlaysPayload } from "../stage/createStage/publicTypes";
import type { DeepReadonly } from "../commands/types";
import { isProtocolV1BindingKey } from "../runtime/bindingKey";
import type {
  BindingRuntimeValue,
  BindingValues,
  NodeBindingEnumLabels,
  NodeBindingValues,
  PipeBindingValues,
  PipeRuntimeValues,
} from "../types/runtime";
import type { DataBindingItem, NodeInstance, PipeDataFieldBinding } from "../types/schema";
import type { DataDeviceRealtimeState } from "./device-realtime";
import { DATA_DEVICE_RUNNING_STATUS_KEY, type DataDeviceRealtimeItem } from "./device-response";
import type { DataParameterType, DataParameterValue, EditorDataSources } from "./types";

export interface ProjectDataSourceRuntimeValuesInput {
  readonly snapshot: {
    readonly dataSources: DeepReadonly<EditorDataSources>;
    readonly nodes?: readonly DeepReadonly<NodeInstance>[];
  };
  readonly realtimeByConnectionId?:
    | ReadonlyMap<string, DataDeviceRealtimeState>
    | Readonly<Record<string, DataDeviceRealtimeState>>;
  readonly getRealtimeState?: (connectionId: string) => DataDeviceRealtimeState | undefined;
  readonly hostBindingValues?: BindingValues;
}

export interface ProjectedDataSourceRuntimeValues {
  readonly bindingValues: BindingValues;
  readonly nodeBindingValues: NodeBindingValues;
  readonly nodeEnumLabels: NodeBindingEnumLabels;
  readonly pipeBindingValues: PipeBindingValues;
}

export interface DiscoveredDeviceRealtimeProperty {
  readonly key: string;
  readonly label: string;
  readonly source: "runningStatus" | "data";
  readonly valueType: DataParameterType;
  readonly unit: string | null;
  readonly value: BindingRuntimeValue;
  readonly enumEntries: readonly {
    readonly value: DataParameterValue;
    readonly desc: string;
  }[];
}

export function projectEditBindingOverlays(
  snapshot: ProjectDataSourceRuntimeValuesInput["snapshot"],
  service: Pick<CoreDataService, "getEditRealtimeSample" | "getDeviceName">,
): EditBindingOverlaysPayload {
  const { nodeBindingValues, nodeEnumLabels } = projectDataSourceRuntimeValues({
    snapshot: { dataSources: snapshot.dataSources },
    getRealtimeState: (id) => service.getEditRealtimeSample(id),
  });
  const nodeDeviceLabels: Record<string, string> = {};
  const missingBindingIdsByNode: Record<string, string[]> = {};
  for (const { nodeId, connectionId, deviceId } of Object.values(snapshot.dataSources.bindings)) {
    defineSafeProperty(
      nodeDeviceLabels,
      nodeId,
      service.getDeviceName(connectionId, deviceId) ?? deviceId,
    );
  }
  for (const node of snapshot.nodes ?? []) {
    if (!Object.prototype.hasOwnProperty.call(nodeBindingValues, node.id)) continue;
    const values = nodeBindingValues[node.id];
    // Every actual device record includes runningStatus. No sample means no missing-field verdict.
    if (!values || !Object.prototype.hasOwnProperty.call(values, DATA_DEVICE_RUNNING_STATUS_KEY))
      continue;
    const missing = node.businessData.dataBindings
      .filter((point) => !Object.prototype.hasOwnProperty.call(values, point.propertyId))
      .map((point) => point.id);
    if (missing.length) defineSafeProperty(missingBindingIdsByNode, node.id, missing);
  }
  return {
    nodeDeviceLabels,
    missingBindingIdsByNode,
    editPreviewValues: nodeBindingValues,
    editPreviewEnumLabels: nodeEnumLabels,
  };
}

function resolveRealtimeState(
  input: ProjectDataSourceRuntimeValuesInput,
  connectionId: string,
): DataDeviceRealtimeState | undefined {
  if (input.getRealtimeState) {
    return input.getRealtimeState(connectionId);
  }
  const byId = input.realtimeByConnectionId;
  if (!byId) return undefined;
  if (byId instanceof Map) {
    return byId.get(connectionId);
  }
  const record = byId as Readonly<Record<string, DataDeviceRealtimeState>>;
  return Object.prototype.hasOwnProperty.call(record, connectionId)
    ? record[connectionId]
    : undefined;
}

function collectConnectionIds(input: ProjectDataSourceRuntimeValuesInput): string[] {
  const ids = new Set<string>(Object.keys(input.snapshot.dataSources.connections));
  const byId = input.realtimeByConnectionId;
  if (byId instanceof Map) {
    for (const key of byId.keys()) ids.add(key);
  } else if (byId) {
    for (const key of Object.keys(byId)) ids.add(key);
  }
  return [...ids].sort((left, right) => left.localeCompare(right));
}

function defineSafeProperty<T, V extends T>(
  target: Record<string, T>,
  key: string,
  value: V,
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}

function resolvePipeBindingValue(
  input: ProjectDataSourceRuntimeValuesInput,
  binding: DeepReadonly<PipeDataFieldBinding>,
  hostValues: BindingValues | undefined,
): BindingRuntimeValue | undefined {
  const state = resolveRealtimeState(input, binding.connectionId);
  const device =
    state &&
    state.status === "ready" &&
    Object.prototype.hasOwnProperty.call(state.recordsByDeviceId, binding.deviceId)
      ? state.recordsByDeviceId[binding.deviceId]
      : undefined;

  if (device) {
    if (binding.propertyId === DATA_DEVICE_RUNNING_STATUS_KEY) {
      return device.runningStatus;
    }
    const field = device.data.find((entry) => entry.key === binding.propertyId);
    if (field !== undefined) {
      return field.value;
    }
  }

  if (hostValues) {
    const hostKey = `${binding.deviceId}:${binding.propertyId}`;
    if (Object.prototype.hasOwnProperty.call(hostValues, hostKey)) {
      return hostValues[hostKey];
    }
  }

  return undefined;
}

/**
 * Projects `deviceRealtime` channel snapshots + optional host `bindingValues`
 * into flat `bindingValues`, node-scoped `nodeBindingValues` (isolating
 * same-`deviceId` devices across connections), node-scoped `nodeEnumLabels`
 * (human-readable labels for text overlays), and pipe-scoped `pipeBindingValues`
 * (isolating pipe flow/speed bindings across connections).
 */
export function projectDataSourceRuntimeValues(
  input: ProjectDataSourceRuntimeValuesInput,
): ProjectedDataSourceRuntimeValues {
  const bindingValues: BindingValues = {};
  const hostValues = input.hostBindingValues;
  if (hostValues) {
    for (const key of Object.keys(hostValues)) {
      defineSafeProperty(bindingValues, key, hostValues[key]!);
    }
  }

  for (const connectionId of collectConnectionIds(input)) {
    const state = resolveRealtimeState(input, connectionId);
    if (!state || state.status !== "ready") continue;
    for (const device of state.records) {
      const statusKey = `${device.deviceId}:${DATA_DEVICE_RUNNING_STATUS_KEY}`;
      if (isProtocolV1BindingKey(statusKey)) {
        defineSafeProperty(bindingValues, statusKey, device.runningStatus);
      }
      for (const field of device.data) {
        if (field.key === DATA_DEVICE_RUNNING_STATUS_KEY) continue;
        const key = `${device.deviceId}:${field.key}`;
        if (isProtocolV1BindingKey(key)) {
          defineSafeProperty(bindingValues, key, field.value);
        }
      }
    }
  }

  const nodeBindingValues: Record<string, Readonly<Record<string, BindingRuntimeValue>>> = {};
  const nodeEnumLabels: Record<string, Readonly<Record<string, string>>> = {};

  const hostKeysByDeviceId = new Map<string, Array<{ prop: string; value: BindingRuntimeValue }>>();
  if (hostValues) {
    for (const key of Object.keys(hostValues)) {
      const separator = key.indexOf(":");
      if (separator <= 0 || separator === key.length - 1) continue;
      const deviceId = key.slice(0, separator);
      const prop = key.slice(separator + 1);
      let entries = hostKeysByDeviceId.get(deviceId);
      if (!entries) {
        entries = [];
        hostKeysByDeviceId.set(deviceId, entries);
      }
      entries.push({ prop, value: hostValues[key]! });
    }
  }

  const sortedNodeIds = Object.keys(input.snapshot.dataSources.bindings).sort((left, right) =>
    left.localeCompare(right),
  );
  for (const nodeId of sortedNodeIds) {
    const binding = input.snapshot.dataSources.bindings[nodeId];
    if (!binding) continue;

    // Emit an authoritative entry for every bound node (even when its connection is
    // non-ready or lacks the device) so stage rendering never falls back to another
    // connection's values in flat `bindingValues`.
    const values: Record<string, BindingRuntimeValue> = {};
    const hostEntries = hostKeysByDeviceId.get(binding.deviceId);
    if (hostEntries) {
      for (const entry of hostEntries) {
        defineSafeProperty(values, entry.prop, entry.value);
      }
    }

    const state = resolveRealtimeState(input, binding.connectionId);
    const device =
      state &&
      state.status === "ready" &&
      Object.prototype.hasOwnProperty.call(state.recordsByDeviceId, binding.deviceId)
        ? state.recordsByDeviceId[binding.deviceId]
        : undefined;

    if (device) {
      defineSafeProperty(values, DATA_DEVICE_RUNNING_STATUS_KEY, device.runningStatus);
      const labels: Record<string, string> = {};
      const statusLabel = device.runningStatusEnum.find(
        (entry) => entry.value === device.runningStatus,
      )?.desc;
      if (statusLabel !== undefined) {
        defineSafeProperty(labels, DATA_DEVICE_RUNNING_STATUS_KEY, statusLabel);
      }

      for (const field of device.data) {
        if (field.key === DATA_DEVICE_RUNNING_STATUS_KEY) continue;
        defineSafeProperty(values, field.key, field.value);
        if (field.value !== null && field.valueEnum) {
          const enumLabel = field.valueEnum.find((entry) => entry.value === field.value)?.desc;
          if (enumLabel !== undefined) {
            defineSafeProperty(labels, field.key, enumLabel);
          }
        }
      }

      if (Object.keys(labels).length > 0) {
        defineSafeProperty(nodeEnumLabels, nodeId, labels);
      }
    }

    defineSafeProperty(nodeBindingValues, nodeId, values);
  }

  const pipeBindingValues: Record<string, PipeRuntimeValues> = {};
  if (input.snapshot.nodes) {
    const sortedNodes = [...input.snapshot.nodes].sort((left, right) =>
      left.id.localeCompare(right.id),
    );
    for (const node of sortedNodes) {
      const geometry = node.geometryData;
      if (!geometry || geometry.kind !== "pipe_path") continue;
      if (!geometry.flowBinding && !geometry.flowSpeedBinding) continue;

      const entry: { flow?: BindingRuntimeValue; speed?: BindingRuntimeValue } = {};
      if (geometry.flowBinding) {
        const flowValue = resolvePipeBindingValue(input, geometry.flowBinding, hostValues);
        if (flowValue !== undefined) entry.flow = flowValue;
      }
      if (geometry.flowSpeedBinding) {
        const speedValue = resolvePipeBindingValue(input, geometry.flowSpeedBinding, hostValues);
        if (speedValue !== undefined) entry.speed = speedValue;
      }
      defineSafeProperty(pipeBindingValues, node.id, entry);
    }
  }

  return {
    bindingValues,
    nodeBindingValues,
    nodeEnumLabels,
    pipeBindingValues,
  };
}

/**
 * Lists the bindable properties exposed by one `deviceRealtime` record, putting
 * `runningStatus` first followed by every non-colliding field in `device.data`.
 */
export function discoverDeviceRealtimeProperties(
  device: DataDeviceRealtimeItem,
): readonly DiscoveredDeviceRealtimeProperty[] {
  const properties: DiscoveredDeviceRealtimeProperty[] = [
    {
      key: DATA_DEVICE_RUNNING_STATUS_KEY,
      label: "Running status",
      source: "runningStatus",
      valueType: "number",
      unit: null,
      value: device.runningStatus,
      enumEntries: device.runningStatusEnum.map((entry) => ({
        value: entry.value,
        desc: entry.desc,
      })),
    },
  ];
  for (const field of device.data) {
    if (field.key === DATA_DEVICE_RUNNING_STATUS_KEY) continue;
    properties.push({
      key: field.key,
      label: field.desc,
      source: "data",
      valueType: field.valueType,
      unit: field.unit ?? null,
      value: field.value,
      enumEntries: field.valueEnum
        ? field.valueEnum.map((entry) => ({ value: entry.value, desc: entry.desc }))
        : [],
    });
  }
  return properties;
}

export interface MeasurementField {
  readonly key: string;
  readonly label: string;
  readonly unit: string;
  readonly sample: string;
}

function projectDeviceFields(
  device: DataDeviceRealtimeItem | null | undefined,
  runningStatusLabel: string,
) {
  if (!device) return [];
  return discoverDeviceRealtimeProperties(device).map((field) => {
    const label = field.source === "runningStatus" ? runningStatusLabel : field.label.trim();
    const unit = field.unit?.trim() ?? "";
    const entry = field.enumEntries.find((item) => item.value === field.value);
    const sample = [entry?.desc ?? field.value ?? "--", unit].join(" ").trim();
    return { ...field, label, unit, sample };
  });
}

export function projectPipeFields(
  service: CoreDataService | null | undefined,
  binding: PipeDataFieldBinding | undefined,
  connectionId: string | undefined,
  deviceId: string,
  runningStatusLabel: string,
) {
  function fieldsFor(source: string | undefined, id: string) {
    const records =
      source && id ? service?.getEditRealtimeSample(source)?.recordsByDeviceId : undefined;
    const device =
      records && Object.prototype.hasOwnProperty.call(records, id) ? records[id] : undefined;
    return projectDeviceFields(device, runningStatusLabel);
  }
  const fields = fieldsFor(connectionId, deviceId);
  const savedFields =
    !binding || (binding.connectionId === connectionId && binding.deviceId === deviceId)
      ? fields
      : fieldsFor(binding.connectionId, binding.deviceId);
  return {
    fields,
    field: binding ? savedFields.find((item) => item.key === binding.propertyId) : undefined,
  };
}

type Point = DeepReadonly<DataBindingItem>;

export function projectMeasurementPoints(
  device: DataDeviceRealtimeItem | null | undefined,
  points: readonly Point[],
  runningStatusLabel: string,
  search: string,
  selectedId?: string,
) {
  const fields = projectDeviceFields(device, runningStatusLabel);
  const byKey = new Map(fields.map((field) => [field.key, field]));
  const attached = new Map<string, Point[]>();
  const missing: Point[] = [];
  for (const point of points) {
    if (!byKey.has(point.propertyId)) {
      // A failed read or absent device cannot establish that a field is missing.
      if (device) missing.push(point);
      continue;
    }
    const group = attached.get(point.propertyId) ?? [];
    group.push(point);
    attached.set(point.propertyId, group);
  }
  const term = search.trim().toLowerCase();
  const rows = fields.flatMap((field) => {
    if (!field.key.toLowerCase().includes(term) && !field.label.toLowerCase().includes(term))
      return [];
    const matches = attached.get(field.key) ?? [undefined];
    // Preserve individual access to duplicate points from older documents.
    return matches.map((point, index) => ({
      field,
      point,
      label: matches.length === 1 ? field.label : field.label + " · " + (index + 1),
    }));
  });
  const selected = points.find((point) => point.id === selectedId);
  const occupied = new Set(
    points.filter((point) => point.id !== selectedId).map((point) => point.propertyId),
  );
  return { fields, rows, missing, selected, occupied, byKey };
}

// Keep only defaults for attached points. A replacement may be made after leaving the node.
export class MeasurementDefaults {
  readonly #fields = new Map<string, Pick<MeasurementField, "label" | "unit">>();
  clear() {
    this.#fields.clear();
  }
  remember(
    nodeId: string,
    points: readonly Point[],
    fields: ReadonlyMap<string, MeasurementField>,
  ) {
    for (const point of points) {
      const field = fields.get(point.propertyId);
      if (!field) continue;
      const id = JSON.stringify([nodeId, point.id, point.propertyId]);
      if (!this.#fields.has(id)) this.#fields.set(id, { label: field.label, unit: field.unit });
    }
  }
  replacement(
    nodeId: string,
    model: ReturnType<typeof projectMeasurementPoints>,
    key: string,
  ): DataBindingItem | null {
    const { selected: point, occupied, byKey } = model;
    const field = byKey.get(key);
    if (!point || !field || occupied.has(key) || point.propertyId === key) return null;
    const previous =
      this.#fields.get(JSON.stringify([nodeId, point.id, point.propertyId])) ??
      byKey.get(point.propertyId);

    const defaultName = previous?.label ?? point.propertyId;
    const defaultUnit = previous?.unit ?? "";
    return {
      ...point,
      propertyId: field.key,
      propertyName: point.propertyName === defaultName ? field.label : point.propertyName,
      format: {
        ...point.format,
        unit: point.format.unit === defaultUnit ? field.unit : point.format.unit,
      },
      relativeVisual: { ...point.relativeVisual },
    };
  }
}

/**
 * Returns deterministic sorted connection IDs referenced by durable node device
 * bindings or pipe flow/speed bindings whose connection has a configured
 * `deviceRealtime` endpoint.
 */
export function collectBoundDataConnectionIds(snapshot: {
  readonly dataSources: DeepReadonly<EditorDataSources>;
  readonly nodes?: readonly DeepReadonly<NodeInstance>[];
}): string[] {
  const ids = new Set<string>();
  const addIfReady = (connectionId: string): void => {
    const connection = Object.prototype.hasOwnProperty.call(
      snapshot.dataSources.connections,
      connectionId,
    )
      ? snapshot.dataSources.connections[connectionId]
      : undefined;
    if (connection?.deviceEndpoints?.deviceRealtime) {
      ids.add(connectionId);
    }
  };

  for (const binding of Object.values(snapshot.dataSources.bindings)) {
    addIfReady(binding.connectionId);
  }

  if (snapshot.nodes) {
    for (const node of snapshot.nodes) {
      const geometry = node.geometryData;
      if (!geometry || geometry.kind !== "pipe_path") continue;
      if (geometry.flowBinding) addIfReady(geometry.flowBinding.connectionId);
      if (geometry.flowSpeedBinding) addIfReady(geometry.flowSpeedBinding.connectionId);
    }
  }

  return [...ids].sort((left, right) => left.localeCompare(right));
}
