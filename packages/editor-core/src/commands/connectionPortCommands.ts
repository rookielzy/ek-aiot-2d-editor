import { isTextNodeType } from "../utils/nodeTypes";
import { fallbackRenderTypeForNodeType } from "../utils/render";
import { resolveConnectionPortCatalog, type ConnectionPortCatalog } from "../connectionPortCatalog";
import {
  ConnectionPortRole,
  type ConnectionPort,
  type ConnectionPortRole as ConnectionPortRoleValue,
  type MaterialRenderType,
} from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import {
  allocateUniqueCommandIdentity,
  commandInputTypeError,
  requireNonBlankIdentity,
} from "./contentCommandSupport";
import { FIRST_ENABLED_CONNECTION_CATEGORY } from "./topologyCompatibility";
import { isTopologyPortOccupied } from "./topologyCompatibility";
import { rerouteConnectionForEndpoint } from "./topologyCommands";
import type { DocumentCommand } from "./types";

export const ConnectionPortCommandErrorCode = {
  OBJECT_NOT_FOUND: "object_not_found",
  INELIGIBLE_OBJECT: "ineligible_object",
  PORT_NOT_FOUND: "port_not_found",
  INVALID_PORT_INPUT: "invalid_port_input",
  DUPLICATE_PORT_NAME: "duplicate_port_name",
  OCCUPIED_PORT: "occupied_port",
  UNSUPPORTED_CATEGORY: "unsupported_category",
  UNSUPPORTED_MEDIUM: "unsupported_medium",
} as const;

export type ConnectionPortCommandErrorCode =
  (typeof ConnectionPortCommandErrorCode)[keyof typeof ConnectionPortCommandErrorCode];

export interface InstanceConnectionPortEditableNode {
  readonly type: string;
  readonly visual: { readonly width: number; readonly height: number };
  readonly geometryData?: { readonly kind: string };
}

export type UpdateInstanceConnectionPortPatch = {
  readonly name?: string;
  readonly description?: string | null;
  readonly role?: ConnectionPortRoleValue;
  readonly category?: string;
  readonly medium?: string | null;
  readonly position?: { readonly x: number; readonly y: number };
  readonly outward?: { readonly x: number; readonly y: number };
};

export type UpdateInstanceConnectionPortCommandInput = {
  readonly nodeId: string;
  readonly portId: string;
  readonly patch: UpdateInstanceConnectionPortPatch;
  readonly catalog?: ConnectionPortCatalog;
  readonly objectRenderType?: MaterialRenderType | null;
};

export type UpdateInstanceConnectionPortCommandOutput = {
  readonly nodeId: string;
  readonly portId: string;
  readonly affectedConnectionIds?: string[];
  readonly affectedRouteNodeIds?: string[];
};

export type AddInstanceConnectionPortDefinition = {
  readonly name: string;
  readonly description?: string | null;
  readonly role: ConnectionPortRoleValue;
  readonly medium?: string | null;
  readonly position: { readonly x: number; readonly y: number };
  readonly outward: { readonly x: number; readonly y: number };
};

export type AddInstanceConnectionPortCommandInput = {
  readonly nodeId: string;
  readonly existingPortIds: readonly string[];
  readonly port: AddInstanceConnectionPortDefinition;
  readonly catalog?: ConnectionPortCatalog;
  readonly objectRenderType?: MaterialRenderType | null;
};

export type AddInstanceConnectionPortCommandOutput = {
  readonly nodeId: string;
  readonly portId: string;
};

export type DeleteInstanceConnectionPortCommandInput = {
  readonly nodeId: string;
  readonly portId: string;
  readonly objectRenderType?: MaterialRenderType | null;
};

export type DeleteInstanceConnectionPortCommandOutput = {
  readonly nodeId: string;
  readonly portId: string;
};

type UpdateInstanceConnectionPortIntent = {
  nodeId: string;
  portId: string;
  patch: {
    name?: string;
    description?: string | null;
    role?: string;
    category?: string;
    medium?: string | null;
    position?: { x: number | null; y: number | null };
    outward?: { x: number | null; y: number | null };
  };
  allowedMediumIds: string[];
  objectRenderType: MaterialRenderType | null;
};

type AddInstanceConnectionPortIntent = {
  nodeId: string;
  portId: string;
  port: {
    name: string;
    description?: string;
    role: string;
    medium?: string;
    position: { x: number; y: number };
    outward: { x: number; y: number };
  };
  allowedMediumIds: string[];
  objectRenderType: MaterialRenderType | null;
};

