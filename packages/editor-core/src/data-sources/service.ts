import { MeasurementDefaults } from "./runtime-bridge";
import type { DeepReadonly } from "../commands/types";
import {
  DEFAULT_DATA_MAX_RESPONSE_BYTES,
  DEFAULT_DATA_QUERY_REFRESH_INTERVAL_MS,
  MAX_DATA_QUERY_RETRY_BACKOFF_MS,
} from "./defaults";
import {
  createIdleDeviceRealtimeState,
  createUnboundNodeDeviceRealtimeState,
  freezeDeviceRealtimeRecords,
  projectDeviceRealtimeDeviceState,
  projectDeviceRealtimeNodeState,
  type DataDeviceRealtimeAuthPause,
  type DataDeviceRealtimeDeviceState,
  type DataDeviceRealtimeDeviceSubscriber,
  type DataDeviceRealtimePhase,
  type DataDeviceRealtimeProblem,
  type DataDeviceRealtimeState,
  type DataDeviceRealtimeStatus,
  type DataDeviceRealtimeSubscriber,
  type DataNodeDeviceRealtimeState,
  type DataNodeDeviceRealtimeSubscriber,
} from "./device-realtime";
import {
  validateDeviceEndpointResponse,
  type DataDeviceEndpointRecords,
  type DataDeviceRealtimeItem,
} from "./device-response";
import type { JsonValue } from "./json";
import {
  buildDataQueryRequest,
  type DataQueryDraft,
  type DataQueryParameterOverrides,
  type DataQueryProblem,
  type DataRequestAuth,
  type DataRequestSummary,
} from "./query";
import {
  evaluateDataResponse,
  type DataQueryResponse,
  type DataResponseDescriptor,
  type DataResponseFailure,
} from "./response";
import type {
  DataConnection,
  DataCredentialDescriptor,
  DataDeviceEndpointKind,
  DataQueryMethod,
  EditorDataSources,
} from "./types";

export {
  type DataQueryResponse,
  type DataResponseBodyKind,
  type DataResponseDescriptor,
  type DataResponseFailure,
  type DataResponseFailureCode,
} from "./response";

export interface DataRequestDescriptor {
  method: DataQueryMethod;
  readOnly: boolean;
  url: string;
  headers: Readonly<Record<string, string>>;
  body: JsonValue | null;
  auth: DataRequestAuth;
  credentialRef: string | null;
  timeoutMs: number;
  maxResponseBytes: number;
  signal: AbortSignal;
}

export type DataRequestExecutor = (
  request: DataRequestDescriptor,
) => Promise<DataResponseDescriptor> | DataResponseDescriptor;

export type DataQueryRunStatus = "running" | "success" | "error" | "cancelled" | "stale";

interface DataQueryRunBase {
  id: string;
  connectionId: string;
  configRevision: number;
  startedAt: number;
  elapsedMs: number | null;
  request: DataRequestSummary | null;
  response: DataQueryResponse | null;
  problems: readonly DataQueryProblem[];
  recordCount?: number;
}

export interface DataQueryRunState extends DataQueryRunBase {
  status: Exclude<DataQueryRunStatus, "stale">;
  completedAt: number | null;
}

export interface DataQueryRunResult extends DataQueryRunBase {
  status: Exclude<DataQueryRunStatus, "running">;
  completedAt: number;
  elapsedMs: number;
  current: boolean;
}

export interface DataQueryRunHandle {
  id: string;
  configRevision: number;
  result: Promise<DataQueryRunResult>;
  cancel(): void;
}

export interface DataQueryDraftExecutionOptions {
  overrides?: DataQueryParameterOverrides;
  deviceEndpoint?: DataDeviceEndpointKind;
}

export type DataDeviceReadResult<Kind extends DataDeviceEndpointKind> =
  | { ok: true; records: DataDeviceEndpointRecords[Kind] }
  | { ok: false; message: string };

export interface DataServiceState {
  executorAvailable: boolean;
  configRevision: number;
  run: DataQueryRunState | null;
}

export type DataServiceSubscriber = (state: DataServiceState) => void;

export interface DataHostCapabilities {
  executor?: DataRequestExecutor | null;
  credentials?: readonly DataCredentialDescriptor[];
  authRevision?: number;
  maxResponseBytes?: number | null;
}

export interface EditorDataService {
  getState(): DataServiceState;
  subscribe(subscriber: DataServiceSubscriber): () => void;
  executeQueryDraft(
    draft: DataQueryDraft,
    options?: DataQueryDraftExecutionOptions,
  ): DataQueryRunHandle;
  readDeviceEndpoint?<Kind extends DataDeviceEndpointKind>(
    connectionId: string,
    kind: Kind,
    signal: AbortSignal,
  ): Promise<DataDeviceReadResult<Kind>>;
  getDeviceReadRevision?(): number;
  getDeviceRealtimeState(connectionId: string): DataDeviceRealtimeState;
  subscribeDeviceRealtime(
    connectionId: string,
    subscriber: DataDeviceRealtimeSubscriber,
  ): () => void;
  refreshDeviceRealtime(connectionId: string): Promise<DataDeviceRealtimeState>;
  getDeviceRealtime(connectionId: string, deviceId: string): DataDeviceRealtimeDeviceState;
  subscribeDeviceRealtimeDevice(
    connectionId: string,
    deviceId: string,
    subscriber: DataDeviceRealtimeDeviceSubscriber,
  ): () => void;
  getNodeDeviceRealtime(nodeId: string): DataNodeDeviceRealtimeState;
  subscribeNodeDeviceRealtime(
    nodeId: string,
    subscriber: DataNodeDeviceRealtimeSubscriber,
  ): () => void;
  cancelQueryRun(runId: string): boolean;
  invalidateQueryRuns(): void;
  getCredentials(): readonly DataCredentialDescriptor[];
  getAuthRevision(): number;
  setHostCapabilities(capabilities: DataHostCapabilities): void;
  readonly disposed: boolean;
  dispose(): void;
}

export interface CoreDataServiceSnapshot {
  readonly dataSources: DeepReadonly<EditorDataSources>;
}

export interface CoreDataServiceOptions {
  getSnapshot(): CoreDataServiceSnapshot;
  subscribeSnapshot?(listener: () => void): () => void;
  executor?: DataRequestExecutor | null;
  credentials?: readonly DataCredentialDescriptor[];
  authRevision?: number;
  maxResponseBytes?: number | null;
}

interface ActiveRun {
  id: string;
  connectionId: string;
  configRevision: number;
  startedAt: number;
  controller: AbortController;
  timer: ReturnType<typeof setTimeout> | null;
  settled: boolean;
  state: DataQueryRunState;
  resolve(result: DataQueryRunResult): void;
  receiveDeviceRecords?(json: JsonValue): void;
}

interface RunOutcome {
  status: Exclude<DataQueryRunStatus, "running" | "stale">;
  request?: DataRequestSummary | null;
  response?: DataQueryResponse | null;
  problems?: DataQueryProblem[];
  recordCount?: number;
}

