import type { CoreDataService } from "./service";
import type { EditBindingOverlaysPayload, StageHandle } from "../stage/createStage/publicTypes";
import type { DeepReadonly } from "../commands/types";
import { collectRequiredBindingSources } from "../runtime/requiredBindingKeys";
import { isProtocolV1BindingKey, parseBindingKey } from "../runtime/bindingKey";
import type {
  AmbiguousBindingKey,
  BindingRuntimeValue,
  BindingSource,
  BindingValues,
  FeedbackIssues,
  NodeBindingEnumLabels,
  NodeBindingValues,
  PipeBindingValues,
  PipeRuntimeValues,
  ScopedBindingValue,
  ReadingDiagnostic,
} from "../types/runtime";
import {
  supportsDeviceStates,
  motionInputs,
  motionFieldKey,
  motionSampleKey,
  motionUnitKey,
  rotationReadingKey,
  motionIssueKey,
  rotationParameterIssueKey,
} from "../types/schema";
import type { DataBindingItem, NodeInstance, PipeDataFieldBinding } from "../types/schema";
import type { DataDeviceRealtimeState } from "./device-realtime";
import { DATA_DEVICE_RUNNING_STATUS_KEY, type DataDeviceRealtimeItem } from "./device-response";
import type { DataParameterType, DataParameterValue, EditorDataSources } from "./types";

export interface ProjectDataSourceRuntimeValuesInput {
  readonly now?: number;
  readonly snapshot: {
    readonly dataSources: DeepReadonly<EditorDataSources>;
    readonly nodes?: readonly DeepReadonly<NodeInstance>[];
  };
  readonly realtimeByConnectionId?:
    | ReadonlyMap<string, DataDeviceRealtimeState>
    | Readonly<Record<string, DataDeviceRealtimeState>>;
  readonly getRealtimeState?: (connectionId: string) => DataDeviceRealtimeState | undefined;
  readonly hostBindingValues?: BindingValues;
  readonly hostScopedBindingValues?: readonly ScopedBindingValue[];
}

export interface ProjectedDataSourceRuntimeValues {
  readonly nextExpiryAt?: number;
  readonly readingDiagnostics: readonly ReadingDiagnostic[];
  readonly feedbackIssues: FeedbackIssues;
  readonly ambiguousBindingKeys: readonly AmbiguousBindingKey[];
  readonly bindingValues: BindingValues;
  readonly nodeBindingValues: NodeBindingValues;
  readonly nodeEnumLabels: NodeBindingEnumLabels;
  readonly pipeBindingValues: PipeBindingValues;
}