type DeleteInstanceConnectionPortIntent = {
  nodeId: string;
  portId: string;
  objectRenderType: MaterialRenderType | null;
};

function domainError(
  code: ConnectionPortCommandErrorCode,
  message: string,
  details: { nodeId: string; portId?: string; name?: string },
) {
  return { domainError: { code, message, details } };
}

function projectAddPort(
  port: AddInstanceConnectionPortDefinition,
): AddInstanceConnectionPortIntent["port"] {
  if (typeof port !== "object" || port === null || Array.isArray(port)) {
    throw commandInputTypeError("Connection port", "expected an object");
  }
  const description = port.description?.trim() ?? "";
  return {
    name: typeof port.name === "string" ? port.name.trim() : "",
    ...(description.length > 0 ? { description } : {}),
    role: port.role,
    ...(port.medium == null ? {} : { medium: port.medium }),
    position: { x: port.position?.x, y: port.position?.y },
    outward: { x: port.outward?.x, y: port.outward?.y },
  };
}

function isValidRole(role: string): role is ConnectionPortRoleValue {
  return (
    role === ConnectionPortRole.INLET ||
    role === ConnectionPortRole.OUTLET ||
    role === ConnectionPortRole.BIDIRECTIONAL
  );
}

function isFinitePoint(point: {
  x: number | null;
  y: number | null;
}): point is { x: number; y: number } {
  return (
    typeof point.x === "number" &&
    Number.isFinite(point.x) &&
    typeof point.y === "number" &&
    Number.isFinite(point.y)
  );
}

function isValidAddPort(port: AddInstanceConnectionPortIntent["port"]): boolean {
  const positionValid =
    Number.isFinite(port.position.x) &&
    Number.isFinite(port.position.y) &&
    port.position.x >= 0 &&
    port.position.x <= 1 &&
    port.position.y >= 0 &&
    port.position.y <= 1;
  const outwardValid =
    Number.isFinite(port.outward.x) &&
    Number.isFinite(port.outward.y) &&
    Math.hypot(port.outward.x, port.outward.y) > 0;
  return port.name.length > 0 && positionValid && outwardValid && isValidRole(port.role);
}