interface RealtimeChannel {
  connectionId: string;
  configKey: string;
  configuredEndpointMethod: DataQueryMethod | null;
  subscribers: Set<DataDeviceRealtimeSubscriber>;
  waiters: Array<(state: DataDeviceRealtimeState) => void>;
  status: DataDeviceRealtimeStatus;
  phase: DataDeviceRealtimePhase;
  method: DataQueryMethod | null;
  records: readonly DataDeviceRealtimeItem[];
  recordsByDeviceId: Readonly<Record<string, DataDeviceRealtimeItem>>;
  receivedAt: number | null;
  lastAttemptAt: number | null;
  lastCompletedAt: number | null;
  nextRefreshAt: number | null;
  retryBackoffMs: number | null;
  failureCount: number;
  paused: DataDeviceRealtimeAuthPause | null;
  problems: readonly DataDeviceRealtimeProblem[];
  controller: AbortController | null;
  timeoutTimer: ReturnType<typeof setTimeout> | null;
  pollTimer: ReturnType<typeof setTimeout> | null;
  runToken: number;
  state: DataDeviceRealtimeState;
}

interface NodeRealtimeSubscription {
  nodeId: string;
  subscriber: DataNodeDeviceRealtimeSubscriber;
  connectionId: string | null;
  deviceId: string | null;
  unsubscribeChannel: (() => void) | null;
  active: boolean;
}

type RealtimeOutcome =
  | { kind: "success"; records: readonly DataDeviceRealtimeItem[]; receivedAt: number }
  | {
      kind: "retry";
      problems: readonly DataDeviceRealtimeProblem[];
      retryAfterMs: number | null;
    }
  | { kind: "paused"; status: number; problems: readonly DataDeviceRealtimeProblem[] }
  | { kind: "fatal"; problems: readonly DataDeviceRealtimeProblem[] };

const MAX_CONCURRENT_REALTIME_REQUESTS = 4;

export function createCoreDataService(options: CoreDataServiceOptions): CoreDataService {
  return new CoreDataService(options);
}

export class CoreDataService implements EditorDataService {
  readonly #getSnapshot: CoreDataServiceOptions["getSnapshot"];
  readonly #subscribers = new Set<DataServiceSubscriber>();
  readonly #unsubscribeSnapshot: (() => void) | null;
  readonly measurementDefaults = new MeasurementDefaults();
  readonly #editSamples = new Map<
    string,
    {
      config: string;
      names?: ReadonlyMap<string, string>;
      realtime?: DataDeviceRealtimeState;
    }
  >();
  readonly #deviceRuns = new Map<ActiveRun, string>();
  readonly #realtimeChannels = new Map<string, RealtimeChannel>();
  readonly #realtimeQueue: string[] = [];
  readonly #activeRealtimeChannels = new Set<string>();
  readonly #nodeRealtimeSubscriptions = new Set<NodeRealtimeSubscription>();
  #executor: DataRequestExecutor | null;
  #credentials: readonly DataCredentialDescriptor[];
  #hostRevision: number;
  #maxResponseBytes: number;
  #state: DataServiceState;
  #dataSourcesKey: string;
  #runConfigKey: string | undefined;
  #configRevision = 0;
  #deviceReadRevision = 0;
  #current: ActiveRun | null = null;
  #nextRunId = 0;
  #disposed = false;

