import { mechanicalProperties } from "../runtime/mechanical";
import type { DataDeviceRealtimeItem } from "../data-sources/device-response";
import { fieldMismatch } from "./motionCopy";
import { discoverDeviceRealtimeProperties } from "../data-sources/runtime-bridge";
import { motionInputs, rotationInputs } from "../types/schema";
import { isBindableDeviceNode, validateNodeDeviceBindingInput } from "../data-sources/bindings";
import {
  createUniqueDataConnectionName,
  isDataConnectionNameTaken,
} from "../data-sources/defaults";
import { hasStandardDeviceEndpoints } from "../data-sources/device-realtime";
import { isPlainRecord, isUnsafeObjectKey } from "../data-sources/json";
import { validateDataDeviceEndpointRequest } from "../data-sources/query-validation";
import {
  DATA_DEVICE_ENDPOINT_KINDS,
  type DataConnection,
  type DataConnectionDraft,
  type DataConnectionInput,
  type DataDeviceEndpointKind,
  type DataDeviceEndpointRequest,
} from "../data-sources/types";
import { validateDataConnectionDraft } from "../data-sources/validation";
import { issueDocumentCommand } from "./commandIssuer";
import {
  allocateCommandIdentity,
  allocateUniqueCommandIdentity,
  commandInputTypeError,
  requireNonBlankIdentity,
} from "./contentCommandSupport";
import { cloneDataConnection } from "./documentOperations";
import type { AnyReadonlyJsonValue, DeepReadonly, DocumentCommand, JsonPrimitive } from "./types";

export const DataSourceCommandErrorCode = {
  CONNECTION_INVALID: "data-connection-invalid",
  CONNECTION_NAME_CONFLICT: "data-connection-name-conflict",
  CONNECTION_ID_CONFLICT: "data-connection-id-conflict",
  CONNECTION_NOT_FOUND: "data-connection-not-found",
  CONNECTION_IN_USE: "data-connection-in-use",
  CONNECTION_ENDPOINTS_INCOMPLETE: "data-connection-endpoints-incomplete",
  ENDPOINT_INVALID: "data-endpoint-invalid",
  BINDING_TARGET_NOT_FOUND: "data-binding-target-not-found",
  BINDING_TARGET_UNSUPPORTED: "data-binding-target-unsupported",
  BINDING_INVALID: "data-binding-invalid",
} as const;

export type DataSourceCommandErrorCode =
  (typeof DataSourceCommandErrorCode)[keyof typeof DataSourceCommandErrorCode];

export type CreateDataConnectionCommandInput = {
  readonly connection: DeepReadonly<DataConnectionInput>;
};

export type CreateDataConnectionCommandOutput = {
  readonly connectionId: string;
};

export type UpdateDataConnectionCommandInput = {
  readonly connectionId: string;
  readonly connection: DeepReadonly<DataConnectionDraft>;
};

export type DuplicateDataConnectionCommandInput = {
  readonly connectionId: string;
  readonly id?: string;
  readonly name?: string;
  readonly copySuffix?: string;
};

export type DuplicateDataConnectionCommandOutput = {
  readonly connectionId: string;
};

export type DeleteDataConnectionCommandInput = {
  readonly connectionId: string;
};

export type SaveDataDeviceEndpointCommandInput = {
  readonly connectionId: string;
  readonly kind: DataDeviceEndpointKind;
  readonly request: DeepReadonly<DataDeviceEndpointRequest> | null;
};

export type SetNodeDeviceBindingCommandInput = {
  readonly additionalNodeIds?: readonly string[];
  readonly comparison?: {
    readonly previousConnectionId: string;
    readonly previous: DataDeviceRealtimeItem;
    readonly target: DataDeviceRealtimeItem;
  };
  readonly nodeId: string;
  readonly connectionId: string;
  readonly deviceId: string;
};

export type ClearNodeDeviceBindingCommandInput = {
  readonly nodeId: string;
};

