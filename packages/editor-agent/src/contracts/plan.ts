import {
  CANVAS_PLAN_OPERATION_KINDS,
  CANVAS_PLAN_SCHEMA_VERSION,
  type CanvasChangePlanV1,
  type CanvasNodeRef,
  type CanvasPlanOperation,
  type ParseCanvasChangePlanResult,
  type PendingBindingIntent,
  type PlanBindingRef,
  type PlanLayoutDirection,
  type PlanLayoutRegion,
  type PlanLayoutSpacing,
  type PlanPlacement,
  type PlanPortEndpoint,
} from "./types";
import {
  arrayValue,
  enumValue,
  exactKeys,
  finiteNonNegativeInteger,
  issue,
  nonBlankString,
  objectValue,
  uniqueStrings,
  type ValidationContext,
} from "./validation";

const DIRECTIONS = ["row", "column"] as const;
const SPACINGS = ["compact", "normal", "relaxed"] as const;
const REGIONS = ["canvas", "top", "center", "bottom", "left", "right"] as const;

function parseNodeRef(context: ValidationContext, value: unknown, path: string): CanvasNodeRef {
  const object = objectValue(context, value, path);
  if ("name" in object || "selector" in object) {
    issue(context, "SELECTOR_NOT_ALLOWED", path, "Execution references must use nodeId or planRef");
    return { nodeId: "" };
  }
  const hasNodeId = "nodeId" in object;
  const hasPlanRef = "planRef" in object;
  if (hasNodeId === hasPlanRef) {
    issue(context, "INVALID_VALUE", path, "Expected exactly one of nodeId or planRef");
    return { nodeId: "" };
  }
  if (hasNodeId) {
    exactKeys(context, object, path, ["nodeId"]);
    return { nodeId: nonBlankString(context, object.nodeId, `${path}.nodeId`) };
  }
  exactKeys(context, object, path, ["planRef"]);
  return { planRef: nonBlankString(context, object.planRef, `${path}.planRef`) };
}

function parsePlacement(context: ValidationContext, value: unknown, path: string): PlanPlacement {
  const object = objectValue(context, value, path);
  exactKeys(context, object, path, ["direction", "spacing", "region"]);
  return {
    direction: enumValue(context, object.direction, `${path}.direction`, DIRECTIONS),
    spacing: enumValue(context, object.spacing, `${path}.spacing`, SPACINGS),
    region: enumValue(context, object.region, `${path}.region`, REGIONS),
  };
}

function parseEndpoint(context: ValidationContext, value: unknown, path: string): PlanPortEndpoint {
  const object = objectValue(context, value, path);
  exactKeys(context, object, path, ["node", "portId"]);
  return {
    node: parseNodeRef(context, object.node, `${path}.node`),
    portId: nonBlankString(context, object.portId, `${path}.portId`),
  };
}

function parseBindingRef(context: ValidationContext, value: unknown, path: string): PlanBindingRef {
  const object = objectValue(context, value, path);
  const hasBindingId = "bindingId" in object;
  const hasBindingRef = "bindingRef" in object;
  if (hasBindingId === hasBindingRef) {
    issue(context, "INVALID_VALUE", path, "Expected exactly one of bindingId or bindingRef");
    return { bindingId: "" };
  }
  if (hasBindingId) {
    exactKeys(context, object, path, ["bindingId"]);
    return { bindingId: nonBlankString(context, object.bindingId, `${path}.bindingId`) };
  }
  exactKeys(context, object, path, ["bindingRef"]);
  return { bindingRef: nonBlankString(context, object.bindingRef, `${path}.bindingRef`) };
}

function parseOperationBase(
  context: ValidationContext,
  object: Record<string, unknown>,
  path: string,
) {
  return {
    operationId: nonBlankString(context, object.operationId, `${path}.operationId`),
    dependsOn:
      object.dependsOn === undefined
        ? []
        : arrayValue(context, object.dependsOn, `${path}.dependsOn`, (item, itemPath) =>
            nonBlankString(context, item, itemPath),
          ),
  };
}

