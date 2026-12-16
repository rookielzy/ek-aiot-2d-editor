import {
  createCoreDataService,
  type CoreDataService,
  type DataConnection,
  type DataCredentialDescriptor,
  type DataDeviceEndpointKind,
  type DataDeviceReadResult,
  type DataDeviceRealtimeState,
  type DataRequestExecutor,
  type DeepReadonly,
  type EditorDataService,
} from "@ek-aiot/2d-editor-core";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import type { EditorController } from "../controller/editorController";

const EMPTY_CREDENTIALS: readonly DataCredentialDescriptor[] = Object.freeze([]);
const ENDPOINT_UNAVAILABLE: DataDeviceReadResult<DataDeviceEndpointKind> = Object.freeze({
  ok: false,
  message: "The editor does not provide device requests.",
});
const ENDPOINT_MISSING: DataDeviceReadResult<DataDeviceEndpointKind> = Object.freeze({
  ok: false,
  message: "This device endpoint is not configured.",
});

export type UseDataSourcesServiceOptions = {
  readonly controller: EditorController;
  readonly executor?: DataRequestExecutor | null;
  readonly credentials?: readonly DataCredentialDescriptor[];
  readonly authRevision?: number | string;
  readonly maxResponseBytes?: number;
};

function initialNumericAuthRevision(raw: number | string | undefined): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) {
    return raw;
  }
  return 0;
}

export function useDataSourcesService(options: UseDataSourcesServiceOptions): CoreDataService {
  const { controller, executor = null, credentials, authRevision, maxResponseBytes } = options;

  const latestPropsRef = useRef({
    executor,
    credentials: credentials ?? EMPTY_CREDENTIALS,
    authRevision,
    maxResponseBytes,
  });
  latestPropsRef.current = {
    executor,
    credentials: credentials ?? EMPTY_CREDENTIALS,
    authRevision,
    maxResponseBytes,
  };

  function createBoundService(targetController: EditorController): CoreDataService {
    let instance: CoreDataService | null = null;
    const props = latestPropsRef.current;
    instance = createCoreDataService({
      getSnapshot: () => ({ dataSources: targetController.getSnapshot().document.dataSources }),
      subscribeSnapshot: (listener) =>
        targetController.subscribeDocumentChanges((event) => {
          listener();
          if (event.kind === "lifecycle" || event.commandType === "document.replace") {
            instance?.resetDeviceReads();
          }
        }),
      executor: props.executor,
      credentials: props.credentials,
      authRevision: initialNumericAuthRevision(props.authRevision),
      ...(props.maxResponseBytes === undefined ? {} : { maxResponseBytes: props.maxResponseBytes }),
    });
    return instance;
  }

  const [service, setService] = useState<CoreDataService>(() => createBoundService(controller));
  const serviceRef = useRef<CoreDataService | null>(service);
  const controllerRef = useRef<EditorController>(controller);
  const lastAuthPropByServiceRef = useRef<{
    service: CoreDataService;
    authRevision: number | string | undefined;
  }>({ service, authRevision });

  useEffect(() => {
    let active = serviceRef.current;
    if (!active || active.disposed || controllerRef.current !== controller) {
      active = createBoundService(controller);
      serviceRef.current = active;
      controllerRef.current = controller;
      lastAuthPropByServiceRef.current = {
        service: active,
        authRevision: latestPropsRef.current.authRevision,
      };
      setService(active);
    }
    return () => {
      active?.dispose();
      if (serviceRef.current === active) {
        serviceRef.current = null;
      }
    };
  }, [controller]);

  useEffect(() => {
    if (service.disposed) return;
    const prev = lastAuthPropByServiceRef.current;
    const authPropChanged = prev.service === service && !Object.is(prev.authRevision, authRevision);
    lastAuthPropByServiceRef.current = { service, authRevision };

    let nextAuthRevision: number | undefined;
    if (authPropChanged) {
      const numeric =
        typeof authRevision === "number" && Number.isFinite(authRevision) ? authRevision : 0;
      nextAuthRevision = Math.max(service.getAuthRevision() + 1, numeric);
    }

    service.setHostCapabilities({
      executor,
      credentials: credentials ?? EMPTY_CREDENTIALS,
      ...(nextAuthRevision === undefined ? {} : { authRevision: nextAuthRevision }),
      ...(maxResponseBytes === undefined ? {} : { maxResponseBytes }),
    });
  }, [service, executor, credentials, authRevision, maxResponseBytes]);

  return service;
}