type IntentLevel0 = JsonPrimitive;
type IntentLevel1 = IntentLevel0 | { [key: string]: IntentLevel0 } | IntentLevel0[];
type IntentLevel2 = IntentLevel1 | { [key: string]: IntentLevel1 } | IntentLevel1[];
type IntentLevel3 = IntentLevel2 | { [key: string]: IntentLevel2 } | IntentLevel2[];
type IntentLevel4 = IntentLevel3 | { [key: string]: IntentLevel3 } | IntentLevel3[];
type IntentRecord = { [key: string]: IntentLevel4 };

type CreateDataConnectionIntent = {
  readonly connectionId: string;
  readonly connection: IntentRecord;
};

type UpdateDataConnectionIntent = {
  readonly connectionId: string;
  readonly connection: IntentRecord;
};

type DuplicateDataConnectionIntent = {
  readonly sourceConnectionId: string;
  readonly newConnectionId: string;
  readonly name: string | null;
  readonly copySuffix: string;
};

type DeleteDataConnectionIntent = {
  readonly connectionId: string;
};

type SaveDataDeviceEndpointIntent = {
  readonly connectionId: string;
  readonly kind: DataDeviceEndpointKind;
  readonly request: IntentRecord | null;
};

type SetNodeDeviceBindingIntent = {
  readonly comparison?: { connectionId: string; deviceId: string; compatible: string[] };
  readonly nodeId: string;
  readonly connectionId: string;
  readonly deviceId: string;
};

type ClearNodeDeviceBindingIntent = {
  readonly nodeId: string;
};

function domainError(
  code: DataSourceCommandErrorCode,
  message: string,
  details: { readonly [key: string]: AnyReadonlyJsonValue },
) {
  return { domainError: { code, message, details } };
}

function requireSafeIdentity(value: unknown, label: string): string {
  const id = requireNonBlankIdentity(value, label).trim();
  if (isUnsafeObjectKey(id)) {
    throw commandInputTypeError(label, "unsafe identity key");
  }
  return id;
}

function projectJsonRecord(value: unknown, label: string): IntentRecord {
  if (!isPlainRecord(value)) {
    throw commandInputTypeError(label, "expected a plain object");
  }
  return stripUndefinedValues(value) as IntentRecord;
}

function stripUndefinedValues(value: unknown, depth = 0): IntentLevel4 {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    typeof value === "number"
  ) {
    return value;
  }
  if (depth >= 5) {
    return null;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedValues(item, depth + 1)) as IntentLevel4;
  }
  if (isPlainRecord(value)) {
    const output: Record<string, IntentLevel4> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined) continue;
      Object.defineProperty(output, key, {
        value: stripUndefinedValues(entry, depth + 1),
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
    return output as IntentLevel4;
  }
  return null;
}

function requireEndpointKind(value: unknown): DataDeviceEndpointKind {
  if (typeof value === "string" && DATA_DEVICE_ENDPOINT_KINDS.some((kind) => kind === value)) {
    return value as DataDeviceEndpointKind;
  }
  throw commandInputTypeError("Device endpoint kind", 'expected "deviceList" or "deviceRealtime"');
}

function formatInUseMessage(
  connectionId: string,
  bindingCount: number,
  pipeBindingCount: number,
  referencedNames: readonly string[],
): string {
  const parts: string[] = [];
  if (bindingCount > 0) {
    parts.push(bindingCount === 1 ? "1 device binding" : `${bindingCount} device bindings`);
  }
  if (pipeBindingCount > 0) {
    parts.push(pipeBindingCount === 1 ? "1 pipe binding" : `${pipeBindingCount} pipe bindings`);
  }
  const namesSuffix = referencedNames.length > 0 ? ` (${referencedNames.join(", ")})` : "";
  return `Connection ${connectionId} is used by ${parts.join(" and ")}${namesSuffix}.`;
}