/** Both shells supply detached values. Preserve the shorter calls for unscoped hosts. */
export function applyStageBindingValues(
  stage: Pick<StageHandle, "setBindingValues">,
  projection: Pick<ProjectedDataSourceRuntimeValues, "bindingValues"> &
    Partial<Omit<ProjectedDataSourceRuntimeValues, "ambiguousBindingKeys" | "bindingValues">>,
) {
  const { bindingValues, nodeBindingValues, nodeEnumLabels, pipeBindingValues, feedbackIssues } =
    projection;
  if (feedbackIssues && Object.keys(feedbackIssues).length)
    stage.setBindingValues(bindingValues, nodeBindingValues, nodeEnumLabels, pipeBindingValues, {
      ...feedbackIssues,
    });
  else if (pipeBindingValues && Object.keys(pipeBindingValues).length)
    stage.setBindingValues(bindingValues, nodeBindingValues, nodeEnumLabels, pipeBindingValues);
  else if (
    nodeEnumLabels &&
    (Object.keys(nodeEnumLabels).length ||
      (nodeBindingValues && Object.keys(nodeBindingValues).length))
  )
    stage.setBindingValues(bindingValues, nodeBindingValues, nodeEnumLabels);
  else if (nodeBindingValues && Object.keys(nodeBindingValues).length)
    stage.setBindingValues(bindingValues, nodeBindingValues);
  else stage.setBindingValues(bindingValues);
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

type Device = Pick<BindingSource, "connectionId" | "deviceId">;

function isScopedReading(reading: ScopedBindingValue): boolean {
  if (
    !reading ||
    ![reading.connectionId, reading.deviceId, reading.propertyId].every(
      (id) => typeof id === "string" && id.trim().length > 0,
    )
  )
    return false;
  const { value } = reading;
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

function fieldId(field: BindingSource) {
  return JSON.stringify([field.connectionId, field.deviceId, field.propertyId]);
}

/** Wake the shell even if no packet arrives. Longer waits are re-evaluated in chunks. */
export function scheduleReadingExpiry(deadline: number | undefined, refresh: () => void) {
  if (deadline === undefined) return;
  const delay = Math.min(2_147_483_647, Math.max(0, deadline - Date.now()));
  const timer = setTimeout(refresh, delay);
  return () => clearTimeout(timer);
}

export function createRuntimeProjector() {
  return makeProjector();
}
export function sampleReadings(input: ProjectDataSourceRuntimeValuesInput) {
  const samples = new Map<string, BindingRuntimeValue>();
  makeProjector(samples)(input);
  return (source: BindingSource) => samples.get(fieldId(source));
}
function makeProjector(samples?: Map<string, BindingRuntimeValue>) {
  const history = new Map<
    string,
    Pick<ScopedBindingValue, "sequence" | "sampledAt"> & { id: string }
  >();
  let previous = new Map<string, ScopedBindingValue>();
  let lastSnapshot: readonly ScopedBindingValue[] | undefined;
  let inherited: readonly ScopedBindingValue[] | undefined;
  function reset() {
    history.clear();
    previous.clear();
    inherited = lastSnapshot;
  }
  function project(input: ProjectDataSourceRuntimeValuesInput) {
    // A replacement document can render before the host delivers its first new snapshot.
    // Keep projecting unchanged props, but don't seed the new session's sequence counters.
    lastSnapshot = input.hostScopedBindingValues;
    if (inherited && inherited === lastSnapshot) return projectDataSourceRuntimeValues(input);
    inherited = undefined;
    const active = new Map<string, ScopedBindingValue>();
    const rejected = new Set<string>();

    for (const reading of input.hostScopedBindingValues ?? []) {
      if (!isScopedReading(reading)) continue;
      const id = fieldId(reading);

      const key = JSON.stringify([id, reading.sourceId]);
      const last = history.get(key);
      const late =
        last &&
        (last.sequence !== undefined && reading.sequence !== undefined
          ? reading.sequence < last.sequence
          : last.sampledAt !== undefined &&
            reading.sampledAt !== undefined &&
            reading.sampledAt < last.sampledAt);
      if (late) {
        rejected.add(id);
        const current = previous.get(id);
        if (!active.has(id) && current) active.set(id, current);
        continue;
      }
      const packet = { ...reading };
      history.set(key, {
        id,
        sequence: packet.sequence ?? last?.sequence,
        sampledAt: packet.sampledAt ?? last?.sampledAt,
      });
      active.set(id, packet);
    }
    for (const [key, packet] of history) if (!active.has(packet.id)) history.delete(key);

    previous = active;
    return projectSnapshot(input, active, rejected, undefined, samples);
  }
  return Object.assign(project, { reset });
}

/** Resolve a single snapshot for both measurement overlays and pipe inputs. */
export function projectDataSourceRuntimeValues(
  input: ProjectDataSourceRuntimeValuesInput,
): ProjectedDataSourceRuntimeValues {
  return createRuntimeProjector()(input);
}

export function projectSimulation(
  snapshot: ProjectDataSourceRuntimeValuesInput["snapshot"],
  inputs: readonly (BindingSource & {
    value: BindingRuntimeValue;
    issue?: "expired" | "interrupted" | "bad" | "missingField";
  })[],
) {
  const packets = new Map<string, ScopedBindingValue>();
  const faults = new Map<string, FeedbackIssues[string]>();
  for (const input of inputs) {
    const id = fieldId(input);
    packets.set(id, input);
    if (input.issue) faults.set(id, input.issue);
  }
  const { nodeBindingValues, pipeBindingValues, feedbackIssues } = projectSnapshot(
    { snapshot },
    packets,
    new Set(),
    faults,
  );
  return { nodeBindingValues, pipeBindingValues, feedbackIssues };
}

function projectSnapshot(
  input: ProjectDataSourceRuntimeValuesInput,
  active: ReadonlyMap<string, ScopedBindingValue>,
  rejected: ReadonlySet<string>,
  faults?: ReadonlyMap<string, FeedbackIssues[string]>,
  samples?: Map<string, BindingRuntimeValue>,
): ProjectedDataSourceRuntimeValues {
  const now = input.now ?? Date.now();
  let nextExpiryAt: number | undefined;

  const bindingValues = { ...input.hostBindingValues };
  const ambiguousBindingKeys: AmbiguousBindingKey[] = [];
  const sources = new Map<string, Set<string>>();
  const devices = new Map<string, { values: BindingValues; labels: Record<string, string> }>();

  function resolveDevice({ connectionId, deviceId }: Device) {
    const id = JSON.stringify([connectionId, deviceId]);
    let device = devices.get(id);
    if (!device) {
      device = { values: {}, labels: {} };
      devices.set(id, device);
    }
    return device;
  }

  function register(device: Device, propertyId: string) {
    const key = `${device.deviceId}:${propertyId}`;
    if (!isProtocolV1BindingKey(key)) return;
    const ids = sources.get(key) ?? new Set<string>();
    ids.add(device.connectionId);
    sources.set(key, ids);
    return key;
  }

  const { bindings } = input.snapshot.dataSources;
  const required = collectRequiredBindingSources(input.snapshot);
  for (const source of required) {
    register(source, source.propertyId);
  }

  function setReading(
    device: Device,
    propertyId: string,
    value: BindingRuntimeValue,
    label?: string,
  ) {
    const { values, labels } = resolveDevice(device);
    defineSafeProperty(values, propertyId, value);
    if (label !== undefined) defineSafeProperty(labels, propertyId, label);
    const key = register(device, propertyId);
    if (key) defineSafeProperty(bindingValues, key, value);
  }

  const states = new Map<string, DataDeviceRealtimeState>();
  for (const connectionId of collectConnectionIds(input)) {
    const state = resolveRealtimeState(input, connectionId);
    if (state) states.set(connectionId, state);
    if (!state || state.status !== "ready") continue;
    for (const device of state.records) {
      const source = { connectionId, deviceId: device.deviceId };
      const statusLabel = device.runningStatusEnum.find(
        (entry) => entry.value === device.runningStatus,
      )?.desc;
      setReading(source, DATA_DEVICE_RUNNING_STATUS_KEY, device.runningStatus, statusLabel);
      for (const field of device.data) {
        if (field.key === DATA_DEVICE_RUNNING_STATUS_KEY) continue;
        const label =
          field.value === null
            ? undefined
            : field.valueEnum?.find((entry) => entry.value === field.value)?.desc;
        setReading(source, field.key, field.value, label);
      }
    }
  }

  const selected = new Map<string, ReadingDiagnostic>();
  for (const [id, packet] of active) {
    const { connectionId, deviceId, propertyId, authority, quality, sourceId, value } = packet;
    const source = { connectionId, deviceId, propertyId };
    const key = register(source, propertyId);
    const { values, labels } = resolveDevice(source);
    const realtime = Object.prototype.hasOwnProperty.call(values, propertyId);
    const diagnosticDefaults = {
      freshness: "unknown" as const,
      rejected: rejected.has(id) ? ("late" as const) : undefined,
    };
    if (authority !== "host" && realtime) {
      selected.set(id, {
        ...source,
        ...diagnosticDefaults,
        origin: "realtime",
        status: values[propertyId] === null ? "empty" : "ok",
      });
      continue;
    }
    if (key) delete bindingValues[key];
    delete labels[propertyId];
    delete values[propertyId];
    if (authority === "realtime") {
      selected.set(id, {
        ...source,
        ...diagnosticDefaults,
        origin: "realtime",
        status: missingStatus(source),
      });
      continue;
    }
    const { reporting, heartbeatAt, sampledAt, receivedAt, maxAgeMs, sequence } = packet;
    const basis =
      reporting === "change"
        ? heartbeatAt
        : reporting === "periodic"
          ? (sampledAt ?? receivedAt)
          : undefined;
    const deadline =
      basis !== undefined &&
      Number.isFinite(basis) &&
      maxAgeMs !== undefined &&
      Number.isFinite(maxAgeMs) &&
      maxAgeMs > 0
        ? basis + maxAgeMs
        : undefined;
    const freshness = deadline === undefined ? "unknown" : deadline <= now ? "expired" : "fresh";
    if (deadline !== undefined && deadline > now)
      nextExpiryAt = Math.min(nextExpiryAt ?? Infinity, deadline);
    const status =
      faults?.get(id) ??
      (quality && quality !== "good"
        ? quality
        : value === null
          ? "empty"
          : freshness === "expired"
            ? "expired"
            : "ok");
    selected.set(id, {
      ...source,
      ...diagnosticDefaults,
      sourceId,
      sequence,
      receivedAt,
      sampledAt,
      heartbeatAt,
      freshness,
      origin: "host",
      status,
    });
    if (status === "ok" || status === "empty") setReading(source, propertyId, value);
  }
  function missingStatus(source: BindingSource) {
    const state = states.get(source.connectionId);
    if (state?.status === "paused") return "authPaused";
    if (state?.status === "error") return "interrupted";
    if (
      state?.status === "ready" &&
      !Object.prototype.hasOwnProperty.call(state.recordsByDeviceId, source.deviceId)
    )
      return "missingDevice";
    return "missingField";
  }
  const legacy = new Set<string>();
  // Older callers may provide device bindings without the nodes or their field lists.
  const boundDevices = new Map<string, Set<string>>();
  for (const { deviceId, connectionId } of Object.values(bindings)) {
    const ids = boundDevices.get(deviceId) ?? new Set<string>();
    ids.add(connectionId);
    boundDevices.set(deviceId, ids);
  }
  for (const [key, value] of Object.entries(input.hostBindingValues ?? {})) {
    const parsed = parseBindingKey(key);
    if (!parsed) continue;
    const { deviceId, propertyId } = parsed;
    const ids = sources.get(key) ?? boundDevices.get(deviceId);
    if (!ids) continue;
    if (ids.size > 1) {
      ambiguousBindingKeys.push({ key, connectionIds: [...ids].sort() });
      delete bindingValues[key];
      continue;
    }
    for (const connectionId of ids) {
      const { values } = resolveDevice({ connectionId, deviceId });
      if (active.has(fieldId({ connectionId, deviceId, propertyId }))) continue;
      if (!Object.prototype.hasOwnProperty.call(values, propertyId)) {
        legacy.add(key);
        defineSafeProperty(values, propertyId, value);
      }
    }
  }
  for (const [key, ids] of sources) {
    if (ids.size > 1) delete bindingValues[key];
  }

  const nodeBindingValues: Record<string, Readonly<BindingValues>> = {};
  const nodeEnumLabels: Record<string, Readonly<Record<string, string>>> = {};
  function resolvePipeBindingValue(binding: DeepReadonly<PipeDataFieldBinding>) {
    const { values } = resolveDevice(binding);
    return Object.prototype.hasOwnProperty.call(values, binding.propertyId)
      ? values[binding.propertyId]
      : undefined;
  }

  for (const [nodeId, binding] of Object.entries(input.snapshot.dataSources.bindings)) {
    const { values, labels } = resolveDevice(binding);
    if (Object.keys(labels).length) defineSafeProperty(nodeEnumLabels, nodeId, labels);
    // Even an empty entry prevents the stage from borrowing another connection's value.
    defineSafeProperty(nodeBindingValues, nodeId, values);
  }

  const ambiguousKeys = new Set(ambiguousBindingKeys.map((item) => item.key));
  for (const source of required) {
    const id = fieldId(source);
    if (selected.has(id)) continue;
    const { values } = resolveDevice(source);
    const present = Object.prototype.hasOwnProperty.call(values, source.propertyId);
    const key = source.deviceId + ":" + source.propertyId;
    const missing = missingStatus(source);
    selected.set(id, {
      ...source,
      freshness: "unknown",
      origin: present ? (legacy.has(key) ? "legacy" : "realtime") : "none",
      status: present
        ? values[source.propertyId] === null
          ? "empty"
          : "ok"
        : ambiguousKeys.has(key) && missing !== "authPaused" && missing !== "interrupted"
          ? "ambiguous"
          : missing,
    });
  }

  const feedbackIssues: Record<string, FeedbackIssues[string]> = {};
  const pipeBindingValues: Record<string, PipeRuntimeValues> = {};
  if (input.snapshot.nodes) {
    const sortedNodes = [...input.snapshot.nodes].sort((left, right) =>
      left.id.localeCompare(right.id),
    );
    for (const node of sortedNodes) {
      const rotation = node.motion?.rotation;
      const binding = Object.prototype.hasOwnProperty.call(bindings, node.id)
        ? bindings[node.id]
        : undefined;
      if (
        binding &&
        (node.motion?.mechanical?.enabled ||
          (supportsDeviceStates(node.type) &&
            node.motion?.styles?.some((rule) => rule.enabled && !rule.device)))
      ) {
        const mechanical = node.motion?.mechanical;
        const properties = mechanical?.enabled
          ? [mechanical.propertyId]
          : (node.motion?.styles
              ?.filter((rule) => rule.enabled && !rule.device)
              .map((rule) => rule.propertyId) ?? []);
        for (const propertyId of properties) {
          const status = selected.get(fieldId({ ...binding, propertyId }))?.status;
          if (
            status === "authPaused" ||
            status === "interrupted" ||
            status === "expired" ||
            status === "bad"
          ) {
            defineSafeProperty(feedbackIssues, node.id, status);
            break;
          }
        }
      }
      let fields: BindingValues | undefined;
      for (const input of motionInputs(node.motion)) {
        if (!input.enabled) continue;
        const property = input.propertyId;
        const source = input.device ?? binding;
        if (!property || !source) continue;
        const { values } = resolveDevice(source);
        const presentValue = Object.prototype.hasOwnProperty.call(values, property);
        if (input.device) {
          fields ??= {
            ...(Object.prototype.hasOwnProperty.call(nodeBindingValues, node.id)
              ? nodeBindingValues[node.id]
              : {}),
          };
          if (presentValue && input.slot === "travel") {
            const packet = selected.get(fieldId({ ...source, propertyId: property }));
            const time = packet?.sampledAt ?? packet?.receivedAt;
            if (time !== undefined) defineSafeProperty(fields, "\0travel.time", time);
          }
          if (presentValue && input.slot === "condition") {
            if (rotation?.trigger?.mode === "delta") {
              const packet = selected.get(fieldId({ ...source, propertyId: property }));
              const stamp = packet?.sequence ?? packet?.sampledAt ?? packet?.receivedAt;
              if (stamp !== undefined)
                defineSafeProperty(
                  fields,
                  motionSampleKey({ device: input.device, propertyId: property }),
                  JSON.stringify([packet?.sourceId, stamp]),
                );
            }
            const state = states.get(source.connectionId);
            if (
              state?.status === "ready" &&
              selected.get(fieldId({ ...source, propertyId: property }))?.origin === "realtime" &&
              Object.prototype.hasOwnProperty.call(state.recordsByDeviceId, source.deviceId)
            ) {
              const current = state.recordsByDeviceId[source.deviceId]?.data.find(
                (x) => x.key === property,
              );
              if (current)
                defineSafeProperty(
                  fields,
                  motionUnitKey({ device: input.device, propertyId: property }),
                  current.unit?.trim() ?? "",
                );
            }
          }
          if (presentValue)
            defineSafeProperty(
              fields,
              input.slot === "direction" ||
                input.slot === "condition" ||
                input.slot === "style" ||
                input.slot === "travel" ||
                input.slot === "rangeFill" ||
                input.slot === "custom" ||
                input.slot === "mechanical"
                ? motionFieldKey({ device: input.device, propertyId: property })
                : rotationReadingKey(input.slot),
              values[property]!,
            );
        }
        // A missing external parameter must not invalidate a separate run signal.
        if (presentValue) continue;
        if (input.slot === "mechanical") continue;
        const visual = input.slot === "style" || input.slot === "rangeFill";
        if (
          visual &&
          !(
            input.slot === "style"
              ? node.motion?.styles?.find((r) => r.id === input.id)
              : node.motion?.rangeFill
          )?.fallback
        )
          continue;

        const diagnostic = selected.get(fieldId({ ...source, propertyId: property }));
        if (!diagnostic) continue;
        const { status, origin } = diagnostic;
        // Before the first realtime response an absent field is still waiting.
        if (
          status === "missingField" &&
          origin === "none" &&
          states.get(source.connectionId)?.status !== "ready"
        )
          continue;
        if (status !== "ok" && status !== "empty")
          defineSafeProperty(
            feedbackIssues,
            input.slot === "travel" ||
              visual ||
              input.slot === "custom" ||
              input.slot === "direction" ||
              input.slot === "condition"
              ? motionIssueKey(node.id, { device: input.device, propertyId: property })
              : input.slot === "parameter" && rotation?.feedback
                ? rotationParameterIssueKey(node.id)
                : node.id,
            status,
          );
      }
      if (fields) defineSafeProperty(nodeBindingValues, node.id, fields);
      const geometry = node.geometryData;
      if (!geometry) continue;
      if (!geometry.flowBinding && !geometry.flowSpeedBinding) continue;

      const entry: { flow?: BindingRuntimeValue; speed?: BindingRuntimeValue } = {};
      if (geometry.flowSpeedMode !== "signed" && geometry.flowBinding) {
        const flowValue = resolvePipeBindingValue(geometry.flowBinding);
        if (flowValue !== undefined) entry.flow = flowValue;
      }
      if (geometry.flowSpeedBinding) {
        const speedValue = resolvePipeBindingValue(geometry.flowSpeedBinding);
        if (speedValue !== undefined) entry.speed = speedValue;
      }
      defineSafeProperty(pipeBindingValues, node.id, entry);
    }
  }

  if (samples)
    for (const source of required) {
      const value = resolveDevice(source).values[source.propertyId];
      if (
        value !== undefined &&
        Object.prototype.hasOwnProperty.call(resolveDevice(source).values, source.propertyId)
      )
        samples.set(fieldId(source), value);
    }
  return {
    nextExpiryAt,
    readingDiagnostics: [...selected.values()],
    bindingValues,
    ambiguousBindingKeys,
    feedbackIssues,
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

  for (const source of collectRequiredBindingSources(snapshot)) {
    addIfReady(source.connectionId);
  }

  return [...ids].sort((left, right) => left.localeCompare(right));
}