  constructor(options: CoreDataServiceOptions) {
    this.#getSnapshot = options.getSnapshot;
    this.#executor = options.executor ?? null;
    this.#credentials = Object.freeze([...(options.credentials ?? [])]);
    this.#hostRevision = options.authRevision ?? 0;
    this.#maxResponseBytes = normalizeMaxResponseBytes(options.maxResponseBytes);
    this.#dataSourcesKey = dataSourcesKey(this.#getSnapshot());
    this.#state = Object.freeze({
      executorAvailable: this.#executor !== null,
      configRevision: 0,
      run: null,
    });
    this.#unsubscribeSnapshot =
      options.subscribeSnapshot?.(() => this.#refreshConfigRevision()) ?? null;
  }

  get disposed(): boolean {
    return this.#disposed;
  }

  getState(): DataServiceState {
    return this.#state;
  }

  subscribe(subscriber: DataServiceSubscriber): () => void {
    if (this.#disposed) {
      return () => {};
    }
    this.#subscribers.add(subscriber);
    return () => {
      this.#subscribers.delete(subscriber);
    };
  }

  getCredentials(): readonly DataCredentialDescriptor[] {
    return this.#credentials;
  }

  getAuthRevision(): number {
    return this.#hostRevision;
  }

  getDeviceName(connectionId: string, deviceId: string): string | undefined {
    return this.#editSamples.get(connectionId)?.names?.get(deviceId);
  }

  getEditRealtimeSample(connectionId: string): DataDeviceRealtimeState | undefined {
    return this.#editSamples.get(connectionId)?.realtime;
  }

  getDeviceReadRevision(): number {
    return this.#deviceReadRevision;
  }

  resetDeviceReads(): void {
    if (this.#disposed) return;
    this.#cancelDeviceRuns();
    this.#resetRealtimeChannels("reset");
    this.#deviceReadRevision += 1;
    this.#publish(this.#state);
  }

  setHostCapabilities(capabilities: DataHostCapabilities): void {
    if (this.#disposed) {
      return;
    }
    let authChanged = false;
    if (Object.prototype.hasOwnProperty.call(capabilities, "executor")) {
      const next = capabilities.executor ?? null;
      if (next !== this.#executor) {
        this.#executor = next;
        authChanged = true;
      }
    }
    if (capabilities.credentials !== undefined) {
      const next = Object.freeze([...capabilities.credentials]);
      if (!sameCredentials(next, this.#credentials)) {
        this.#credentials = next;
        authChanged = true;
      }
    }
    if (capabilities.maxResponseBytes !== undefined) {
      // The response limit is not part of the auth context: existing values stay
      // valid and the new limit only applies to later evaluations.
      this.#maxResponseBytes = normalizeMaxResponseBytes(capabilities.maxResponseBytes);
    }
    const nextRevision = Math.max(
      this.#hostRevision + (authChanged ? 1 : 0),
      capabilities.authRevision ?? 0,
    );
    if (!authChanged && nextRevision === this.#hostRevision) {
      return;
    }
    this.#hostRevision = nextRevision;

    this.#cancelDeviceRuns();
    this.#resetRealtimeChannels("host");
    this.#invalidateActive();
    this.#publish({
      executorAvailable: this.#executor !== null,
      configRevision: this.#configRevision,
      run: null,
    });
  }

  executeQueryDraft(
    draft: DataQueryDraft,
    options: DataQueryDraftExecutionOptions = {},
  ): DataQueryRunHandle {
    const runId = `data-query-run-${++this.#nextRunId}`;
    if (this.#disposed) {
      return disposedHandle(runId, draft.connectionId, this.#configRevision);
    }

    this.#invalidateActive();
    const run = this.#createRun(runId, draft.connectionId);
    this.#current = run.active;
    this.#runConfigKey = dataSourcesRunKey(this.#getSnapshot(), draft.connectionId);
    this.#publish({ ...this.#state, run: run.active.state });
    void this.#execute(run.active, draft, options);

    return {
      id: runId,
      configRevision: run.active.configRevision,
      result: run.result,
      cancel: () => {
        this.cancelQueryRun(runId);
      },
    };
  }

  getDeviceRealtimeState(connectionId: string): DataDeviceRealtimeState {
    const channel = this.#realtimeChannels.get(connectionId);
    if (channel) {
      return channel.state;
    }
    return createIdleDeviceRealtimeState(connectionId, this.#hostRevision);
  }

  getDeviceRealtime(connectionId: string, deviceId: string): DataDeviceRealtimeDeviceState {
    return projectDeviceRealtimeDeviceState(this.getDeviceRealtimeState(connectionId), deviceId);
  }

  getNodeDeviceRealtime(nodeId: string): DataNodeDeviceRealtimeState {
    const binding = getOwnBinding(this.#getSnapshot(), nodeId);
    if (!binding) {
      return createUnboundNodeDeviceRealtimeState(nodeId, this.#hostRevision);
    }
    return projectDeviceRealtimeNodeState(
      nodeId,
      binding,
      this.getDeviceRealtimeState(binding.connectionId),
      this.#hostRevision,
    );
  }

  subscribeDeviceRealtime(
    connectionId: string,
    subscriber: DataDeviceRealtimeSubscriber,
  ): () => void {
    if (this.#disposed) {
      return () => {};
    }
    const channel = this.#getOrCreateRealtimeChannel(connectionId);
    const wasEmpty = channel.subscribers.size === 0;
    channel.subscribers.add(subscriber);
    this.#syncRealtimeState(channel);

    if (wasEmpty) {
      const published = this.#startRealtimeChannelOnSubscribe(channel);
      if (!published && channel.subscribers.has(subscriber)) {
        this.#notifyRealtimeSubscriber(subscriber, channel.state);
      }
    } else {
      this.#notifyRealtimeSubscriber(subscriber, channel.state);
    }

    return () => {
      if (!channel.subscribers.delete(subscriber)) {
        return;
      }
      if (channel.subscribers.size === 0) {
        this.#stopRealtimeChannel(channel);
      } else {
        this.#syncRealtimeState(channel);
      }
    };
  }

  subscribeDeviceRealtimeDevice(
    connectionId: string,
    deviceId: string,
    subscriber: DataDeviceRealtimeDeviceSubscriber,
  ): () => void {
    return this.subscribeDeviceRealtime(connectionId, (state) => {
      subscriber(projectDeviceRealtimeDeviceState(state, deviceId));
    });
  }

  subscribeNodeDeviceRealtime(
    nodeId: string,
    subscriber: DataNodeDeviceRealtimeSubscriber,
  ): () => void {
    if (this.#disposed) {
      return () => {};
    }
    const entry: NodeRealtimeSubscription = {
      nodeId,
      subscriber,
      connectionId: null,
      deviceId: null,
      unsubscribeChannel: null,
      active: true,
    };
    this.#nodeRealtimeSubscriptions.add(entry);
    const binding = getOwnBinding(this.#getSnapshot(), nodeId);
    if (!binding) {
      this.#notifyNodeRealtimeRaw(
        entry,
        createUnboundNodeDeviceRealtimeState(nodeId, this.#hostRevision),
      );
    } else {
      entry.connectionId = binding.connectionId;
      entry.deviceId = binding.deviceId;
      entry.unsubscribeChannel = this.subscribeDeviceRealtime(binding.connectionId, (state) => {
        if (!entry.active) {
          return;
        }
        this.#notifyNodeRealtimeFromChannel(entry, state);
      });
    }

    return () => {
      if (!entry.active) {
        return;
      }
      entry.active = false;
      this.#nodeRealtimeSubscriptions.delete(entry);
      const unsubscribe = entry.unsubscribeChannel;
      entry.unsubscribeChannel = null;
      unsubscribe?.();
    };
  }

  refreshDeviceRealtime(connectionId: string): Promise<DataDeviceRealtimeState> {
    if (this.#disposed) {
      return Promise.resolve(this.getDeviceRealtimeState(connectionId));
    }
    const channel = this.#getOrCreateRealtimeChannel(connectionId);
    if (channel.phase === "queued" || channel.phase === "requesting") {
      return new Promise((resolve) => {
        channel.waiters.push(resolve);
      });
    }
    const prepared = this.#prepareRealtimeRequest(channel);
    if (!prepared.ok) {
      this.#setRealtimeConfigError(channel, prepared.method, prepared.problems);
      return Promise.resolve(channel.state);
    }
    return new Promise((resolve) => {
      channel.waiters.push(resolve);
      this.#enqueueRealtimeChannel(channel, { resetErrorToLoading: true });
    });
  }

  async readDeviceEndpoint<Kind extends DataDeviceEndpointKind>(
    connectionId: string,
    kind: Kind,
    signal: AbortSignal,
  ): Promise<DataDeviceReadResult<Kind>> {
    if (this.#disposed || signal.aborted) {
      return { ok: false, message: "The request was cancelled." };
    }
    const snapshot = this.#getSnapshot();
    const connection = getOwnConnection(snapshot, connectionId);
    const endpoint = connection?.deviceEndpoints?.[kind];
    if (!endpoint) {
      return { ok: false, message: "This device endpoint is not configured." };
    }
    const run = this.#createRun(`data-device-run-${++this.#nextRunId}`, connectionId);
    const cancel = () => this.#cancelDeviceRun(run.active);
    let records: DataDeviceEndpointRecords[Kind] | undefined;
    run.active.receiveDeviceRecords = (json) => {
      // The endpoint-specific response validator has checked every record.
      records = json as unknown as DataDeviceEndpointRecords[Kind];
    };
    this.#deviceRuns.set(run.active, stableJson(connection));
    signal.addEventListener("abort", cancel, { once: true });
    void this.#execute(run.active, { ...endpoint, connectionId }, { deviceEndpoint: kind });
    const result = await run.result;
    signal.removeEventListener("abort", cancel);
    if (result.status === "success" && records) return { ok: true, records };
    return { ok: false, message: result.problems[0]?.message ?? "The request was cancelled." };
  }

  cancelQueryRun(runId: string): boolean {
    const active = this.#current;
    if (!active || active.id !== runId || active.settled) {
      return false;
    }
    active.controller.abort();
    this.#finish(active, {
      status: "cancelled",
      request: active.state.request,
      response: active.state.response,
      problems: [
        {
          code: "request-aborted",
          field: "request",
          connectionId: active.connectionId,
          message: "The request was cancelled.",
        },
      ],
    });
    return true;
  }

  invalidateQueryRuns(): void {
    this.#invalidateActive();
    if (this.#state.run !== null) {
      this.#publish({ ...this.#state, run: null });
    }
  }

  dispose(): void {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    for (const entry of [...this.#nodeRealtimeSubscriptions]) {
      entry.active = false;
      entry.unsubscribeChannel = null;
    }
    this.#nodeRealtimeSubscriptions.clear();
    this.#disposeRealtimeChannels();
    this.#unsubscribeSnapshot?.();
    this.#cancelDeviceRuns();
    this.#invalidateActive();
    this.#subscribers.clear();
    this.#state = Object.freeze({
      executorAvailable: this.#executor !== null,
      configRevision: this.#configRevision,
      run: null,
    });
  }

  #createRun(runId: string, connectionId: string) {
    const controller = new AbortController();
    const startedAt = Date.now();
    let resolve!: (result: DataQueryRunResult) => void;
    const result = new Promise<DataQueryRunResult>((settle) => {
      resolve = settle;
    });
    const active: ActiveRun = {
      id: runId,
      connectionId,
      configRevision: this.#configRevision,
      startedAt,
      controller,
      timer: null,
      settled: false,
      state: {
        id: runId,
        connectionId,
        status: "running",
        configRevision: this.#configRevision,
        startedAt,
        completedAt: null,
        elapsedMs: null,
        request: null,
        response: null,
        problems: [],
      },
      resolve,
    };
    return { active, result };
  }

  #cancelDeviceRun(active: ActiveRun): void {
    active.controller.abort();
    this.#finish(active, { status: "cancelled" });
  }

  #cancelDeviceRuns(): void {
    this.#editSamples.clear();
    this.measurementDefaults.clear();
    for (const active of this.#deviceRuns.keys()) {
      this.#cancelDeviceRun(active);
    }
  }

  async #execute(
    active: ActiveRun,
    draft: DataQueryDraft,
    options: DataQueryDraftExecutionOptions,
  ): Promise<void> {
    // A running-state subscriber can synchronously cancel, invalidate, or dispose this run.
    if (active.settled) {
      return;
    }
    const built = buildDataQueryRequest(this.#getSnapshot(), draft, {
      overrides: options.overrides,
    });
    if (!built.ok) {
      this.#finish(active, { status: "error", problems: built.problems });
      return;
    }
    const requestSummary = built.summary;
    active.state = { ...active.state, request: requestSummary };

    const executor = this.#executor;
    if (!executor) {
      this.#finish(active, {
        status: "error",
        request: requestSummary,
        problems: [
          {
            code: "executor-unavailable",
            field: "executor",
            connectionId: active.connectionId,
            message: "No host request executor is configured.",
          },
        ],
      });
      return;
    }

    const credentialProblem = this.#credentialProblem(
      active.connectionId,
      requestSummary.credentialRef,
    );
    if (credentialProblem) {
      this.#finish(active, {
        status: "error",
        request: requestSummary,
        problems: [credentialProblem],
      });
      return;
    }

    const request: DataRequestDescriptor = Object.freeze({
      method: requestSummary.method,
      readOnly: requestSummary.readOnly,
      url: requestSummary.url,
      headers: requestSummary.headers,
      body: requestSummary.body,
      auth: requestSummary.auth,
      credentialRef: requestSummary.credentialRef,
      timeoutMs: requestSummary.timeoutMs,
      maxResponseBytes: this.#maxResponseBytes,
      signal: active.controller.signal,
    });

    active.timer = setTimeout(() => {
      if (active.settled) {
        return;
      }
      active.controller.abort();
      this.#finish(active, {
        status: "error",
        request: requestSummary,
        problems: [
          {
            code: "request-timeout",
            field: "request",
            connectionId: active.connectionId,
            message: `The request exceeded ${requestSummary.timeoutMs} ms.`,
          },
        ],
      });
    }, requestSummary.timeoutMs);

    let responseDescriptor: DataResponseDescriptor;
    try {
      responseDescriptor = await executor(request);
    } catch (error) {
      if (active.settled) {
        return;
      }
      this.#finish(active, {
        status: "error",
        request: requestSummary,
        problems: [
          {
            code: "request-failed",
            field: "request",
            connectionId: active.connectionId,
            message: error instanceof Error ? error.message : String(error),
          },
        ],
      });
      return;
    }
    if (active.settled) {
      return;
    }

    const receivedAt = Date.now();
    const evaluation = evaluateDataResponse(responseDescriptor, {
      receivedAt,
      maxResponseBytes: this.#maxResponseBytes,
    });
    if (evaluation.kind === "failure") {
      this.#finish(active, {
        status: "error",
        request: requestSummary,
        response: evaluation.failure.response,
        problems: [
          {
            code: evaluation.failure.code,
            field: "response",
            connectionId: active.connectionId,
            ...(evaluation.failure.status !== null ? { status: evaluation.failure.status } : {}),
            message: evaluation.failure.message,
          },
        ],
      });
      return;
    }
    const validation = options.deviceEndpoint
      ? validateDeviceEndpointResponse(
          options.deviceEndpoint,
          evaluation.kind === "success" ? evaluation.json : undefined,
        )
      : null;
    if (validation && !validation.ok) {
      this.#finish(active, {
        status: "error",
        request: requestSummary,
        response: evaluation.response,
        problems: [
          {
            code: "response-device-contract",
            field: "response",
            connectionId: active.connectionId,
            responsePath: validation.path,
            message: `The response does not match the device interface at ${validation.path}.`,
          },
        ],
      });
      return;
    }
    if (validation?.ok && evaluation.kind === "success") {
      active.receiveDeviceRecords?.(evaluation.json);
      // Keep validated one-shot reads separate from the display polling channels.
      const snapshot = this.#getSnapshot();
      const id = active.connectionId;
      const kind = options.deviceEndpoint;
      const endpoint = kind && getOwnConnection(snapshot, id)?.deviceEndpoints?.[kind];
      if (
        endpoint &&
        endpoint.path === draft.path &&
        endpoint.method === (draft.method ?? "GET") &&
        stableJson(endpoint.parameters) === stableJson(draft.parameters) &&
        !Object.values(options.overrides ?? {}).some((value) => value != null)
      ) {
        const sample = this.#editSamples.get(id) ?? { config: dataSourcesRunKey(snapshot, id) };
        if (kind === "deviceList") {
          const records = evaluation.json as unknown as DataDeviceEndpointRecords["deviceList"];
          sample.names = new Map(records.map((item) => [item.deviceId, item.deviceName]));
        } else {
          const records = evaluation.json as unknown as DataDeviceEndpointRecords["deviceRealtime"];
          sample.realtime = Object.freeze({
            ...createIdleDeviceRealtimeState(id, this.#hostRevision),
            ...freezeDeviceRealtimeRecords(records),
            status: "ready",
            receivedAt,
          });
        }
        this.#editSamples.set(id, sample);
      }
    }
    this.#finish(active, {
      status: "success",
      request: requestSummary,
      response: evaluation.response,
      problems: [],
      ...(validation ? { recordCount: validation.count } : {}),
    });
  }

  #credentialProblem(connectionId: string, credentialRef: string | null): DataQueryProblem | null {
    if (!credentialRef) {
      return null;
    }
    const descriptor = this.#credentials.find((credential) => credential.ref === credentialRef);
    if (descriptor?.available) {
      return null;
    }
    return {
      code: "credential-unavailable",
      field: "credential",
      connectionId,
      credentialRef,
      message: `Credential ${credentialRef} is not available from the host.`,
    };
  }

  #finish(active: ActiveRun, outcome: RunOutcome): void {
    if (active.settled) {
      return;
    }
    active.settled = true;
    this.#deviceRuns.delete(active);
    if (active.timer !== null) {
      clearTimeout(active.timer);
      active.timer = null;
    }
    const completedAt = Date.now();
    const elapsedMs = Math.max(0, completedAt - active.startedAt);
    const state: DataQueryRunState = {
      ...active.state,
      status: outcome.status,
      completedAt,
      elapsedMs,
      request: outcome.request === undefined ? active.state.request : outcome.request,
      response: outcome.response === undefined ? active.state.response : outcome.response,
      ...(outcome.recordCount === undefined ? {} : { recordCount: outcome.recordCount }),
      problems: Object.freeze([...(outcome.problems ?? [])]),
    };
    active.state = state;
    const current = this.#current === active && !this.#disposed;
    if (this.#current === active) {
      this.#current = null;
      this.#publish({ ...this.#state, run: state });
    }
    if (active.receiveDeviceRecords && outcome.status === "success") this.#publish(this.#state);
    active.resolve(
      Object.freeze({ ...state, status: outcome.status, current, completedAt, elapsedMs }),
    );
  }

  #invalidateActive(): void {
    const active = this.#current;
    this.#current = null;
    if (!active || active.settled) {
      return;
    }
    active.settled = true;
    if (active.timer !== null) {
      clearTimeout(active.timer);
      active.timer = null;
    }
    active.controller.abort();
    active.resolve(
      Object.freeze({
        ...active.state,
        status: "stale",
        current: false,
        completedAt: Date.now(),
        elapsedMs: Math.max(0, Date.now() - active.startedAt),
      }),
    );
  }

  #refreshConfigRevision(): void {
    if (this.#disposed) {
      return;
    }
    const snapshot = this.#getSnapshot();
    const nextKey = dataSourcesKey(snapshot);
    if (nextKey === this.#dataSourcesKey) {
      return;
    }
    this.#dataSourcesKey = nextKey;
    this.#configRevision += 1;
    for (const [id, sample] of this.#editSamples) {
      if (dataSourcesRunKey(snapshot, id) !== sample.config) this.#editSamples.delete(id);
    }
    for (const [active, key] of this.#deviceRuns) {
      if (stableJson(getOwnConnection(snapshot, active.connectionId) ?? null) !== key) {
        this.#cancelDeviceRun(active);
      }
    }
    this.#reconcileRealtimeChannelsOnConfigChange(snapshot);
    this.#reconcileNodeRealtimeSubscriptions(snapshot);
    const runConnectionId = this.#current?.connectionId ?? this.#state.run?.connectionId;
    const invalidated =
      runConnectionId !== undefined &&
      dataSourcesRunKey(snapshot, runConnectionId) !== this.#runConfigKey;
    if (invalidated) {
      this.#invalidateActive();
    }
    this.#publish({
      executorAvailable: this.#executor !== null,
      configRevision: this.#configRevision,
      run: invalidated ? null : this.#state.run,
    });
  }

  #reconcileNodeRealtimeSubscriptions(snapshot: CoreDataServiceSnapshot): void {
    for (const entry of [...this.#nodeRealtimeSubscriptions]) {
      if (!entry.active) {
        continue;
      }
      const binding = getOwnBinding(snapshot, entry.nodeId);
      if (!binding) {
        if (entry.connectionId !== null || entry.deviceId !== null) {
          const prevUnsub = entry.unsubscribeChannel;
          entry.unsubscribeChannel = null;
          entry.connectionId = null;
          entry.deviceId = null;
          prevUnsub?.();
          if (entry.active) {
            this.#notifyNodeRealtimeRaw(
              entry,
              createUnboundNodeDeviceRealtimeState(entry.nodeId, this.#hostRevision),
            );
          }
        }
        continue;
      }

      if (binding.connectionId === entry.connectionId) {
        if (binding.deviceId !== entry.deviceId) {
          entry.deviceId = binding.deviceId;
          this.#notifyNodeRealtimeFromChannel(
            entry,
            this.getDeviceRealtimeState(binding.connectionId),
          );
        }
        continue;
      }

      const prevUnsub = entry.unsubscribeChannel;
      entry.unsubscribeChannel = null;
      entry.connectionId = binding.connectionId;
      entry.deviceId = binding.deviceId;
      prevUnsub?.();
      if (!entry.active) {
        continue;
      }
      entry.unsubscribeChannel = this.subscribeDeviceRealtime(binding.connectionId, (state) => {
        if (!entry.active) {
          return;
        }
        this.#notifyNodeRealtimeFromChannel(entry, state);
      });
    }
  }

  #notifyNodeRealtimeFromChannel(
    entry: NodeRealtimeSubscription,
    channelState: DataDeviceRealtimeState,
  ): void {
    if (!entry.connectionId || !entry.deviceId) {
      this.#notifyNodeRealtimeRaw(
        entry,
        createUnboundNodeDeviceRealtimeState(entry.nodeId, this.#hostRevision),
      );
      return;
    }
    const projected = projectDeviceRealtimeNodeState(
      entry.nodeId,
      { nodeId: entry.nodeId, connectionId: entry.connectionId, deviceId: entry.deviceId },
      channelState,
      this.#hostRevision,
    );
    this.#notifyNodeRealtimeRaw(entry, projected);
  }

  #notifyNodeRealtimeRaw(
    entry: NodeRealtimeSubscription,
    state: DataNodeDeviceRealtimeState,
  ): void {
    try {
      entry.subscriber(state);
    } catch {
      // Runtime subscribers must not affect request lifecycle results.
    }
  }

  #getOrCreateRealtimeChannel(connectionId: string): RealtimeChannel {
    const existing = this.#realtimeChannels.get(connectionId);
    if (existing) {
      return existing;
    }
    const connection = getOwnConnection(this.#getSnapshot(), connectionId);
    const idle = createIdleDeviceRealtimeState(connectionId, this.#hostRevision);
    const channel: RealtimeChannel = {
      connectionId,
      configKey: realtimeConnectionKey(connection),
      configuredEndpointMethod: connection?.deviceEndpoints?.deviceRealtime?.method ?? null,
      subscribers: new Set(),
      waiters: [],
      status: "idle",
      phase: "idle",
      method: connection?.deviceEndpoints?.deviceRealtime?.method ?? null,
      records: idle.records,
      recordsByDeviceId: idle.recordsByDeviceId,
      receivedAt: null,
      lastAttemptAt: null,
      lastCompletedAt: null,
      nextRefreshAt: null,
      retryBackoffMs: null,
      failureCount: 0,
      paused: null,
      problems: idle.problems,
      controller: null,
      timeoutTimer: null,
      pollTimer: null,
      runToken: 0,
      state: idle,
    };
    this.#realtimeChannels.set(connectionId, channel);
    return channel;
  }

  #startRealtimeChannelOnSubscribe(channel: RealtimeChannel): boolean {
    const prepared = this.#prepareRealtimeRequest(channel);
    if (!prepared.ok) {
      this.#setRealtimeConfigError(channel, prepared.method, prepared.problems);
      return true;
    }
    channel.method = prepared.method;
    channel.configuredEndpointMethod = prepared.method;
    if (channel.status === "paused") {
      channel.phase = "paused";
      this.#syncRealtimeState(channel);
      return false;
    }
    if (prepared.method === "POST" && channel.status === "ready") {
      channel.phase = "waiting";
      this.#syncRealtimeState(channel);
      return false;
    }
    this.#enqueueRealtimeChannel(channel, { resetErrorToLoading: true });
    return true;
  }

  #stopRealtimeChannel(channel: RealtimeChannel): void {
    this.#abortRealtimeRun(channel);
    channel.phase = "idle";
    channel.nextRefreshAt = null;
    channel.retryBackoffMs = null;
    if (channel.status === "loading") {
      channel.status = "idle";
    }
    this.#syncRealtimeState(channel);
    this.#resolveRealtimeWaiters(channel);
    this.#pumpRealtimeQueue();
  }

  #resetRealtimeChannels(reason: "host" | "reset"): void {
    const snapshot = this.#getSnapshot();
    for (const channel of [...this.#realtimeChannels.values()]) {
      const connection = getOwnConnection(snapshot, channel.connectionId);
      this.#invalidateRealtimeChannel(
        channel,
        connection,
        realtimeConnectionKey(connection),
        reason === "host",
      );
    }
    this.#pumpRealtimeQueue();
  }

  #reconcileRealtimeChannelsOnConfigChange(snapshot: CoreDataServiceSnapshot): void {
    for (const channel of [...this.#realtimeChannels.values()]) {
      const connection = getOwnConnection(snapshot, channel.connectionId);
      const nextKey = realtimeConnectionKey(connection);
      if (nextKey === channel.configKey) {
        continue;
      }
      this.#invalidateRealtimeChannel(channel, connection, nextKey, true);
    }
    this.#pumpRealtimeQueue();
  }

  #invalidateRealtimeChannel(
    channel: RealtimeChannel,
    connection: DeepReadonly<DataConnection> | undefined,
    nextKey: string,
    deferPostWhenPreviouslyConfigured: boolean,
  ): void {
    const hadConfiguredEndpoint = channel.configuredEndpointMethod !== null;
    channel.configKey = nextKey;
    channel.configuredEndpointMethod = connection?.deviceEndpoints?.deviceRealtime?.method ?? null;
    this.#abortRealtimeRun(channel);
    this.#clearRealtimeData(channel);

    if (channel.subscribers.size === 0) {
      this.#realtimeChannels.delete(channel.connectionId);
      this.#resolveRealtimeWaiters(channel);
      return;
    }

    const prepared = this.#prepareRealtimeRequest(channel);
    if (!prepared.ok) {
      this.#setRealtimeConfigError(channel, prepared.method, prepared.problems);
      this.#resolveRealtimeWaiters(channel);
      return;
    }
    channel.method = prepared.method;
    if (prepared.method === "POST" && deferPostWhenPreviouslyConfigured && hadConfiguredEndpoint) {
      channel.status = "idle";
      channel.phase = "waiting";
      this.#publishRealtimeChannel(channel);
      this.#resolveRealtimeWaiters(channel);
      return;
    }
    this.#enqueueRealtimeChannel(channel, { resetErrorToLoading: true });
  }

  #disposeRealtimeChannels(): void {
    this.#realtimeQueue.length = 0;
    for (const channel of [...this.#realtimeChannels.values()]) {
      this.#abortRealtimeRun(channel);
      this.#clearRealtimeData(channel);
      channel.subscribers.clear();
      channel.phase = "idle";
      this.#syncRealtimeState(channel);
      this.#resolveRealtimeWaiters(channel);
    }
    this.#realtimeChannels.clear();
    this.#activeRealtimeChannels.clear();
  }

  #clearRealtimeData(channel: RealtimeChannel): void {
    const empty = freezeDeviceRealtimeRecords([]);
    channel.status = "idle";
    channel.phase = "idle";
    channel.records = empty.records;
    channel.recordsByDeviceId = empty.recordsByDeviceId;
    channel.receivedAt = null;
    channel.nextRefreshAt = null;
    channel.retryBackoffMs = null;
    channel.failureCount = 0;
    channel.paused = null;
    channel.problems = Object.freeze([]);
  }

  #prepareRealtimeRequest(channel: RealtimeChannel):
    | { ok: true; method: DataQueryMethod; request: DataRequestSummary }
    | {
        ok: false;
        method: DataQueryMethod | null;
        problems: readonly DataDeviceRealtimeProblem[];
      } {
    const snapshot = this.#getSnapshot();
    const connection = getOwnConnection(snapshot, channel.connectionId);
    if (!connection) {
      return {
        ok: false,
        method: null,
        problems: [
          {
            code: "connection-not-found",
            message: `Connection ${channel.connectionId} does not exist.`,
          },
        ],
      };
    }
    const endpoint = connection.deviceEndpoints?.deviceRealtime;
    if (!endpoint) {
      return {
        ok: false,
        method: null,
        problems: [
          {
            code: "endpoint-not-configured",
            message: "This device endpoint is not configured.",
          },
        ],
      };
    }
    const built = buildDataQueryRequest(snapshot, {
      ...endpoint,
      connectionId: channel.connectionId,
    });
    if (!built.ok) {
      return {
        ok: false,
        method: endpoint.method,
        problems: built.problems.map((problem) => ({
          code: problem.code,
          message: problem.message,
          ...(problem.status !== undefined ? { status: problem.status } : {}),
        })),
      };
    }
    if (!this.#executor) {
      return {
        ok: false,
        method: endpoint.method,
        problems: [
          {
            code: "executor-unavailable",
            message: "No host request executor is configured.",
          },
        ],
      };
    }
    const credentialProblem = this.#credentialProblem(
      channel.connectionId,
      built.summary.credentialRef,
    );
    if (credentialProblem) {
      return {
        ok: false,
        method: endpoint.method,
        problems: [
          {
            code: credentialProblem.code,
            message: credentialProblem.message,
          },
        ],
      };
    }
    return { ok: true, method: endpoint.method, request: built.summary };
  }

  #setRealtimeConfigError(
    channel: RealtimeChannel,
    method: DataQueryMethod | null,
    problems: readonly DataDeviceRealtimeProblem[],
  ): void {
    this.#abortRealtimeRun(channel);
    const empty = freezeDeviceRealtimeRecords([]);
    channel.method = method;
    channel.status = "error";
    channel.phase = "idle";
    channel.records = empty.records;
    channel.recordsByDeviceId = empty.recordsByDeviceId;
    channel.receivedAt = null;
    channel.nextRefreshAt = null;
    channel.retryBackoffMs = null;
    channel.failureCount = 0;
    channel.paused = null;
    channel.problems = Object.freeze(problems.map((problem) => Object.freeze({ ...problem })));
    this.#publishRealtimeChannel(channel);
  }

  #enqueueRealtimeChannel(
    channel: RealtimeChannel,
    options: { resetErrorToLoading: boolean },
  ): void {
    if (this.#disposed) {
      return;
    }
    if (this.#realtimeChannels.get(channel.connectionId) !== channel) {
      return;
    }
    if (channel.phase === "queued" || channel.phase === "requesting") {
      return;
    }
    this.#clearRealtimeTimers(channel);
    channel.paused = null;
    channel.nextRefreshAt = null;
    if (
      channel.status === "idle" ||
      channel.status === "paused" ||
      (options.resetErrorToLoading && channel.status === "error")
    ) {
      channel.status = "loading";
      channel.problems = Object.freeze([]);
    }
    channel.phase = "queued";
    if (!this.#realtimeQueue.includes(channel.connectionId)) {
      this.#realtimeQueue.push(channel.connectionId);
    }
    this.#publishRealtimeChannel(channel);
    this.#pumpRealtimeQueue();
  }

  #pumpRealtimeQueue(): void {
    while (
      !this.#disposed &&
      this.#activeRealtimeChannels.size < MAX_CONCURRENT_REALTIME_REQUESTS
    ) {
      const connectionId = this.#realtimeQueue.shift();
      if (connectionId === undefined) {
        break;
      }
      const channel = this.#realtimeChannels.get(connectionId);
      if (!channel || channel.phase !== "queued") {
        continue;
      }
      void this.#runRealtimeChannel(channel);
    }
  }

  async #runRealtimeChannel(channel: RealtimeChannel): Promise<void> {
    if (
      this.#disposed ||
      this.#realtimeChannels.get(channel.connectionId) !== channel ||
      channel.phase !== "queued"
    ) {
      return;
    }
    const prepared = this.#prepareRealtimeRequest(channel);
    const executor = this.#executor;
    if (!prepared.ok || !executor) {
      const problems = prepared.ok
        ? [{ code: "executor-unavailable", message: "No host request executor is configured." }]
        : prepared.problems;
      this.#setRealtimeConfigError(channel, prepared.method, problems);
      this.#resolveRealtimeWaiters(channel);
      this.#pumpRealtimeQueue();
      return;
    }

    const token = ++channel.runToken;
    const controller = new AbortController();
    channel.controller = controller;
    channel.method = prepared.method;
    channel.phase = "requesting";
    channel.paused = null;
    channel.nextRefreshAt = null;
    channel.lastAttemptAt = Date.now();
    this.#activeRealtimeChannels.add(channel.connectionId);
    this.#publishRealtimeChannel(channel);
    if (!this.#isCurrentRealtimeRun(channel, token)) {
      return;
    }

    channel.timeoutTimer = setTimeout(() => {
      if (!this.#isCurrentRealtimeRun(channel, token)) {
        return;
      }
      controller.abort();
      this.#completeRealtimeChannel(
        channel,
        token,
        transportRealtimeOutcome(prepared.method, {
          code: "request-timeout",
          message: `The request exceeded ${prepared.request.timeoutMs} ms.`,
        }),
      );
    }, prepared.request.timeoutMs);

    const requestDescriptor: DataRequestDescriptor = Object.freeze({
      method: prepared.request.method,
      readOnly: prepared.request.readOnly,
      url: prepared.request.url,
      headers: prepared.request.headers,
      body: prepared.request.body,
      auth: prepared.request.auth,
      credentialRef: prepared.request.credentialRef,
      timeoutMs: prepared.request.timeoutMs,
      maxResponseBytes: this.#maxResponseBytes,
      signal: controller.signal,
    });

    let descriptor: DataResponseDescriptor | null;
    try {
      const aborted = new Promise<null>((resolve) => {
        if (controller.signal.aborted) {
          resolve(null);
          return;
        }
        controller.signal.addEventListener("abort", () => resolve(null), { once: true });
      });
      descriptor = await Promise.race([executor(requestDescriptor), aborted]);
    } catch (error) {
      if (!this.#isCurrentRealtimeRun(channel, token)) {
        return;
      }
      this.#completeRealtimeChannel(
        channel,
        token,
        transportRealtimeOutcome(prepared.method, {
          code: "request-failed",
          message: error instanceof Error ? error.message : String(error),
        }),
      );
      return;
    }
    if (descriptor === null || !this.#isCurrentRealtimeRun(channel, token)) {
      return;
    }
    this.#completeRealtimeChannel(
      channel,
      token,
      this.#interpretRealtimeResponse(prepared.method, descriptor),
    );
  }

  #interpretRealtimeResponse(
    method: DataQueryMethod,
    descriptor: DataResponseDescriptor,
  ): RealtimeOutcome {
    const receivedAt = Date.now();
    const evaluation = evaluateDataResponse(descriptor, {
      receivedAt,
      maxResponseBytes: this.#maxResponseBytes,
    });
    if (evaluation.kind === "failure") {
      return responseRealtimeFailureOutcome(evaluation.failure, method, receivedAt);
    }
    const validation = validateDeviceEndpointResponse(
      "deviceRealtime",
      evaluation.kind === "success" ? evaluation.json : undefined,
    );
    if (!validation.ok) {
      return {
        kind: "fatal",
        problems: [
          {
            code: "response-device-contract",
            responsePath: validation.path,
            message: `The response does not match the device interface at ${validation.path}.`,
          },
        ],
      };
    }
    return {
      kind: "success",
      // validateDeviceEndpointResponse verified every record against DataDeviceRealtimeItem.
      records: (evaluation.kind === "success"
        ? evaluation.json
        : []) as unknown as DataDeviceRealtimeItem[],
      receivedAt,
    };
  }

  #completeRealtimeChannel(
    channel: RealtimeChannel,
    token: number,
    outcome: RealtimeOutcome,
  ): void {
    if (!this.#isCurrentRealtimeRun(channel, token)) {
      return;
    }
    if (channel.timeoutTimer !== null) {
      clearTimeout(channel.timeoutTimer);
      channel.timeoutTimer = null;
    }
    channel.controller = null;
    channel.runToken += 1;
    this.#activeRealtimeChannels.delete(channel.connectionId);
    channel.lastCompletedAt = Date.now();

    if (outcome.kind === "success") {
      const frozen = freezeDeviceRealtimeRecords(outcome.records);
      channel.records = frozen.records;
      channel.recordsByDeviceId = frozen.recordsByDeviceId;
      channel.receivedAt = outcome.receivedAt;
      channel.status = "ready";
      channel.failureCount = 0;
      channel.retryBackoffMs = null;
      channel.paused = null;
      channel.problems = Object.freeze([]);
      if (channel.subscribers.size > 0) {
        channel.phase = "waiting";
        if (channel.method === "GET") {
          this.#scheduleRealtimePoll(channel, DEFAULT_DATA_QUERY_REFRESH_INTERVAL_MS);
        } else {
          channel.nextRefreshAt = null;
        }
      } else {
        channel.phase = "idle";
        channel.nextRefreshAt = null;
      }
    } else if (outcome.kind === "retry") {
      const empty = freezeDeviceRealtimeRecords([]);
      channel.records = empty.records;
      channel.recordsByDeviceId = empty.recordsByDeviceId;
      channel.receivedAt = null;
      channel.status = "error";
      channel.paused = null;
      channel.problems = Object.freeze(
        outcome.problems.map((problem) => Object.freeze({ ...problem })),
      );
      channel.failureCount += 1;
      if (channel.subscribers.size > 0 && channel.method === "GET") {
        const backoff = Math.min(
          MAX_DATA_QUERY_RETRY_BACKOFF_MS,
          DEFAULT_DATA_QUERY_REFRESH_INTERVAL_MS * 2 ** Math.min(channel.failureCount - 1, 16),
        );
        const delay = Math.max(backoff, outcome.retryAfterMs ?? 0);
        channel.retryBackoffMs = delay;
        channel.phase = "waiting";
        this.#scheduleRealtimePoll(channel, delay);
      } else {
        channel.retryBackoffMs = null;
        channel.nextRefreshAt = null;
        channel.phase = channel.subscribers.size > 0 ? "waiting" : "idle";
      }
    } else if (outcome.kind === "paused") {
      const empty = freezeDeviceRealtimeRecords([]);
      channel.records = empty.records;
      channel.recordsByDeviceId = empty.recordsByDeviceId;
      channel.receivedAt = null;
      channel.status = "paused";
      channel.phase = "paused";
      channel.failureCount = 0;
      channel.retryBackoffMs = null;
      channel.nextRefreshAt = null;
      channel.paused = Object.freeze({ kind: "authentication", status: outcome.status });
      channel.problems = Object.freeze(
        outcome.problems.map((problem) => Object.freeze({ ...problem })),
      );
    } else {
      const empty = freezeDeviceRealtimeRecords([]);
      channel.records = empty.records;
      channel.recordsByDeviceId = empty.recordsByDeviceId;
      channel.receivedAt = null;
      channel.status = "error";
      channel.failureCount = 0;
      channel.retryBackoffMs = null;
      channel.nextRefreshAt = null;
      channel.paused = null;
      channel.problems = Object.freeze(
        outcome.problems.map((problem) => Object.freeze({ ...problem })),
      );
      channel.phase = channel.subscribers.size > 0 ? "waiting" : "idle";
    }

    this.#publishRealtimeChannel(channel);
    this.#resolveRealtimeWaiters(channel);
    this.#pumpRealtimeQueue();
  }

  #scheduleRealtimePoll(channel: RealtimeChannel, delay: number): void {
    this.#clearRealtimePollTimer(channel);
    if (channel.method !== "GET" || channel.subscribers.size === 0 || this.#disposed) {
      channel.nextRefreshAt = null;
      return;
    }
    channel.nextRefreshAt = Date.now() + delay;
    channel.pollTimer = setTimeout(() => {
      channel.pollTimer = null;
      if (
        this.#disposed ||
        this.#realtimeChannels.get(channel.connectionId) !== channel ||
        channel.subscribers.size === 0 ||
        channel.phase !== "waiting"
      ) {
        return;
      }
      this.#enqueueRealtimeChannel(channel, { resetErrorToLoading: false });
    }, clampDelay(delay));
  }

  #isCurrentRealtimeRun(channel: RealtimeChannel, token: number): boolean {
    return (
      !this.#disposed &&
      this.#realtimeChannels.get(channel.connectionId) === channel &&
      channel.runToken === token &&
      channel.phase === "requesting"
    );
  }

  #abortRealtimeRun(channel: RealtimeChannel): void {
    channel.runToken += 1;
    this.#clearRealtimeTimers(channel);
    if (channel.controller) {
      channel.controller.abort();
      channel.controller = null;
    }
    this.#activeRealtimeChannels.delete(channel.connectionId);
    const index = this.#realtimeQueue.indexOf(channel.connectionId);
    if (index >= 0) {
      this.#realtimeQueue.splice(index, 1);
    }
  }

  #clearRealtimeTimers(channel: RealtimeChannel): void {
    if (channel.timeoutTimer !== null) {
      clearTimeout(channel.timeoutTimer);
      channel.timeoutTimer = null;
    }
    this.#clearRealtimePollTimer(channel);
  }

  #clearRealtimePollTimer(channel: RealtimeChannel): void {
    if (channel.pollTimer !== null) {
      clearTimeout(channel.pollTimer);
      channel.pollTimer = null;
    }
  }

  #syncRealtimeState(channel: RealtimeChannel): void {
    channel.state = Object.freeze({
      connectionId: channel.connectionId,
      status: channel.status,
      phase: channel.phase,
      refreshing: channel.phase === "queued" || channel.phase === "requesting",
      method: channel.method,
      records: channel.records,
      recordsByDeviceId: channel.recordsByDeviceId,
      receivedAt: channel.receivedAt,
      lastAttemptAt: channel.lastAttemptAt,
      lastCompletedAt: channel.lastCompletedAt,
      nextRefreshAt: channel.nextRefreshAt,
      retryBackoffMs: channel.retryBackoffMs,
      paused: channel.paused,
      problems: channel.problems,
      subscriberCount: channel.subscribers.size,
      authRevision: this.#hostRevision,
    });
  }

  #publishRealtimeChannel(channel: RealtimeChannel): void {
    this.#syncRealtimeState(channel);
    for (const subscriber of [...channel.subscribers]) {
      this.#notifyRealtimeSubscriber(subscriber, channel.state);
    }
  }

  #notifyRealtimeSubscriber(
    subscriber: DataDeviceRealtimeSubscriber,
    state: DataDeviceRealtimeState,
  ): void {
    try {
      subscriber(state);
    } catch {
      // Runtime subscribers must not affect request lifecycle results.
    }
  }

  #resolveRealtimeWaiters(channel: RealtimeChannel): void {
    const waiters = channel.waiters.splice(0);
    for (const resolve of waiters) {
      resolve(channel.state);
    }
  }

  #publish(state: DataServiceState): void {
    this.#state = Object.freeze({
      executorAvailable: state.executorAvailable,
      configRevision: state.configRevision,
      run: state.run,
    });
    for (const subscriber of [...this.#subscribers]) {
      try {
        subscriber(this.#state);
      } catch {
        // Runtime subscribers must not affect request lifecycle results.
      }
    }
  }
}