export function createCreateDataConnectionCommand(
  input: CreateDataConnectionCommandInput,
): DocumentCommand<CreateDataConnectionCommandOutput> {
  if (!isPlainRecord(input)) {
    throw commandInputTypeError("Create data connection input", "expected an object");
  }
  const rawConnection = input.connection;
  if (!isPlainRecord(rawConnection)) {
    throw commandInputTypeError("Data connection", "expected a plain object");
  }
  const connectionId =
    rawConnection.id !== undefined
      ? requireSafeIdentity(rawConnection.id, "Data connection ID")
      : allocateCommandIdentity("Data connection ID");

  const draftCopy: Record<string, unknown> = { ...rawConnection };
  delete draftCopy.id;

  const intent: CreateDataConnectionIntent = {
    connectionId,
    connection: stripUndefinedValues(draftCopy) as IntentRecord,
  };

  return issueDocumentCommand(
    { type: "data-source.connection.create" },
    intent,
    (draft, frozenIntent) => {
      if (
        Object.prototype.hasOwnProperty.call(
          draft.dataSources.connections,
          frozenIntent.connectionId,
        )
      ) {
        return domainError(
          DataSourceCommandErrorCode.CONNECTION_ID_CONFLICT,
          `Connection ${frozenIntent.connectionId} already exists.`,
          { connectionId: frozenIntent.connectionId },
        );
      }

      const validation = validateDataConnectionDraft(
        draft,
        frozenIntent.connection as unknown as DataConnectionDraft,
      );
      if (!validation.ok || !validation.value) {
        const firstProblem = validation.problems[0];
        const code =
          firstProblem?.code === "name-duplicate"
            ? DataSourceCommandErrorCode.CONNECTION_NAME_CONFLICT
            : DataSourceCommandErrorCode.CONNECTION_INVALID;
        return domainError(
          code,
          firstProblem?.message ?? "Data connection configuration is invalid.",
          {
            connectionId: frozenIntent.connectionId,
            problemCode: firstProblem?.code ?? "command-failed",
            field: firstProblem?.field ?? "connection",
          },
        );
      }

      const nextConnection: DataConnection = {
        id: frozenIntent.connectionId,
        ...validation.value,
      };
      draft.dataSources.connections[frozenIntent.connectionId] = nextConnection;
      return { output: { connectionId: frozenIntent.connectionId } };
    },
  );
}

export function createUpdateDataConnectionCommand(
  input: UpdateDataConnectionCommandInput,
): DocumentCommand {
  if (!isPlainRecord(input)) {
    throw commandInputTypeError("Update data connection input", "expected an object");
  }
  const connectionId = requireSafeIdentity(input.connectionId, "Data connection ID");
  const connection = projectJsonRecord(input.connection, "Data connection");
  const intent: UpdateDataConnectionIntent = {
    connectionId,
    connection,
  };

  return issueDocumentCommand(
    { type: "data-source.connection.update" },
    intent,
    (draft, frozenIntent) => {
      if (
        !Object.prototype.hasOwnProperty.call(
          draft.dataSources.connections,
          frozenIntent.connectionId,
        )
      ) {
        return domainError(
          DataSourceCommandErrorCode.CONNECTION_NOT_FOUND,
          `Connection ${frozenIntent.connectionId} does not exist.`,
          { connectionId: frozenIntent.connectionId },
        );
      }

      const validation = validateDataConnectionDraft(
        draft,
        frozenIntent.connection as unknown as DataConnectionDraft,
        { connectionId: frozenIntent.connectionId },
      );
      if (!validation.ok || !validation.value) {
        const firstProblem = validation.problems[0];
        const code =
          firstProblem?.code === "name-duplicate"
            ? DataSourceCommandErrorCode.CONNECTION_NAME_CONFLICT
            : DataSourceCommandErrorCode.CONNECTION_INVALID;
        return domainError(
          code,
          firstProblem?.message ?? "Data connection configuration is invalid.",
          {
            connectionId: frozenIntent.connectionId,
            problemCode: firstProblem?.code ?? "command-failed",
            field: firstProblem?.field ?? "connection",
          },
        );
      }

      draft.dataSources.connections[frozenIntent.connectionId] = {
        id: frozenIntent.connectionId,
        ...validation.value,
      };
      return {};
    },
  );
}