function parseOperation(
  context: ValidationContext,
  value: unknown,
  path: string,
): CanvasPlanOperation {
  const object = objectValue(context, value, path);
  const kind = enumValue(context, object.kind, `${path}.kind`, CANVAS_PLAN_OPERATION_KINDS);
  const base = parseOperationBase(context, object, path);
  const common = ["operationId", "kind"];
  const optional = ["dependsOn"];

  if (kind === "create_devices") {
    exactKeys(context, object, path, [...common, "devices"], [...optional, "placement"]);
    const devices = arrayValue(context, object.devices, `${path}.devices`, (item, itemPath) => {
      const device = objectValue(context, item, itemPath);
      exactKeys(context, device, itemPath, ["planRef", "materialType"]);
      return {
        planRef: nonBlankString(context, device.planRef, `${itemPath}.planRef`),
        materialType: nonBlankString(context, device.materialType, `${itemPath}.materialType`),
      };
    });
    uniqueStrings(
      context,
      devices.map((device) => device.planRef),
      devices.map((_, index) => `${path}.devices[${index}].planRef`),
    );
    return {
      ...base,
      kind,
      devices,
      placement:
        object.placement === undefined || object.placement === null
          ? null
          : parsePlacement(context, object.placement, `${path}.placement`),
    };
  }

  if (kind === "update_devices") {
    exactKeys(context, object, path, [...common, "updates"], optional);
    return {
      ...base,
      kind,
      updates: arrayValue(context, object.updates, `${path}.updates`, (item, itemPath) => {
        const update = objectValue(context, item, itemPath);
        exactKeys(context, update, itemPath, ["target", "name"]);
        return {
          target: parseNodeRef(context, update.target, `${itemPath}.target`),
          name: nonBlankString(context, update.name, `${itemPath}.name`),
        };
      }),
    };
  }

  if (kind === "delete_devices") {
    exactKeys(context, object, path, [...common, "targets"], optional);
    return {
      ...base,
      kind,
      targets: arrayValue(context, object.targets, `${path}.targets`, (item, itemPath) =>
        parseNodeRef(context, item, itemPath),
      ),
    };
  }

  if (kind === "layout_devices") {
    exactKeys(
      context,
      object,
      path,
      [...common, "targets", "direction", "spacing", "region"],
      optional,
    );
    return {
      ...base,
      kind,
      targets: arrayValue(context, object.targets, `${path}.targets`, (item, itemPath) =>
        parseNodeRef(context, item, itemPath),
      ),
      direction: enumValue<PlanLayoutDirection>(
        context,
        object.direction,
        `${path}.direction`,
        DIRECTIONS,
      ),
      spacing: enumValue<PlanLayoutSpacing>(context, object.spacing, `${path}.spacing`, SPACINGS),
      region: enumValue<PlanLayoutRegion>(context, object.region, `${path}.region`, REGIONS),
    };
  }

  if (kind === "connect_ports") {
    exactKeys(context, object, path, [...common, "connections"], optional);
    return {
      ...base,
      kind,
      connections: arrayValue(
        context,
        object.connections,
        `${path}.connections`,
        (item, itemPath) => {
          const connection = objectValue(context, item, itemPath);
          exactKeys(context, connection, itemPath, ["source", "target", "spacing"]);
          return {
            source: parseEndpoint(context, connection.source, `${itemPath}.source`),
            target: parseEndpoint(context, connection.target, `${itemPath}.target`),
            spacing: enumValue(context, connection.spacing, `${itemPath}.spacing`, SPACINGS),
          };
        },
      ),
    };
  }

  if (kind === "disconnect_ports") {
    exactKeys(context, object, path, [...common, "connections"], optional);
    return {
      ...base,
      kind,
      connections: arrayValue(
        context,
        object.connections,
        `${path}.connections`,
        (item, itemPath) => {
          const connection = objectValue(context, item, itemPath);
          exactKeys(context, connection, itemPath, ["source", "target"]);
          return {
            source: parseEndpoint(context, connection.source, `${itemPath}.source`),
            target: parseEndpoint(context, connection.target, `${itemPath}.target`),
          };
        },
      ),
    };
  }

  if (kind === "upsert_bindings") {
    exactKeys(context, object, path, [...common, "bindings"], optional);
    return {
      ...base,
      kind,
      bindings: arrayValue(context, object.bindings, `${path}.bindings`, (item, itemPath) => {
        const binding = objectValue(context, item, itemPath);
        exactKeys(context, binding, itemPath, ["target", "binding", "dataPointId"]);
        return {
          target: parseNodeRef(context, binding.target, `${itemPath}.target`),
          binding: parseBindingRef(context, binding.binding, `${itemPath}.binding`),
          dataPointId: nonBlankString(context, binding.dataPointId, `${itemPath}.dataPointId`),
        };
      }),
    };
  }

  exactKeys(context, object, path, [...common, "bindings"], optional);
  return {
    ...base,
    kind: "delete_bindings",
    bindings: arrayValue(context, object.bindings, `${path}.bindings`, (item, itemPath) => {
      const binding = objectValue(context, item, itemPath);
      exactKeys(context, binding, itemPath, ["target", "bindingId"]);
      return {
        target: parseNodeRef(context, binding.target, `${itemPath}.target`),
        bindingId: nonBlankString(context, binding.bindingId, `${itemPath}.bindingId`),
      };
    }),
  };
}

