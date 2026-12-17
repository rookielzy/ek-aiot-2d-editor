import type { DeepReadonly } from "../commands/types";
import type { DataDeviceRealtimeField, DataDeviceRealtimeItem } from "./device-response";
import type { DataConnection, DataQueryMethod, NodeDeviceBinding } from "./types";

export type DataDeviceRealtimeStatus = "idle" | "loading" | "ready" | "error" | "paused";

export type DataDeviceRealtimeDeviceStatus =
  | "idle"
  | "loading"
  | "ready"
  | "missing-device"
  | "error"
  | "paused";

export type DataDeviceRealtimeNodeStatus = DataDeviceRealtimeDeviceStatus | "unbound";

export type DataDeviceRealtimePhase = "idle" | "queued" | "requesting" | "waiting" | "paused";

export interface DataDeviceRealtimeAuthPause {
  readonly kind: "authentication";
  readonly status: number;
}

export interface DataDeviceRealtimeProblem {
  readonly code: string;
  readonly message: string;
  readonly status?: number;
  readonly responsePath?: string;
}

export interface DataDeviceRealtimeState {
  readonly connectionId: string;
  readonly status: DataDeviceRealtimeStatus;
  readonly phase: DataDeviceRealtimePhase;
  readonly refreshing: boolean;
  readonly method: DataQueryMethod | null;
  readonly records: readonly DataDeviceRealtimeItem[];
  readonly recordsByDeviceId: Readonly<Record<string, DataDeviceRealtimeItem>>;
  readonly receivedAt: number | null;
  readonly lastAttemptAt: number | null;
  readonly lastCompletedAt: number | null;
  readonly nextRefreshAt: number | null;
  readonly retryBackoffMs: number | null;
  readonly paused: DataDeviceRealtimeAuthPause | null;
  readonly problems: readonly DataDeviceRealtimeProblem[];
  readonly subscriberCount: number;
  readonly authRevision: number;
}

export interface DataDeviceRealtimeDeviceState {
  readonly connectionId: string;
  readonly deviceId: string;
  readonly status: DataDeviceRealtimeDeviceStatus;
  readonly phase: DataDeviceRealtimePhase;
  readonly refreshing: boolean;
  readonly device: DataDeviceRealtimeItem | null;
  readonly runningStatus: number | null;
  readonly runningStatusEnum: readonly { readonly value: number; readonly desc: string }[];
  readonly data: readonly DataDeviceRealtimeField[];
  readonly observedAt: string | null;
  readonly receivedAt: number | null;
  readonly lastAttemptAt: number | null;
  readonly lastCompletedAt: number | null;
  readonly nextRefreshAt: number | null;
  readonly paused: DataDeviceRealtimeAuthPause | null;
  readonly problems: readonly DataDeviceRealtimeProblem[];
  readonly authRevision: number;
}

export interface DataNodeDeviceRealtimeState {
  readonly nodeId: string;
  readonly connectionId: string | null;
  readonly deviceId: string | null;
  readonly status: DataDeviceRealtimeNodeStatus;
  readonly phase: DataDeviceRealtimePhase;
  readonly refreshing: boolean;
  readonly device: DataDeviceRealtimeItem | null;
  readonly runningStatus: number | null;
  readonly runningStatusEnum: readonly { readonly value: number; readonly desc: string }[];
  readonly data: readonly DataDeviceRealtimeField[];
  readonly observedAt: string | null;
  readonly receivedAt: number | null;
  readonly lastAttemptAt: number | null;
  readonly lastCompletedAt: number | null;
  readonly nextRefreshAt: number | null;
  readonly paused: DataDeviceRealtimeAuthPause | null;
  readonly problems: readonly DataDeviceRealtimeProblem[];
  readonly authRevision: number;
}

export type DataDeviceRealtimeSubscriber = (state: DataDeviceRealtimeState) => void;
export type DataDeviceRealtimeDeviceSubscriber = (state: DataDeviceRealtimeDeviceState) => void;
export type DataNodeDeviceRealtimeSubscriber = (state: DataNodeDeviceRealtimeState) => void;

const EMPTY_RECORDS: readonly DataDeviceRealtimeItem[] = Object.freeze([]);
const EMPTY_RECORD_MAP: Readonly<Record<string, DataDeviceRealtimeItem>> = Object.freeze({});
const EMPTY_PROBLEMS: readonly DataDeviceRealtimeProblem[] = Object.freeze([]);
const EMPTY_ENUM: readonly { readonly value: number; readonly desc: string }[] = Object.freeze([]);
const EMPTY_FIELDS: readonly DataDeviceRealtimeField[] = Object.freeze([]);

export function hasStandardDeviceEndpoints(
  connection: DeepReadonly<Pick<DataConnection, "deviceEndpoints">> | null | undefined,
): boolean {
  return Boolean(
    connection?.deviceEndpoints?.deviceList && connection.deviceEndpoints.deviceRealtime,
  );
}