export function createDuplicateDataConnectionCommand(
  input: DuplicateDataConnectionCommandInput,
): DocumentCommand<DuplicateDataConnectionCommandOutput> {
  if (!isPlainRecord(input)) {
    throw commandInputTypeError("Duplicate data connection input", "expected an object");
  }
  const sourceConnectionId = requireSafeIdentity(input.connectionId, "Data connection ID");
  const newConnectionId =
    input.id !== undefined
      ? requireSafeIdentity(input.id, "New data connection ID")
      : allocateUniqueCommandIdentity("Data connection ID", new Set([sourceConnectionId]));
  if (input.name !== undefined && typeof input.name !== "string") {
    throw commandInputTypeError("Data connection name", "expected a string");
  }
  if (input.copySuffix !== undefined && typeof input.copySuffix !== "string") {
    throw commandInputTypeError("Data connection copy suffix", "expected a string");
  }

  const trimmedName = input.name?.trim() ?? "";
  const intent: DuplicateDataConnectionIntent = {
    sourceConnectionId,
    newConnectionId,
    name: trimmedName.length > 0 ? trimmedName : null,
    copySuffix: input.copySuffix ?? " copy",
  };

  return issueDocumentCommand(
    { type: "data-source.connection.duplicate" },
    intent,
    (draft, frozenIntent) => {
      const source = Object.prototype.hasOwnProperty.call(
        draft.dataSources.connections,
        frozenIntent.sourceConnectionId,
      )
        ? draft.dataSources.connections[frozenIntent.sourceConnectionId]
        : undefined;
      if (!source) {
        return domainError(
          DataSourceCommandErrorCode.CONNECTION_NOT_FOUND,
          `Connection ${frozenIntent.sourceConnectionId} does not exist.`,
          { connectionId: frozenIntent.sourceConnectionId },
        );
      }

      if (
        Object.prototype.hasOwnProperty.call(
          draft.dataSources.connections,
          frozenIntent.newConnectionId,
        )
      ) {
        return domainError(
          DataSourceCommandErrorCode.CONNECTION_ID_CONFLICT,
          `Connection ${frozenIntent.newConnectionId} already exists.`,
          { connectionId: frozenIntent.newConnectionId },
        );
      }

      const existingConnections = Object.values(draft.dataSources.connections);
      let nextName: string;
      if (frozenIntent.name !== null) {
        if (isDataConnectionNameTaken(existingConnections, frozenIntent.name)) {
          return domainError(
            DataSourceCommandErrorCode.CONNECTION_NAME_CONFLICT,
            `Connection name "${frozenIntent.name}" is already in use.`,
            { connectionId: frozenIntent.newConnectionId, name: frozenIntent.name },
          );
        }
        nextName = frozenIntent.name;
      } else {
        nextName = createUniqueDataConnectionName(
          existingConnections.map((connection) => connection.name),
          `${source.name}${frozenIntent.copySuffix}`,
        );
      }

      const duplicated = cloneDataConnection(source);
      duplicated.id = frozenIntent.newConnectionId;
      duplicated.name = nextName;
      draft.dataSources.connections[frozenIntent.newConnectionId] = duplicated;
      return { output: { connectionId: frozenIntent.newConnectionId } };
    },
  );
}

