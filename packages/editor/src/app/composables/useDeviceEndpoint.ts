import { shallowRef, watch, type Ref } from "vue";
import type {
  DataConnection,
  DataDeviceEndpointKind,
  DataDeviceReadResult,
  DeepReadonly,
  EditorDataService,
} from "@ek-aiot/2d-editor-core";

export interface DeviceEndpointSource {
  readonly service: Readonly<Ref<EditorDataService | null | undefined>>;
  readonly revision: Readonly<Ref<string>>;
}

export function startDeviceEndpoint<Kind extends DataDeviceEndpointKind>(
  service: EditorDataService | null | undefined,
  connection: DeepReadonly<DataConnection>,
  kind: Kind,
  receive: (result: DataDeviceReadResult<Kind>) => void,
): () => void {
  if (!service?.readDeviceEndpoint) {
    receive({ ok: false, message: "The editor does not provide device requests." });
    return () => {};
  }
  const method = connection.deviceEndpoints?.[kind]?.method;
  if (!method) {
    receive({ ok: false, message: "This device endpoint is not configured." });
    return () => {};
  }

  const readEndpoint = service.readDeviceEndpoint.bind(service);
  const controller = new AbortController();
  void (async () => {
    const result = await readEndpoint(connection.id, kind, controller.signal);
    if (controller.signal.aborted) return;
    receive(result);
  })();
  return () => {
    controller.abort();
  };
}

export function useDeviceEndpoint<Kind extends DataDeviceEndpointKind>(
  source: DeviceEndpointSource,
  connection: () => DeepReadonly<DataConnection> | undefined,
  kind: Kind,
  refresh: () => number = () => 0,
): Readonly<Ref<DataDeviceReadResult<Kind> | undefined>> {
  const result = shallowRef<DataDeviceReadResult<Kind> | undefined>(undefined);
  watch(
    [source.service, source.revision, () => JSON.stringify(connection()), refresh],
    ([service], _previous, onCleanup) => {
      result.value = undefined;
      const current = connection();
      if (!current) return;
      onCleanup(
        startDeviceEndpoint(service, current, kind, (next) => {
          result.value = next;
        }),
      );
    },
    { immediate: true },
  );
  return result;
}
