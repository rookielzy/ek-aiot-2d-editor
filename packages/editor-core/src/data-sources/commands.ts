import {
  createClearNodeDeviceBindingCommand,
  createCreateDataConnectionCommand,
  createDeleteDataConnectionCommand,
  createDuplicateDataConnectionCommand,
  createSaveDataDeviceEndpointCommand,
  createSetNodeDeviceBindingCommand,
  createUpdateDataConnectionCommand,
  type CreateDataConnectionCommandOutput,
  type DuplicateDataConnectionCommandOutput,
} from "../commands/dataSourceCommands";
import type { DeepReadonly, DocumentCommand, JsonValue } from "../commands/types";
import type { NodeInstance } from "../types/schema";
import { validateNodeDeviceBindingInput } from "./bindings";
import { createUniqueDataConnectionName, isDataConnectionNameTaken } from "./defaults";
import { validateDataDeviceEndpointRequest } from "./query-validation";
import type {
  DataBindingProblem,
  DataConnectionDraft,
  DataConnectionInput,
  DataConnectionProblem,
  DataDeviceEndpointKind,
  DataDeviceEndpointRequest,
  EditorDataSources,
  NodeDeviceBinding,
  NodeDeviceBindingInput,
} from "./types";
import { validateDataConnectionDraft } from "./validation";
import { countDataConnectionReferences } from "./workspace";

export type DataConnectionCommandBuildResult<TOutput extends JsonValue = JsonValue> =
  | { ok: true; command: DocumentCommand<TOutput> }
  | { ok: false; problems: DataConnectionProblem[] };

export type NodeDeviceBindingCommandBuildResult =
  | { ok: true; command: DocumentCommand }
  | { ok: false; problems: DataBindingProblem[] };

export interface SaveDataConnectionOptions {
  connectionId?: string | null;
}

export function buildSaveDataConnectionCommand(
  snapshot: { readonly dataSources: DeepReadonly<EditorDataSources> },
  draft: DeepReadonly<DataConnectionInput | DataConnectionDraft>,
  options: SaveDataConnectionOptions = {},
): DataConnectionCommandBuildResult<CreateDataConnectionCommandOutput | JsonValue> {
  const connectionId = options.connectionId ?? null;
  if (
    connectionId &&
    !Object.prototype.hasOwnProperty.call(snapshot.dataSources.connections, connectionId)
  ) {
    return { ok: false, problems: [connectionNotFoundProblem(connectionId)] };
  }

  const validation = validateDataConnectionDraft(snapshot, draft, { connectionId });
  if (!validation.ok || !validation.value) {
    return { ok: false, problems: validation.problems };
  }

  if (connectionId) {
    return {
      ok: true,
      command: createUpdateDataConnectionCommand({
        connectionId,
        connection: validation.value,
      }),
    };
  }

  const requestedId = "id" in draft && typeof draft.id === "string" ? draft.id.trim() : "";
  if (
    requestedId &&
    Object.prototype.hasOwnProperty.call(snapshot.dataSources.connections, requestedId)
  ) {
    return {
      ok: false,
      problems: [
        {
          field: "connection",
          code: "command-failed",
          message: `Connection ${requestedId} already exists.`,
        },
      ],
    };
  }

  return {
    ok: true,
    command: createCreateDataConnectionCommand({
      connection: {
        ...validation.value,
        ...(requestedId ? { id: requestedId } : {}),
      },
    }),
  };
}

export function buildDuplicateDataConnectionCommand(
  snapshot: { readonly dataSources: DeepReadonly<EditorDataSources> },
  connectionId: string,
  options: { id?: string; name?: string } = {},
): DataConnectionCommandBuildResult<DuplicateDataConnectionCommandOutput> {
  const source = Object.prototype.hasOwnProperty.call(
    snapshot.dataSources.connections,
    connectionId,
  )
    ? snapshot.dataSources.connections[connectionId]
    : undefined;
  if (!source) {
    return { ok: false, problems: [connectionNotFoundProblem(connectionId)] };
  }

  const requestedName = options.name?.trim();
  if (
    requestedName &&
    isDataConnectionNameTaken(Object.values(snapshot.dataSources.connections), requestedName)
  ) {
    return {
      ok: false,
      problems: [
        {
          field: "name",
          code: "name-duplicate",
          message: `Connection name "${requestedName}" is already in use.`,
        },
      ],
    };
  }

  const name =
    requestedName ||
    createUniqueDataConnectionName(
      Object.values(snapshot.dataSources.connections).map((connection) => connection.name),
      `${source.name} copy`,
    );
  const id = options.id?.trim();
  if (id && Object.prototype.hasOwnProperty.call(snapshot.dataSources.connections, id)) {
    return {
      ok: false,
      problems: [
        {
          field: "connection",
          code: "command-failed",
          message: `Connection ${id} already exists.`,
        },
      ],
    };
  }

  return {
    ok: true,
    command: createDuplicateDataConnectionCommand({
      connectionId,
      ...(id ? { id } : {}),
      name,
    }),
  };
}