export function createDeleteDataConnectionCommand(
  input: DeleteDataConnectionCommandInput,
): DocumentCommand {
  if (!isPlainRecord(input)) {
    throw commandInputTypeError("Delete data connection input", "expected an object");
  }
  const intent: DeleteDataConnectionIntent = {
    connectionId: requireSafeIdentity(input.connectionId, "Data connection ID"),
  };

  return issueDocumentCommand(
    { type: "data-source.connection.delete" },
    intent,
    (draft, frozenIntent) => {
      if (
        !Object.prototype.hasOwnProperty.call(
          draft.dataSources.connections,
          frozenIntent.connectionId,
        )
      ) {
        return domainError(
          DataSourceCommandErrorCode.CONNECTION_NOT_FOUND,
          `Connection ${frozenIntent.connectionId} does not exist.`,
          { connectionId: frozenIntent.connectionId },
        );
      }

      const nodeNameById = new Map(draft.nodes.map((node) => [node.id, node.name || node.id]));
      const referencingNodeIds = Object.values(draft.dataSources.bindings)
        .filter((binding) => binding.connectionId === frozenIntent.connectionId)
        .map((binding) => binding.nodeId)
        .sort((left, right) => left.localeCompare(right));
      for (const node of draft.nodes)
        for (const { device } of motionInputs(node.motion))
          if (device?.connectionId === frozenIntent.connectionId) referencingNodeIds.push(node.id);
      const referencingPipeIds: string[] = [];
      let pipeBindingCount = 0;
      for (const node of draft.nodes) {
        const geometry = node.geometryData;
        if (!geometry) continue;
        let matched = false;
        if (geometry.flowBinding?.connectionId === frozenIntent.connectionId) {
          pipeBindingCount += 1;
          matched = true;
        }
        if (geometry.flowSpeedBinding?.connectionId === frozenIntent.connectionId) {
          pipeBindingCount += 1;
          matched = true;
        }
        if (matched) referencingPipeIds.push(node.id);
      }
      referencingPipeIds.sort((left, right) => left.localeCompare(right));

      if (referencingNodeIds.length > 0 || pipeBindingCount > 0) {
        const nodeNames = referencingNodeIds.map((id) => nodeNameById.get(id) ?? id);
        const pipeNodeNames = referencingPipeIds.map((id) => nodeNameById.get(id) ?? id);
        const referencedNames = Array.from(new Set([...nodeNames, ...pipeNodeNames]));
        return domainError(
          DataSourceCommandErrorCode.CONNECTION_IN_USE,
          formatInUseMessage(
            frozenIntent.connectionId,
            referencingNodeIds.length,
            pipeBindingCount,
            referencedNames,
          ),
          {
            connectionId: frozenIntent.connectionId,
            bindingCount: referencingNodeIds.length,
            pipeBindingCount,
            nodeIds: referencingNodeIds,
            pipeNodeIds: referencingPipeIds,
            nodeNames,
            pipeNodeNames,
          },
        );
      }

      delete draft.dataSources.connections[frozenIntent.connectionId];
      return {};
    },
  );
}

export function createSaveDataDeviceEndpointCommand(
  input: SaveDataDeviceEndpointCommandInput,
): DocumentCommand {
  if (!isPlainRecord(input)) {
    throw commandInputTypeError("Save device endpoint input", "expected an object");
  }
  const connectionId = requireSafeIdentity(input.connectionId, "Data connection ID");
  const kind = requireEndpointKind(input.kind);
  const request =
    input.request === null ? null : projectJsonRecord(input.request, "Device endpoint request");
  const intent: SaveDataDeviceEndpointIntent = {
    connectionId,
    kind,
    request,
  };

  return issueDocumentCommand(
    { type: "data-source.endpoint.save" },
    intent,
    (draft, frozenIntent) => {
      const connection = Object.prototype.hasOwnProperty.call(
        draft.dataSources.connections,
        frozenIntent.connectionId,
      )
        ? draft.dataSources.connections[frozenIntent.connectionId]
        : undefined;
      if (!connection) {
        return domainError(
          DataSourceCommandErrorCode.CONNECTION_NOT_FOUND,
          `Connection ${frozenIntent.connectionId} does not exist.`,
          { connectionId: frozenIntent.connectionId, kind: frozenIntent.kind },
        );
      }

      const nextConnection = cloneDataConnection(connection);
      if (frozenIntent.request === null) {
        if (nextConnection.deviceEndpoints) {
          delete nextConnection.deviceEndpoints[frozenIntent.kind];
          if (Object.keys(nextConnection.deviceEndpoints).length === 0) {
            delete nextConnection.deviceEndpoints;
          }
        }
        draft.dataSources.connections[frozenIntent.connectionId] = nextConnection;
        return {};
      }

      const validation = validateDataDeviceEndpointRequest(frozenIntent.request, nextConnection);
      if (!validation.ok) {
        return domainError(DataSourceCommandErrorCode.ENDPOINT_INVALID, validation.message, {
          connectionId: frozenIntent.connectionId,
          kind: frozenIntent.kind,
        });
      }

      nextConnection.deviceEndpoints = {
        ...nextConnection.deviceEndpoints,
        [frozenIntent.kind]: validation.value,
      };
      draft.dataSources.connections[frozenIntent.connectionId] = nextConnection;
      return {};
    },
  );
}

