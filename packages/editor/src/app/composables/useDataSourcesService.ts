import {
  computed,
  onScopeDispose,
  shallowRef,
  toRaw,
  watch,
  type ComputedRef,
  type Ref,
} from "vue";
import {
  EditorMode,
  collectBoundDataConnectionIds,
  createCoreDataService,
  findBoundNodeIdsByDevice,
  listNodeDeviceBindings,
  projectDataSourceRuntimeValues,
  type BindingValues,
  type CoreDataService,
  type DataCredentialDescriptor,
  type DataRequestExecutor,
  type DataServiceState,
  type EditorModeType,
  type NodeBindingEnumLabels,
  type NodeBindingValues,
} from "@ek-aiot/2d-editor-core";

import type { EditorStore } from "../../stores/editor.store";
import type { EditorShellDataService } from "../hostExtensions";
import { useDeviceRealtimeSubscriptions } from "./useDeviceRealtimeSubscriptions";

export interface UseDataSourcesServiceOptions {
  readonly store: EditorStore;
  readonly mode: () => EditorModeType;
  readonly hostBindingValues: () => BindingValues;
  readonly executor: () => DataRequestExecutor | null | undefined;
  readonly credentials: () => readonly DataCredentialDescriptor[] | undefined;
  readonly authRevision: () => number | string | undefined;
  readonly maxResponseBytes: () => number | undefined;
}

export interface UseDataSourcesServiceResult {
  readonly service: CoreDataService;
  readonly state: Readonly<Ref<DataServiceState>>;
  readonly revision: ComputedRef<string>;
  readonly credentials: ComputedRef<readonly DataCredentialDescriptor[]>;
  readonly resolvedBindingValues: ComputedRef<BindingValues>;
  readonly resolvedNodeBindingValues: ComputedRef<NodeBindingValues | undefined>;
  readonly resolvedNodeEnumLabels: ComputedRef<NodeBindingEnumLabels | undefined>;
  readonly shellDataService: EditorShellDataService;
}

function normalizeCredentials(
  credentials: readonly DataCredentialDescriptor[] | undefined,
): DataCredentialDescriptor[] {
  if (!Array.isArray(credentials)) return [];
  return credentials.map((item) => {
    const raw = toRaw(item);
    return {
      ref: raw.ref,
      label: raw.label,
      available: raw.available,
    };
  });
}

function hasFlowBoundPipe(store: EditorStore): boolean {
  return store.nodes.some((node) => {
    const geometry = node.geometryData;
    if (geometry?.kind !== "pipe_path" || !geometry.flowEnabled) return false;
    const flowKey = geometry.flowBindingKey?.trim() ?? "";
    const speedKey = geometry.flowSpeedBindingKey?.trim() ?? "";
    return flowKey.length > 0 || speedKey.length > 0;
  });
}

