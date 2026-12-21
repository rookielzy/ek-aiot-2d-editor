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
  usesLiveInput,
  type MotionViewer,
  collectBoundDataConnectionIds,
  createCoreDataService,
  findBoundNodeIdsByDevice,
  listNodeDeviceBindings,
  createRuntimeProjector,
  type ReadingDiagnostic,
  type AmbiguousBindingKey,
  type BindingValues,
  type ScopedBindingValue,
  type CoreDataService,
  type DataCredentialDescriptor,
  type DataRequestExecutor,
  type DataServiceState,
  type EditorModeType,
  type NodeBindingEnumLabels,
  type FeedbackIssues,
  type NodeBindingValues,
  type PipeBindingValues,
} from "@ek-aiot/2d-editor-core";

import type { EditorStore } from "../../stores/editor.store";
import type { EditorShellDataService } from "../hostExtensions";
import { useDeviceRealtimeSubscriptions } from "./useDeviceRealtimeSubscriptions";

export interface UseDataSourcesServiceOptions {
  readonly store: EditorStore;
  readonly mode: () => EditorModeType;
  readonly previewSource?: () => MotionViewer["previewSource"];
  readonly hostBindingValues: () => BindingValues;
  readonly hostScopedBindingValues: () => readonly ScopedBindingValue[] | undefined;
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
  readonly readingDiagnostics: ComputedRef<readonly ReadingDiagnostic[]>;
  readonly ambiguousBindingKeys: ComputedRef<readonly AmbiguousBindingKey[]>;
  readonly feedbackIssues: ComputedRef<FeedbackIssues | undefined>;
  readonly resolvedBindingValues: ComputedRef<BindingValues>;
  readonly resolvedNodeBindingValues: ComputedRef<NodeBindingValues | undefined>;
  readonly resolvedNodeEnumLabels: ComputedRef<NodeBindingEnumLabels | undefined>;
  readonly resolvedPipeBindingValues: ComputedRef<PipeBindingValues | undefined>;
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

  const live = computed(() => usesLiveInput(options.mode(), options.previewSource?.()));
  const displayConnectionIds = computed<readonly string[]>(() => {
    if (!live.value) {
      return [];
    }
    void store.documentRevision;
    return collectBoundDataConnectionIds({
      dataSources: store.dataSources,
      nodes: store.nodes,
    });
  });

  const realtime = useDeviceRealtimeSubscriptions(() => service, displayConnectionIds);

  let project = createRuntimeProjector();
  const tick = shallowRef(0);
  watch(
    live,
    () => {
      project = createRuntimeProjector();
    },
    { flush: "sync" },
  );
  const projectedRuntime = computed(() => {
    const hostValues = options.hostBindingValues();
    if (!live.value) {
      return {
        bindingValues: hostValues,
        readingDiagnostics: [],
        nextExpiryAt: undefined,
        ambiguousBindingKeys: [],
        feedbackIssues: undefined,
        nodeBindingValues: undefined as NodeBindingValues | undefined,
        nodeEnumLabels: undefined as NodeBindingEnumLabels | undefined,
        pipeBindingValues: undefined as PipeBindingValues | undefined,
      };
    }
    void realtime.version.value;
    void store.documentRevision;
    void tick.value;
    const projected = project({
      snapshot: { dataSources: store.dataSources, nodes: store.nodes },
      realtimeByConnectionId: realtime.states,
      hostBindingValues: hostValues,
      hostScopedBindingValues: options.hostScopedBindingValues(),
    });
    const hasNodeValues = Object.keys(projected.nodeBindingValues).length > 0;
    const hasEnumLabels = Object.keys(projected.nodeEnumLabels).length > 0;
    const hasPipeValues = Object.keys(projected.pipeBindingValues).length > 0;
    return {
      readingDiagnostics: projected.readingDiagnostics,
      nextExpiryAt: projected.nextExpiryAt,
      bindingValues: projected.bindingValues,
      feedbackIssues: projected.feedbackIssues,
      ambiguousBindingKeys: projected.ambiguousBindingKeys,
      nodeBindingValues: hasNodeValues ? projected.nodeBindingValues : undefined,
      nodeEnumLabels: hasEnumLabels ? projected.nodeEnumLabels : undefined,
      pipeBindingValues: hasPipeValues ? projected.pipeBindingValues : undefined,
    };
  });

  watch(
    projectedRuntime,
    ({ nextExpiryAt }, _, cleanup) => {
      if (nextExpiryAt === undefined) return;
      const timer = setTimeout(
        () => {
          tick.value++;
        },
        Math.min(2147483647, Math.max(0, nextExpiryAt - Date.now())),
      );
      cleanup(() => clearTimeout(timer));
    },
    { immediate: true },
  );
  const resolvedBindingValues = computed(() => projectedRuntime.value.bindingValues);
  const resolvedNodeBindingValues = computed(() => projectedRuntime.value.nodeBindingValues);
  const resolvedNodeEnumLabels = computed(() => projectedRuntime.value.nodeEnumLabels);
  const resolvedPipeBindingValues = computed(() => projectedRuntime.value.pipeBindingValues);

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
    feedbackIssues: computed(() => projectedRuntime.value.feedbackIssues),
    readingDiagnostics: computed(() => projectedRuntime.value.readingDiagnostics),
    ambiguousBindingKeys: computed(() => projectedRuntime.value.ambiguousBindingKeys),
    resolvedBindingValues,
    resolvedNodeBindingValues,
    resolvedNodeEnumLabels,
    resolvedPipeBindingValues,
    shellDataService,
  };
}