export function useDeviceEndpoint<Kind extends DataDeviceEndpointKind>(
  service: EditorDataService | null | undefined,
  connection: DeepReadonly<DataConnection> | undefined,
  kind: Kind,
  refresh = 0,
): DataDeviceReadResult<Kind> | undefined {
  const revision = useSyncExternalStore(
    (listener) => service?.subscribe(listener) ?? (() => {}),
    () => `${service?.getAuthRevision() ?? 0}:${service?.getDeviceReadRevision?.() ?? 0}`,
    () => "0:0",
  );
  const connectionId = connection?.id;
  const method = connection?.deviceEndpoints?.[kind]?.method;
  const key = JSON.stringify([connection, revision, refresh]);
  const [state, setState] = useState<{
    key: string;
    service: EditorDataService | null | undefined;
    result: DataDeviceReadResult<Kind>;
  }>();

  useEffect(() => {
    if (!connectionId || !method || !service?.readDeviceEndpoint) return;
    const abortController = new AbortController();
    const readEndpoint = service.readDeviceEndpoint.bind(service);
    void (async () => {
      const result = await readEndpoint(connectionId, kind, abortController.signal);
      if (abortController.signal.aborted) return;
      setState({ key, service, result });
    })();
    return () => {
      abortController.abort();
    };
  }, [service, connectionId, method, kind, key]);

  if (!connectionId) return undefined;
  if (!service?.readDeviceEndpoint) return ENDPOINT_UNAVAILABLE as DataDeviceReadResult<Kind>;
  if (!method) return ENDPOINT_MISSING as DataDeviceReadResult<Kind>;
  return state?.key === key && state.service === service ? state.result : undefined;
}

export function useDeviceRealtimeSubscriptions(
  service: EditorDataService | null | undefined,
  connectionIds: readonly string[],
): ReadonlyMap<string, DataDeviceRealtimeState> {
  const activeKey = connectionIds.join("\0");
  const [realtimeStates, setRealtimeStates] = useState<
    ReadonlyMap<string, { service: EditorDataService; state: DataDeviceRealtimeState }>
  >(() => new Map());
  const subscriptionsRef = useRef(new Map<string, () => void>());
  const serviceRef = useRef<EditorDataService | null | undefined>(undefined);

  useEffect(() => {
    const subscriptions = subscriptionsRef.current;
    if (serviceRef.current !== service) {
      for (const unsubscribe of subscriptions.values()) {
        unsubscribe();
      }
      subscriptions.clear();
      serviceRef.current = service;
      setRealtimeStates(new Map());
    }
    if (!service || service.disposed) {
      return;
    }
    const activeIds = activeKey ? activeKey.split("\0") : [];
    const nextIds = new Set(activeIds);
    for (const [connectionId, unsubscribe] of [...subscriptions.entries()]) {
      if (!nextIds.has(connectionId)) {
        unsubscribe();
        subscriptions.delete(connectionId);
        setRealtimeStates((previous) => {
          if (!previous.has(connectionId)) return previous;
          const next = new Map(previous);
          next.delete(connectionId);
          return next;
        });
      }
    }
    for (const connectionId of activeIds) {
      if (subscriptions.has(connectionId)) {
        continue;
      }
      const unsubscribe = service.subscribeDeviceRealtime(connectionId, (nextState) => {
        setRealtimeStates((previous) => {
          const existing = previous.get(connectionId);
          if (existing && existing.service === service && existing.state === nextState) {
            return previous;
          }
          const next = new Map(previous);
          next.set(connectionId, { service, state: nextState });
          return next;
        });
      });
      subscriptions.set(connectionId, unsubscribe);
    }
  }, [activeKey, service]);

  useEffect(
    () => () => {
      for (const unsubscribe of subscriptionsRef.current.values()) {
        unsubscribe();
      }
      subscriptionsRef.current.clear();
      serviceRef.current = undefined;
    },
    [],
  );

  return useMemo(() => {
    const states = new Map<string, DataDeviceRealtimeState>();
    if (!service) {
      return states;
    }
    for (const [connectionId, entry] of realtimeStates) {
      if (entry.service === service) {
        states.set(connectionId, entry.state);
      }
    }
    return states;
  }, [realtimeStates, service]);
}