function parsePendingBinding(
  context: ValidationContext,
  value: unknown,
  path: string,
): PendingBindingIntent {
  const object = objectValue(context, value, path);
  exactKeys(
    context,
    object,
    path,
    ["pendingBindingRef", "target", "propertyName", "reason"],
    ["propertyIdHint"],
  );
  const hint =
    object.propertyIdHint === undefined
      ? undefined
      : nonBlankString(context, object.propertyIdHint, `${path}.propertyIdHint`);
  return {
    pendingBindingRef: nonBlankString(
      context,
      object.pendingBindingRef,
      `${path}.pendingBindingRef`,
    ),
    target: parseNodeRef(context, object.target, `${path}.target`),
    propertyName: nonBlankString(context, object.propertyName, `${path}.propertyName`),
    ...(hint ? { propertyIdHint: hint } : {}),
    reason: enumValue(context, object.reason, `${path}.reason`, [
      "no-match",
      "ambiguous-match",
    ] as const),
  };
}

export function parseCanvasChangePlan(value: unknown): ParseCanvasChangePlanResult {
  const context: ValidationContext = { issues: [] };
  const object = objectValue(context, value, "$");
  exactKeys(context, object, "$", [
    "schemaVersion",
    "planId",
    "planningSessionId",
    "baseDocumentRevision",
    "baseMaterialCatalogRevision",
    "intentSummary",
    "operations",
    "unresolvedBindings",
  ]);
  if (object.schemaVersion !== CANVAS_PLAN_SCHEMA_VERSION) {
    issue(
      context,
      "PLAN_SCHEMA_INCOMPATIBLE",
      "$.schemaVersion",
      `Expected plan schema version ${CANVAS_PLAN_SCHEMA_VERSION}`,
    );
  }
  const operations = arrayValue(context, object.operations, "$.operations", (item, itemPath) =>
    parseOperation(context, item, itemPath),
  );
  const unresolvedBindings = arrayValue(
    context,
    object.unresolvedBindings,
    "$.unresolvedBindings",
    (item, itemPath) => parsePendingBinding(context, item, itemPath),
  );
  uniqueStrings(
    context,
    operations.map((operation) => operation.operationId),
    operations.map((_, index) => `$.operations[${index}].operationId`),
  );
  uniqueStrings(
    context,
    unresolvedBindings.map((binding) => binding.pendingBindingRef),
    unresolvedBindings.map((_, index) => `$.unresolvedBindings[${index}].pendingBindingRef`),
  );
  const allPlanRefs = operations.flatMap((operation) =>
    operation.kind === "create_devices" ? operation.devices.map((device) => device.planRef) : [],
  );
  uniqueStrings(
    context,
    allPlanRefs,
    allPlanRefs.map((_, index) => `$.operations[*].devices[${index}].planRef`),
  );

  if (context.issues.length > 0) return { status: "invalid", issues: context.issues };
  const plan: CanvasChangePlanV1 = {
    schemaVersion: CANVAS_PLAN_SCHEMA_VERSION,
    planId: nonBlankString(context, object.planId, "$.planId"),
    planningSessionId: nonBlankString(context, object.planningSessionId, "$.planningSessionId"),
    baseDocumentRevision: finiteNonNegativeInteger(
      context,
      object.baseDocumentRevision,
      "$.baseDocumentRevision",
    ),
    baseMaterialCatalogRevision: nonBlankString(
      context,
      object.baseMaterialCatalogRevision,
      "$.baseMaterialCatalogRevision",
    ),
    intentSummary: nonBlankString(context, object.intentSummary, "$.intentSummary"),
    operations,
    unresolvedBindings,
  };
  return context.issues.length > 0
    ? { status: "invalid", issues: context.issues }
    : { status: "valid", plan };
}