function getOwnConnection(
  snapshot: CoreDataServiceSnapshot,
  connectionId: string,
): DeepReadonly<DataConnection> | undefined {
  return Object.prototype.hasOwnProperty.call(snapshot.dataSources.connections, connectionId)
    ? snapshot.dataSources.connections[connectionId]
    : undefined;
}

function getOwnBinding(snapshot: CoreDataServiceSnapshot, nodeId: string) {
  return Object.prototype.hasOwnProperty.call(snapshot.dataSources.bindings, nodeId)
    ? (snapshot.dataSources.bindings[nodeId] ?? null)
    : null;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function sameCredentials(
  left: readonly DataCredentialDescriptor[],
  right: readonly DataCredentialDescriptor[],
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (credential, index) =>
        credential.ref === right[index]?.ref &&
        credential.label === right[index]?.label &&
        credential.available === right[index]?.available,
    )
  );
}

function dataSourcesKey(snapshot: CoreDataServiceSnapshot): string {
  return JSON.stringify(snapshot.dataSources);
}

function dataSourcesRunKey(snapshot: CoreDataServiceSnapshot, connectionId: string): string {
  return stableJson({
    connection: getOwnConnection(snapshot, connectionId) ?? null,
  });
}

function normalizeMaxResponseBytes(value: number | null | undefined): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : DEFAULT_DATA_MAX_RESPONSE_BYTES;
}