function compatibleFields(previous: DataDeviceRealtimeItem, target: DataDeviceRealtimeItem) {
  const fields = new Map(
    discoverDeviceRealtimeProperties(target).map((field) => [field.key, field]),
  );
  return discoverDeviceRealtimeProperties(previous)
    .filter((field) => {
      const next = fields.get(field.key);
      return next && !fieldMismatch(field, next);
    })
    .map((field) => field.key);
}

function suspendLocalRotation(
  rule: import("../types/schema").RotationRule | undefined,
  compatible?: ReadonlySet<string>,
) {
  if (
    !rule ||
    !rotationInputs(rule).some(
      ({ device, propertyId }) => !device && propertyId && !compatible?.has(propertyId),
    )
  )
    return;
  // Keep independent feedback visible, but never bypass a missing run condition.
  if (rule.feedback?.device) rule.parameterPending = true;
  else rule.enabled = false;
}
export function createSetNodeDeviceBindingCommand(
  input: SetNodeDeviceBindingCommandInput,
): DocumentCommand {
  if (!isPlainRecord(input)) {
    throw commandInputTypeError("Set node device binding input", "expected an object");
  }
  const comparison = input.comparison;
  const intent: SetNodeDeviceBindingIntent = {
    ...(comparison && comparison.target.deviceId === input.deviceId
      ? {
          comparison: {
            connectionId: comparison.previousConnectionId,
            deviceId: comparison.previous.deviceId,
            compatible: compatibleFields(comparison.previous, comparison.target),
          },
        }
      : {}),
    nodeId: requireSafeIdentity(input.nodeId, "Node ID"),
    connectionId: requireSafeIdentity(input.connectionId, "Data connection ID"),
    deviceId: requireNonBlankIdentity(input.deviceId, "Device ID"),
  };

  return issueDocumentCommand(
    { type: "data-source.binding.set" },
    {
      binding: intent,
      additional: (input.additionalNodeIds ?? []).map((id) => requireSafeIdentity(id, "Node ID")),
    },
    (draft, { binding: primary, additional }) => {
      for (const nodeId of new Set([primary.nodeId, ...additional])) {
        const frozenIntent = { ...primary, nodeId };
        const validation = validateNodeDeviceBindingInput(draft, frozenIntent);
        if (!validation.ok || !validation.value) {
          const firstProblem = validation.problems[0];
          const code =
            firstProblem?.code === "target-not-found"
              ? DataSourceCommandErrorCode.BINDING_TARGET_NOT_FOUND
              : firstProblem?.code === "target-unsupported"
                ? DataSourceCommandErrorCode.BINDING_TARGET_UNSUPPORTED
                : firstProblem?.code === "connection-not-found"
                  ? DataSourceCommandErrorCode.CONNECTION_NOT_FOUND
                  : firstProblem?.code === "connection-endpoints-incomplete"
                    ? DataSourceCommandErrorCode.CONNECTION_ENDPOINTS_INCOMPLETE
                    : DataSourceCommandErrorCode.BINDING_INVALID;
          return domainError(code, firstProblem?.message ?? "Device binding is invalid.", {
            nodeId: frozenIntent.nodeId,
            connectionId: frozenIntent.connectionId,
            deviceId: frozenIntent.deviceId,
            problemCode: firstProblem?.code ?? "binding-invalid",
          });
        }

        const binding = validation.value;
        const nodeIndex = draft.nodes.findIndex((node) => node.id === binding.nodeId);
        const targetNode = draft.nodes[nodeIndex];
        if (!targetNode || !isBindableDeviceNode(targetNode)) {
          return domainError(
            DataSourceCommandErrorCode.BINDING_TARGET_UNSUPPORTED,
            `Node ${binding.nodeId} cannot carry a device binding.`,
            { nodeId: binding.nodeId },
          );
        }

        const connection = draft.dataSources.connections[binding.connectionId];
        if (!connection || !hasStandardDeviceEndpoints(connection)) {
          return domainError(
            DataSourceCommandErrorCode.CONNECTION_ENDPOINTS_INCOMPLETE,
            `Connection ${binding.connectionId} must configure both deviceList and deviceRealtime endpoints.`,
            { nodeId: binding.nodeId, connectionId: binding.connectionId },
          );
        }

        const previous = draft.dataSources.bindings[binding.nodeId];
        if (
          previous?.connectionId !== binding.connectionId ||
          previous.deviceId !== binding.deviceId
        ) {
          const proof = frozenIntent.comparison;
          const compatible = new Set(
            proof &&
              previous?.connectionId === proof.connectionId &&
              previous.deviceId === proof.deviceId
              ? proof.compatible
              : [],
          );
          const mechanical = targetNode.motion?.mechanical;
          if (
            mechanical &&
            !mechanical.device &&
            mechanicalProperties(mechanical).some((id) => !compatible.has(id))
          )
            mechanical.enabled = false;
          const fill = targetNode.motion?.rangeFill;
          if (fill && !fill.device && !compatible.has(fill.propertyId)) fill.enabled = false;
          for (const rule of targetNode.motion?.styles ?? [])
            if (!rule.device && !compatible.has(rule.propertyId)) rule.enabled = false;
          suspendLocalRotation(targetNode.motion?.rotation, compatible);
        }
        draft.dataSources.bindings[binding.nodeId] = {
          nodeId: binding.nodeId,
          connectionId: binding.connectionId,
          deviceId: binding.deviceId,
        };
      }
      return {};
    },
  );
}