export function createAddInstanceConnectionPortCommand(
  input: AddInstanceConnectionPortCommandInput,
): DocumentCommand<AddInstanceConnectionPortCommandOutput> {
  const existingPortIds = new Set(
    input.existingPortIds.map((portId) => requireNonBlankIdentity(portId, "Connection port ID")),
  );
  const catalog = resolveConnectionPortCatalog(input.catalog);
  const intent: AddInstanceConnectionPortIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Object ID"),
    portId: allocateUniqueCommandIdentity("Connection port ID", existingPortIds),
    port: projectAddPort(input.port),
    allowedMediumIds: catalog.media.map(({ id }) => id),
    objectRenderType: input.objectRenderType ?? null,
  };

  return issueDocumentCommand(
    { type: "connection-port.add-instance" },
    intent,
    (draft, frozenIntent) => {
      const nodeIndex = draft.nodes.findIndex((node) => node.id === frozenIntent.nodeId);
      const node = draft.nodes[nodeIndex];
      if (!node) {
        return domainError(
          ConnectionPortCommandErrorCode.OBJECT_NOT_FOUND,
          "Connection-port owner was not found",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      if (!isInstanceConnectionPortEditableNode(node, frozenIntent.objectRenderType)) {
        return domainError(
          ConnectionPortCommandErrorCode.INELIGIBLE_OBJECT,
          "Object cannot own editable instance connection ports",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      if (!isValidAddPort(frozenIntent.port)) {
        return domainError(
          ConnectionPortCommandErrorCode.INVALID_PORT_INPUT,
          "Connection port definition is invalid",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      if (
        frozenIntent.port.medium !== undefined &&
        !frozenIntent.allowedMediumIds.includes(frozenIntent.port.medium)
      ) {
        return domainError(
          ConnectionPortCommandErrorCode.UNSUPPORTED_MEDIUM,
          "Connection port medium is not available for authoring",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      if (node.connectionPorts?.some((port) => port.id === frozenIntent.portId)) {
        return domainError(
          ConnectionPortCommandErrorCode.INVALID_PORT_INPUT,
          "Connection port identity collides within its object",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      if (
        node.connectionPorts?.some((candidate) => candidate.name.trim() === frozenIntent.port.name)
      ) {
        return domainError(
          ConnectionPortCommandErrorCode.DUPLICATE_PORT_NAME,
          "Connection port name must be unique within its object",
          {
            nodeId: frozenIntent.nodeId,
            portId: frozenIntent.portId,
            name: frozenIntent.port.name,
          },
        );
      }

      const magnitude = Math.hypot(frozenIntent.port.outward.x, frozenIntent.port.outward.y);
      const port: ConnectionPort = {
        id: frozenIntent.portId,
        ...frozenIntent.port,
        role: frozenIntent.port.role as ConnectionPortRoleValue,
        category: FIRST_ENABLED_CONNECTION_CATEGORY,
        outward: {
          x: frozenIntent.port.outward.x / magnitude,
          y: frozenIntent.port.outward.y / magnitude,
        },
      };
      const nextNodes = [...draft.nodes];
      nextNodes.splice(nodeIndex, 1, {
        ...node,
        connectionPorts: [...(node.connectionPorts ?? []), port],
      });
      draft.nodes = nextNodes;
      return { output: { nodeId: node.id, portId: port.id } };
    },
  );
}

export function isInstanceConnectionPortEditableNode(
  node: InstanceConnectionPortEditableNode,
  objectRenderType: MaterialRenderType | null = null,
): boolean {
  if (!Number.isFinite(node.visual.width) || !Number.isFinite(node.visual.height)) return false;
  if (node.visual.width <= 0 || node.visual.height <= 0) return false;
  if (isTextNodeType(node.type)) return false;
  if (node.type === "pipe_path" || node.type === "connection_route" || node.type === "group") {
    return false;
  }
  if (node.geometryData !== undefined) return false;
  const renderType = fallbackRenderTypeForNodeType(node.type) ?? objectRenderType;
  return (
    renderType === "rect" ||
    renderType === "circle" ||
    renderType === "polygon" ||
    renderType === "image" ||
    renderType === "svg"
  );
}

function projectPatch(
  patch: UpdateInstanceConnectionPortPatch,
): UpdateInstanceConnectionPortIntent["patch"] {
  if (typeof patch !== "object" || patch === null || Array.isArray(patch)) {
    throw commandInputTypeError("Connection port patch", "expected an object");
  }
  const keys = Object.keys(patch);
  const allowedKeys = new Set([
    "name",
    "description",
    "role",
    "category",
    "medium",
    "position",
    "outward",
  ]);
  if (keys.some((key) => !allowedKeys.has(key))) {
    throw commandInputTypeError(
      "Connection port patch",
      "expected only name, description, role, category, medium, position, and outward fields",
    );
  }

  const projected: UpdateInstanceConnectionPortIntent["patch"] = {};
  if (Object.prototype.hasOwnProperty.call(patch, "name")) {
    if (typeof patch.name !== "string") {
      throw commandInputTypeError("Connection port name", "expected a string");
    }
    projected.name = patch.name.trim();
  }
  if (Object.prototype.hasOwnProperty.call(patch, "description")) {
    if (patch.description !== null && typeof patch.description !== "string") {
      throw commandInputTypeError("Connection port description", "expected a string or null");
    }
    const description = patch.description?.trim() ?? "";
    projected.description = description.length > 0 ? description : null;
  }
  if (Object.prototype.hasOwnProperty.call(patch, "role")) {
    projected.role = typeof patch.role === "string" ? patch.role : "";
  }
  if (Object.prototype.hasOwnProperty.call(patch, "category")) {
    projected.category = typeof patch.category === "string" ? patch.category : "";
  }
  if (Object.prototype.hasOwnProperty.call(patch, "medium")) {
    if (patch.medium !== null && typeof patch.medium !== "string") {
      throw commandInputTypeError("Connection port medium", "expected a string or null");
    }
    projected.medium = patch.medium;
  }
  if (Object.prototype.hasOwnProperty.call(patch, "position")) {
    projected.position = patch.position
      ? {
          x: Number.isFinite(patch.position.x) ? patch.position.x : null,
          y: Number.isFinite(patch.position.y) ? patch.position.y : null,
        }
      : { x: null, y: null };
  }
  if (Object.prototype.hasOwnProperty.call(patch, "outward")) {
    projected.outward = patch.outward
      ? {
          x: Number.isFinite(patch.outward.x) ? patch.outward.x : null,
          y: Number.isFinite(patch.outward.y) ? patch.outward.y : null,
        }
      : { x: null, y: null };
  }
  return projected;
}

export function createUpdateInstanceConnectionPortCommand(
  input: UpdateInstanceConnectionPortCommandInput,
): DocumentCommand<UpdateInstanceConnectionPortCommandOutput> {
  const catalog = resolveConnectionPortCatalog(input.catalog);
  const intent: UpdateInstanceConnectionPortIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Object ID"),
    portId: requireNonBlankIdentity(input.portId, "Connection port ID"),
    patch: projectPatch(input.patch),
    allowedMediumIds: catalog.media.map(({ id }) => id),
    objectRenderType: input.objectRenderType ?? null,
  };

  return issueDocumentCommand(
    { type: "connection-port.update-instance" },
    intent,
    (draft, frozenIntent) => {
      const nodeIndex = draft.nodes.findIndex((node) => node.id === frozenIntent.nodeId);
      const node = draft.nodes[nodeIndex];
      if (!node) {
        return domainError(
          ConnectionPortCommandErrorCode.OBJECT_NOT_FOUND,
          "Connection-port owner was not found",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      if (!isInstanceConnectionPortEditableNode(node, frozenIntent.objectRenderType)) {
        return domainError(
          ConnectionPortCommandErrorCode.INELIGIBLE_OBJECT,
          "Object cannot own editable instance connection ports",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }

      const portIndex = node.connectionPorts?.findIndex((port) => port.id === frozenIntent.portId);
      const port = portIndex === undefined ? undefined : node.connectionPorts?.[portIndex];
      if (portIndex === undefined || portIndex < 0 || !port) {
        return domainError(
          ConnectionPortCommandErrorCode.PORT_NOT_FOUND,
          "Connection port was not found",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }

      const nextName = frozenIntent.patch.name ?? port.name;
      if (nextName.length === 0) {
        return domainError(
          ConnectionPortCommandErrorCode.INVALID_PORT_INPUT,
          "Connection port name must not be blank",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      if (
        nextName !== port.name &&
        node.connectionPorts?.some(
          (candidate) => candidate.id !== port.id && candidate.name.trim() === nextName,
        )
      ) {
        return domainError(
          ConnectionPortCommandErrorCode.DUPLICATE_PORT_NAME,
          "Connection port name must be unique within its object",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId, name: nextName },
        );
      }

      if (frozenIntent.patch.role !== undefined && !isValidRole(frozenIntent.patch.role)) {
        return domainError(
          ConnectionPortCommandErrorCode.INVALID_PORT_INPUT,
          "Connection port role is invalid",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      if (
        frozenIntent.patch.category !== undefined &&
        frozenIntent.patch.category !== FIRST_ENABLED_CONNECTION_CATEGORY
      ) {
        return domainError(
          ConnectionPortCommandErrorCode.UNSUPPORTED_CATEGORY,
          "Connection port category is not enabled for authoring",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      if (
        frozenIntent.patch.medium !== undefined &&
        frozenIntent.patch.medium !== null &&
        !frozenIntent.allowedMediumIds.includes(frozenIntent.patch.medium)
      ) {
        return domainError(
          ConnectionPortCommandErrorCode.UNSUPPORTED_MEDIUM,
          "Connection port medium is not available for authoring",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      if (
        frozenIntent.patch.position !== undefined &&
        (!isFinitePoint(frozenIntent.patch.position) ||
          frozenIntent.patch.position.x < 0 ||
          frozenIntent.patch.position.x > 1 ||
          frozenIntent.patch.position.y < 0 ||
          frozenIntent.patch.position.y > 1)
      ) {
        return domainError(
          ConnectionPortCommandErrorCode.INVALID_PORT_INPUT,
          "Connection port position is invalid",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      const outwardMagnitude =
        frozenIntent.patch.outward === undefined || !isFinitePoint(frozenIntent.patch.outward)
          ? undefined
          : Math.hypot(frozenIntent.patch.outward.x, frozenIntent.patch.outward.y);
      if (
        frozenIntent.patch.outward !== undefined &&
        (!isFinitePoint(frozenIntent.patch.outward) ||
          !Number.isFinite(outwardMagnitude) ||
          outwardMagnitude === 0)
      ) {
        return domainError(
          ConnectionPortCommandErrorCode.INVALID_PORT_INPUT,
          "Connection port outward direction is invalid",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      const changesCompatibility =
        frozenIntent.patch.role !== undefined ||
        frozenIntent.patch.category !== undefined ||
        frozenIntent.patch.medium !== undefined;
      const changesGeometry =
        frozenIntent.patch.position !== undefined || frozenIntent.patch.outward !== undefined;
      const occupied = isTopologyPortOccupied(draft.topologicalConnections, {
        nodeId: frozenIntent.nodeId,
        portId: frozenIntent.portId,
      });
      if (changesCompatibility && occupied) {
        return domainError(
          ConnectionPortCommandErrorCode.OCCUPIED_PORT,
          "Occupied connection-port semantics cannot be changed",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }

      const nextPort: ConnectionPort = { ...port, name: nextName };
      if (Object.prototype.hasOwnProperty.call(frozenIntent.patch, "description")) {
        if (frozenIntent.patch.description === null) {
          delete nextPort.description;
        } else {
          nextPort.description = frozenIntent.patch.description;
        }
      }
      if (frozenIntent.patch.role !== undefined) {
        nextPort.role = frozenIntent.patch.role as ConnectionPortRoleValue;
      }
      if (frozenIntent.patch.category !== undefined) {
        nextPort.category = frozenIntent.patch.category;
      }
      if (Object.prototype.hasOwnProperty.call(frozenIntent.patch, "medium")) {
        if (frozenIntent.patch.medium === null) delete nextPort.medium;
        else nextPort.medium = frozenIntent.patch.medium;
      }
      if (frozenIntent.patch.position !== undefined) {
        nextPort.position = {
          x: frozenIntent.patch.position.x as number,
          y: frozenIntent.patch.position.y as number,
        };
      }
      if (frozenIntent.patch.outward !== undefined && outwardMagnitude !== undefined) {
        nextPort.outward = {
          x: frozenIntent.patch.outward.x / outwardMagnitude,
          y: frozenIntent.patch.outward.y / outwardMagnitude,
        };
      }

      const nextPorts = [...(node.connectionPorts ?? [])];
      nextPorts.splice(portIndex, 1, nextPort);
      const nextNodes = [...draft.nodes];
      nextNodes.splice(nodeIndex, 1, { ...node, connectionPorts: nextPorts });
      draft.nodes = nextNodes;
      const rerouted =
        changesGeometry && occupied
          ? rerouteConnectionForEndpoint(draft, {
              nodeId: frozenIntent.nodeId,
              portId: frozenIntent.portId,
            })
          : { affectedConnectionIds: [], affectedRouteNodeIds: [] };
      if ("domainError" in rerouted) return rerouted;
      return {
        output: {
          nodeId: node.id,
          portId: port.id,
          ...(rerouted.affectedConnectionIds.length > 0
            ? {
                affectedConnectionIds: rerouted.affectedConnectionIds,
                affectedRouteNodeIds: rerouted.affectedRouteNodeIds,
              }
            : {}),
        },
      };
    },
  );
}

export function createDeleteInstanceConnectionPortCommand(
  input: DeleteInstanceConnectionPortCommandInput,
): DocumentCommand<DeleteInstanceConnectionPortCommandOutput> {
  const intent: DeleteInstanceConnectionPortIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Object ID"),
    portId: requireNonBlankIdentity(input.portId, "Connection port ID"),
    objectRenderType: input.objectRenderType ?? null,
  };

  return issueDocumentCommand(
    { type: "connection-port.delete-instance" },
    intent,
    (draft, frozenIntent) => {
      const nodeIndex = draft.nodes.findIndex((node) => node.id === frozenIntent.nodeId);
      const node = draft.nodes[nodeIndex];
      if (!node) {
        return domainError(
          ConnectionPortCommandErrorCode.OBJECT_NOT_FOUND,
          "Connection-port owner was not found",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      if (!isInstanceConnectionPortEditableNode(node, frozenIntent.objectRenderType)) {
        return domainError(
          ConnectionPortCommandErrorCode.INELIGIBLE_OBJECT,
          "Object cannot own editable instance connection ports",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }

      const portIndex = node.connectionPorts?.findIndex((port) => port.id === frozenIntent.portId);
      if (portIndex === undefined || portIndex < 0) {
        return domainError(
          ConnectionPortCommandErrorCode.PORT_NOT_FOUND,
          "Connection port was not found",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }
      if (
        isTopologyPortOccupied(draft.topologicalConnections, {
          nodeId: frozenIntent.nodeId,
          portId: frozenIntent.portId,
        })
      ) {
        return domainError(
          ConnectionPortCommandErrorCode.OCCUPIED_PORT,
          "Occupied connection port cannot be deleted",
          { nodeId: frozenIntent.nodeId, portId: frozenIntent.portId },
        );
      }

      const nextPorts = [...(node.connectionPorts ?? [])];
      nextPorts.splice(portIndex, 1);
      const nextNode = { ...node };
      if (nextPorts.length > 0) nextNode.connectionPorts = nextPorts;
      else delete nextNode.connectionPorts;
      const nextNodes = [...draft.nodes];
      nextNodes.splice(nodeIndex, 1, nextNode);
      draft.nodes = nextNodes;
      return { output: { nodeId: node.id, portId: frozenIntent.portId } };
    },
  );
}