export function buildSaveDataDeviceEndpointCommand(
  snapshot: { readonly dataSources: DeepReadonly<EditorDataSources> },
  connectionId: string,
  kind: DataDeviceEndpointKind,
  request: DeepReadonly<DataDeviceEndpointRequest>,
): DataConnectionCommandBuildResult {
  const connection = Object.prototype.hasOwnProperty.call(
    snapshot.dataSources.connections,
    connectionId,
  )
    ? snapshot.dataSources.connections[connectionId]
    : undefined;
  if (!connection) {
    return { ok: false, problems: [connectionNotFoundProblem(connectionId)] };
  }
  const validation = validateDataDeviceEndpointRequest(request, connection);
  if (!validation.ok) {
    return {
      ok: false,
      problems: [
        {
          field: "connection",
          code: "endpoint-invalid",
          message: `${kind}: ${validation.message}`,
        },
      ],
    };
  }
  return {
    ok: true,
    command: createSaveDataDeviceEndpointCommand({
      connectionId,
      kind,
      request: validation.value,
    }),
  };
}

export function buildDeleteDataConnectionCommand(
  snapshot: {
    readonly dataSources: DeepReadonly<EditorDataSources>;
    readonly nodes?: readonly DeepReadonly<NodeInstance>[];
  },
  connectionId: string,
): DataConnectionCommandBuildResult {
  if (!Object.prototype.hasOwnProperty.call(snapshot.dataSources.connections, connectionId)) {
    return { ok: false, problems: [connectionNotFoundProblem(connectionId)] };
  }

  const counts = countDataConnectionReferences(snapshot.dataSources, connectionId, snapshot.nodes);
  if (counts.bindingCount > 0 || counts.dataDisplayCount > 0) {
    return {
      ok: false,
      problems: [
        {
          field: "connection",
          code: "connection-in-use",
          message: formatConnectionInUseMessage(connectionId, counts),
        },
      ],
    };
  }

  return {
    ok: true,
    command: createDeleteDataConnectionCommand({ connectionId }),
  };
}

export function buildSaveNodeDeviceBindingCommand(
  snapshot: {
    readonly dataSources: DeepReadonly<EditorDataSources>;
    readonly nodes: readonly DeepReadonly<NodeInstance>[];
  },
  input: NodeDeviceBindingInput | NodeDeviceBinding,
): NodeDeviceBindingCommandBuildResult {
  const validation = validateNodeDeviceBindingInput(snapshot, input);
  if (!validation.ok || !validation.value) {
    return { ok: false, problems: validation.problems };
  }
  return {
    ok: true,
    command: createSetNodeDeviceBindingCommand(validation.value),
  };
}

export function buildDeleteNodeDeviceBindingCommand(
  snapshot: { readonly dataSources: DeepReadonly<EditorDataSources> },
  nodeId: string,
): NodeDeviceBindingCommandBuildResult {
  const id = typeof nodeId === "string" ? nodeId.trim() : "";
  if (!id || !Object.prototype.hasOwnProperty.call(snapshot.dataSources.bindings, id)) {
    return {
      ok: false,
      problems: [
        {
          field: "binding",
          code: "binding-not-found",
          message: `Node ${id} does not have a device binding.`,
        },
      ],
    };
  }
  return {
    ok: true,
    command: createClearNodeDeviceBindingCommand({ nodeId: id }),
  };
}

export function formatConnectionInUseMessage(
  connectionId: string,
  counts: { bindingCount: number; dataDisplayCount: number },
): string {
  const parts: string[] = [];
  if (counts.bindingCount > 0) {
    parts.push(
      counts.bindingCount === 1 ? "1 device binding" : `${counts.bindingCount} device bindings`,
    );
  }
  if (counts.dataDisplayCount > 0) {
    parts.push(
      counts.dataDisplayCount === 1
        ? "1 data display card"
        : `${counts.dataDisplayCount} data display cards`,
    );
  }
  return `Connection ${connectionId} is used by ${parts.join(" and ")}.`;
}

function connectionNotFoundProblem(connectionId: string): DataConnectionProblem {
  return {
    field: "connection",
    code: "connection-not-found",
    message: `Connection ${connectionId} does not exist.`,
  };
}