export function createClearNodeDeviceBindingCommand(
  input: ClearNodeDeviceBindingCommandInput,
): DocumentCommand {
  if (!isPlainRecord(input)) {
    throw commandInputTypeError("Clear node device binding input", "expected an object");
  }
  const intent: ClearNodeDeviceBindingIntent = {
    nodeId: requireSafeIdentity(input.nodeId, "Node ID"),
  };

  return issueDocumentCommand(
    { type: "data-source.binding.clear" },
    intent,
    (draft, frozenIntent) => {
      const hadBinding = Object.prototype.hasOwnProperty.call(
        draft.dataSources.bindings,
        frozenIntent.nodeId,
      );
      if (hadBinding) {
        delete draft.dataSources.bindings[frozenIntent.nodeId];
      }

      const nodeIndex = draft.nodes.findIndex((node) => node.id === frozenIntent.nodeId);
      const targetNode = draft.nodes[nodeIndex];
      if (targetNode?.motion?.mechanical && !targetNode.motion.mechanical.device)
        targetNode.motion.mechanical.enabled = false;
      if (targetNode?.motion?.rangeFill && !targetNode.motion.rangeFill.device)
        targetNode.motion.rangeFill.enabled = false;
      for (const rule of targetNode?.motion?.styles ?? []) if (!rule.device) rule.enabled = false;
      suspendLocalRotation(targetNode?.motion?.rotation);
      if (targetNode && targetNode.businessData.dataBindings.length > 0) {
        const nextNodes = [...draft.nodes];
        nextNodes.splice(nodeIndex, 1, {
          ...targetNode,
          businessData: {
            ...targetNode.businessData,
            dataBindings: [],
          },
        });
        draft.nodes = nextNodes;
      }

      return {};
    },
  );
}