export function useDataSourcesService(
  options: UseDataSourcesServiceOptions,
): UseDataSourcesServiceResult {
  const { store } = options;

  let lastRawAuthRevision: number | string | undefined = options.authRevision();
  let monotonicAuthRevision =
    typeof lastRawAuthRevision === "number" &&
    Number.isFinite(lastRawAuthRevision) &&
    lastRawAuthRevision >= 0
      ? Math.floor(lastRawAuthRevision)
      : 0;

  function resolveAuthRevision(nextRaw: number | string | undefined): number {
    if (nextRaw === lastRawAuthRevision) {
      return monotonicAuthRevision;
    }
    lastRawAuthRevision = nextRaw;
    if (typeof nextRaw === "number" && Number.isFinite(nextRaw) && nextRaw >= 0) {
      monotonicAuthRevision = Math.max(monotonicAuthRevision + 1, Math.floor(nextRaw));
    } else {
      monotonicAuthRevision += 1;
    }
    return monotonicAuthRevision;
  }

  const service = createCoreDataService({
    getSnapshot: () => ({ dataSources: store.dataSources }),
    subscribeSnapshot: (listener) => store.subscribeDocumentChanges(() => listener()),
    executor: options.executor() ? toRaw(options.executor()!) : null,
    credentials: normalizeCredentials(options.credentials()),
    authRevision: monotonicAuthRevision,
    maxResponseBytes: options.maxResponseBytes(),
  });

  const state = shallowRef<DataServiceState>(service.getState());
  const revisionTick = shallowRef(0);

  const unsubscribeService = service.subscribe((nextState) => {
    state.value = nextState;
    revisionTick.value += 1;
  });

  const unsubscribeDocument = store.subscribeDocumentChanges((event) => {
    if (event.kind === "lifecycle" || event.commandType === "document.replace") {
      service.resetDeviceReads();
    }
  });

  watch(
    [
      () => options.executor(),
      () => options.credentials(),
      () => options.authRevision(),
      () => options.maxResponseBytes(),
    ],
    ([nextExecutor, nextCredentials, nextAuthRevision, nextMaxResponseBytes]) => {
      service.setHostCapabilities({
        executor: nextExecutor ? toRaw(nextExecutor) : null,
        credentials: normalizeCredentials(nextCredentials),
        authRevision: resolveAuthRevision(nextAuthRevision),
        maxResponseBytes: nextMaxResponseBytes ?? null,
      });
    },
    { deep: true },
  );

  const revision = computed(() => {
    void state.value;
    void revisionTick.value;
    return `${service.getAuthRevision()}:${service.getDeviceReadRevision()}`;
  });

  const credentials = computed<readonly DataCredentialDescriptor[]>(() => {
    void state.value;
    void revisionTick.value;
    return service.getCredentials();
  });

  const displayConnectionIds = computed<readonly string[]>(() => {
    if (options.mode() !== EditorMode.DISPLAY) {
      return [];
    }
    void store.documentRevision;
    const ids = new Set(collectBoundDataConnectionIds({ dataSources: store.dataSources }));
    if (hasFlowBoundPipe(store)) {
      for (const connection of Object.values(store.dataSources.connections)) {
        if (connection.deviceEndpoints?.deviceRealtime) {
          ids.add(connection.id);
        }
      }
    }
    return [...ids].sort((left, right) => left.localeCompare(right));
  });

  const realtime = useDeviceRealtimeSubscriptions(() => service, displayConnectionIds);

  const projectedRuntime = computed(() => {
    const hostValues = options.hostBindingValues();
    if (options.mode() !== EditorMode.DISPLAY) {
      return {
        bindingValues: hostValues,
        nodeBindingValues: undefined as NodeBindingValues | undefined,
        nodeEnumLabels: undefined as NodeBindingEnumLabels | undefined,
      };
    }
    void realtime.version.value;
    void store.documentRevision;
    const projected = projectDataSourceRuntimeValues({
      snapshot: { dataSources: store.dataSources },
      realtimeByConnectionId: realtime.states,
      hostBindingValues: hostValues,
    });
    const hasNodeValues = Object.keys(projected.nodeBindingValues).length > 0;
    const hasEnumLabels = Object.keys(projected.nodeEnumLabels).length > 0;
    return {
      bindingValues: projected.bindingValues,
      nodeBindingValues: hasNodeValues ? projected.nodeBindingValues : undefined,
      nodeEnumLabels: hasEnumLabels ? projected.nodeEnumLabels : undefined,
    };
  });

  const resolvedBindingValues = computed(() => projectedRuntime.value.bindingValues);
  const resolvedNodeBindingValues = computed(() => projectedRuntime.value.nodeBindingValues);
  const resolvedNodeEnumLabels = computed(() => projectedRuntime.value.nodeEnumLabels);

  const shellDataService: EditorShellDataService = Object.freeze<EditorShellDataService>({
    getDeviceRealtime: (connectionId, deviceId) =>
      service.getDeviceRealtime(connectionId, deviceId),
    getNodeDeviceRealtime: (nodeId) => service.getNodeDeviceRealtime(nodeId),
    subscribeNodeDeviceRealtime: (nodeId, subscriber) =>
      service.subscribeNodeDeviceRealtime(nodeId, subscriber),
    listNodeDeviceBindings: () => listNodeDeviceBindings({ dataSources: store.dataSources }),
    findBoundNodeIdsByDevice: (connectionId, deviceId) =>
      findBoundNodeIdsByDevice({ dataSources: store.dataSources }, connectionId, deviceId),
  });

  onScopeDispose(() => {
    unsubscribeDocument();
    unsubscribeService();
    service.dispose();
  });

  return {
    service,
    state,
    revision,
    credentials,
    resolvedBindingValues,
    resolvedNodeBindingValues,
    resolvedNodeEnumLabels,
    shellDataService,
  };
}