export function createIdleDeviceRealtimeState(
  connectionId: string,
  authRevision: number,
): DataDeviceRealtimeState {
  return Object.freeze({
    connectionId,
    status: "idle",
    phase: "idle",
    refreshing: false,
    method: null,
    records: EMPTY_RECORDS,
    recordsByDeviceId: EMPTY_RECORD_MAP,
    receivedAt: null,
    lastAttemptAt: null,
    lastCompletedAt: null,
    nextRefreshAt: null,
    retryBackoffMs: null,
    paused: null,
    problems: EMPTY_PROBLEMS,
    subscriberCount: 0,
    authRevision,
  });
}

export function createUnboundNodeDeviceRealtimeState(
  nodeId: string,
  authRevision: number,
): DataNodeDeviceRealtimeState {
  return Object.freeze({
    nodeId,
    connectionId: null,
    deviceId: null,
    status: "unbound",
    phase: "idle",
    refreshing: false,
    device: null,
    runningStatus: null,
    runningStatusEnum: EMPTY_ENUM,
    data: EMPTY_FIELDS,
    observedAt: null,
    receivedAt: null,
    lastAttemptAt: null,
    lastCompletedAt: null,
    nextRefreshAt: null,
    paused: null,
    problems: EMPTY_PROBLEMS,
    authRevision,
  });
}

export function freezeDeviceRealtimeRecords(records: readonly DataDeviceRealtimeItem[]): {
  records: readonly DataDeviceRealtimeItem[];
  recordsByDeviceId: Readonly<Record<string, DataDeviceRealtimeItem>>;
} {
  if (records.length === 0) {
    return { records: EMPTY_RECORDS, recordsByDeviceId: EMPTY_RECORD_MAP };
  }
  const byId: Record<string, DataDeviceRealtimeItem> = {};
  const frozen = records.map((item) => {
    const entry: DataDeviceRealtimeItem = Object.freeze({
      deviceId: item.deviceId,
      runningStatus: item.runningStatus,
      runningStatusEnum: Object.freeze(
        item.runningStatusEnum.map((option) =>
          Object.freeze({
            value: option.value,
            desc: option.desc,
          }),
        ),
      ),
      data: Object.freeze(
        item.data.map((field) =>
          Object.freeze({
            key: field.key.trim(),
            desc: field.desc,
            valueType: field.valueType,
            value: field.value,
            ...(field.unit !== undefined ? { unit: field.unit } : {}),
            ...(field.valueEnum !== undefined
              ? {
                  valueEnum: Object.freeze(
                    field.valueEnum.map((option) =>
                      Object.freeze({
                        value: option.value,
                        desc: option.desc,
                      }),
                    ),
                  ),
                }
              : {}),
          }),
        ),
      ),
      ...(item.observedAt !== undefined ? { observedAt: item.observedAt } : {}),
    });
    Object.defineProperty(byId, entry.deviceId, {
      value: entry,
      enumerable: true,
      configurable: true,
      writable: true,
    });
    return entry;
  });
  return {
    records: Object.freeze(frozen),
    recordsByDeviceId: Object.freeze(byId),
  };
}

export function projectDeviceRealtimeDeviceState(
  state: DataDeviceRealtimeState,
  deviceId: string,
): DataDeviceRealtimeDeviceState {
  const device =
    state.status === "ready" &&
    Object.prototype.hasOwnProperty.call(state.recordsByDeviceId, deviceId)
      ? (state.recordsByDeviceId[deviceId] ?? null)
      : null;
  const status: DataDeviceRealtimeDeviceStatus =
    state.status === "ready" ? (device ? "ready" : "missing-device") : state.status;

  return Object.freeze({
    connectionId: state.connectionId,
    deviceId,
    status,
    phase: state.phase,
    refreshing: state.refreshing,
    device,
    runningStatus: device ? device.runningStatus : null,
    runningStatusEnum: device ? device.runningStatusEnum : EMPTY_ENUM,
    data: device ? device.data : EMPTY_FIELDS,
    observedAt: device?.observedAt ?? null,
    receivedAt: state.receivedAt,
    lastAttemptAt: state.lastAttemptAt,
    lastCompletedAt: state.lastCompletedAt,
    nextRefreshAt: state.nextRefreshAt,
    paused: state.paused,
    problems: state.problems,
    authRevision: state.authRevision,
  });
}

export function projectDeviceRealtimeNodeState(
  nodeId: string,
  binding: DeepReadonly<NodeDeviceBinding> | null | undefined,
  state: DataDeviceRealtimeState | null,
  authRevision: number,
): DataNodeDeviceRealtimeState {
  if (!binding || !state) {
    return createUnboundNodeDeviceRealtimeState(nodeId, authRevision);
  }
  const projected = projectDeviceRealtimeDeviceState(state, binding.deviceId);
  return Object.freeze({
    nodeId,
    ...projected,
  });
}