function parseRetryAfter(headers: Readonly<Record<string, string>>, now: number): number | null {
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() !== "retry-after") {
      continue;
    }
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      return Math.max(0, Number(trimmed) * 1000);
    }
    const date = Date.parse(trimmed);
    if (Number.isFinite(date)) {
      return Math.max(0, date - now);
    }
  }
  return null;
}

function clampDelay(delay: number): number {
  return Math.max(0, Math.min(delay, 2_147_483_647));
}

function realtimeConnectionKey(connection: DeepReadonly<DataConnection> | undefined): string {
  if (!connection) {
    return "null";
  }
  return stableJson({
    baseUrl: connection.baseUrl,
    auth: connection.auth,
    headers: connection.headers,
    timeoutMs: connection.timeoutMs,
    deviceRealtime: connection.deviceEndpoints?.deviceRealtime ?? null,
  });
}

function responseRealtimeFailureOutcome(
  failure: DataResponseFailure,
  method: DataQueryMethod,
  receivedAt: number,
): RealtimeOutcome {
  const problem: DataDeviceRealtimeProblem = {
    code: failure.code,
    ...(failure.status !== null ? { status: failure.status } : {}),
    message: failure.message,
  };
  if (failure.code === "response-auth" && failure.status !== null) {
    return { kind: "paused", status: failure.status, problems: [problem] };
  }
  if (failure.retryable && method === "GET") {
    return {
      kind: "retry",
      retryAfterMs: failure.response ? parseRetryAfter(failure.response.headers, receivedAt) : null,
      problems: [problem],
    };
  }
  return { kind: "fatal", problems: [problem] };
}

function transportRealtimeOutcome(
  method: DataQueryMethod,
  problem: DataDeviceRealtimeProblem,
): RealtimeOutcome {
  return method === "GET"
    ? { kind: "retry", retryAfterMs: null, problems: [problem] }
    : { kind: "fatal", problems: [problem] };
}

function disposedHandle(
  runId: string,
  connectionId: string,
  configRevision: number,
): DataQueryRunHandle {
  const now = Date.now();
  const result: DataQueryRunResult = Object.freeze({
    id: runId,
    connectionId,
    status: "error",
    configRevision,
    startedAt: now,
    completedAt: now,
    elapsedMs: 0,
    request: null,
    response: null,
    problems: Object.freeze([
      {
        code: "service-disposed",
        field: "request",
        connectionId,
        message: "The editor data service has been disposed.",
      } satisfies DataQueryProblem,
    ]),
    current: false,
  });
  return {
    id: runId,
    configRevision,
    result: Promise.resolve(result),
    cancel() {},
  };
}
