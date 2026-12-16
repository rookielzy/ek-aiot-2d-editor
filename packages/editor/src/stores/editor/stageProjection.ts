import {
  cloneEditorDocument,
  type CanvasConfig,
  type ConnectionPort,
  type DataBindingItem,
  type DeepReadonly,
  type EditorDocument,
  type NodeInstance,
  type PipeStylePatch,
} from "@ek-aiot/2d-editor-core";

type NodeAppearancePatch = Partial<
  Pick<NodeInstance["visual"], "fill" | "stroke" | "strokeWidth" | "opacity" | "visible">
>;
type PipeVisualPatch = Partial<Pick<NodeInstance["visual"], "stroke" | "strokeWidth">>;
type ConnectionPortGeometryPatch = Partial<Pick<ConnectionPort, "position" | "outward">>;

/** JSON-shaped descriptions only; no callbacks or Stage/Konva instances cross this boundary. */
export type ControlDraftProjectionDescriptor =
  | { readonly kind: "canvas-background"; readonly color: string }
  | { readonly kind: "canvas-grid-color"; readonly color: string }
  | { readonly kind: "canvas-underlay-opacity"; readonly opacity: number }
  | {
      readonly kind: "node-appearance";
      readonly nodeId: string;
      readonly patch: NodeAppearancePatch;
    }
  | {
      readonly kind: "pipe-style";
      readonly nodeId: string;
      readonly visualPatch?: PipeVisualPatch;
      readonly geometryPatch?: PipeStylePatch;
    }
  | {
      readonly kind: "connection-port-geometry";
      readonly nodeId: string;
      readonly portId: string;
      readonly patch: ConnectionPortGeometryPatch;
    }
  | {
      readonly kind: "data-binding-relative-visual";
      readonly nodeId: string;
      readonly bindingId: string;
      readonly patch: Partial<DataBindingItem["relativeVisual"]>;
    }
  | {
      readonly kind: "runtime-visual-rule-case-color";
      readonly nodeId: string;
      readonly ruleId: string;
      readonly caseIndex: number;
      readonly color: string;
    };

export type ControlDraftStageProjection = {
  readonly canvas: DeepReadonly<CanvasConfig>;
  readonly nodes: readonly DeepReadonly<NodeInstance>[];
};

function freezeTree(value: unknown): void {
  if (typeof value !== "object" || value === null || Object.isFrozen(value)) return;
  for (const child of Object.values(value)) freezeTree(child);
  Object.freeze(value);
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function projectCanvas(
  document: DeepReadonly<EditorDocument>,
  apply: (canvas: CanvasConfig) => boolean,
): ControlDraftStageProjection | null {
  const canvas = cloneEditorDocument({
    schemaVersion: document.schemaVersion,
    topologicalConnections: document.topologicalConnections,
    dataSources: document.dataSources,
    canvas: document.canvas,
    nodes: [],
  }).canvas;
  if (!apply(canvas)) return null;
  freezeTree(canvas);
  return Object.freeze({ canvas, nodes: document.nodes });
}

function projectNode(
  document: DeepReadonly<EditorDocument>,
  nodeId: string,
  apply: (node: NodeInstance) => boolean,
): ControlDraftStageProjection | null {
  const index = document.nodes.findIndex((node) => node.id === nodeId);
  const source = document.nodes[index];
  if (!source) return null;
  const node = cloneEditorDocument({
    schemaVersion: document.schemaVersion,
    topologicalConnections: document.topologicalConnections,
    dataSources: document.dataSources,
    canvas: document.canvas,
    nodes: [source],
  }).nodes[0];
  if (!node || !apply(node)) return null;
  freezeTree(node);
  const nodes: Array<DeepReadonly<NodeInstance>> = [...document.nodes];
  nodes[index] = node;
  Object.freeze(nodes);
  return Object.freeze({ canvas: document.canvas, nodes });
}

function applyAppearance(node: NodeInstance, patch: NodeAppearancePatch): boolean {
  const keys = Object.keys(patch) as Array<keyof NodeAppearancePatch>;
  if (keys.length === 0) return false;
  for (const key of keys) {
    const value = patch[key];
    if ((key === "fill" || key === "stroke") && typeof value === "string") node.visual[key] = value;
    else if ((key === "strokeWidth" || key === "opacity") && finite(value))
      node.visual[key] = value;
    else if (key === "visible" && typeof value === "boolean") node.visual.visible = value;
    else return false;
  }
  return true;
}

function applyPipe(
  node: NodeInstance,
  descriptor: Extract<ControlDraftProjectionDescriptor, { kind: "pipe-style" }>,
): boolean {
  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return false;
  const writableGeometry = geometry as unknown as Record<string, unknown>;
  let changed = false;
  for (const key of Object.keys(descriptor.visualPatch ?? {}) as Array<keyof PipeVisualPatch>) {
    const value = descriptor.visualPatch?.[key];
    if (key === "stroke" && typeof value === "string") node.visual.stroke = value;
    else if (key === "strokeWidth" && finite(value)) node.visual.strokeWidth = value;
    else return false;
    changed = true;
  }
  for (const key of Object.keys(descriptor.geometryPatch ?? {}) as Array<keyof PipeStylePatch>) {
    const value = descriptor.geometryPatch?.[key];
    if (
      ["dashed", "arrowStart", "arrowEnd", "flowEnabled"].includes(key) &&
      typeof value === "boolean"
    ) {
      writableGeometry[key] = value;
    } else if (key === "cornerRadius" && finite(value)) {
      geometry.cornerRadius = value;
    } else if (key === "flowSpeed" && (value === undefined || finite(value))) {
      if (value === undefined) delete geometry.flowSpeed;
      else geometry.flowSpeed = value;
    } else if (
      (key === "flowBindingKey" || key === "flowSpeedBindingKey") &&
      (value === undefined || typeof value === "string")
    ) {
      if (value === undefined) delete writableGeometry[key];
      else writableGeometry[key] = value;
    } else if (
      key === "flowSpeedMode" &&
      (value === undefined || value === "fixed" || value === "value")
    ) {
      if (value === undefined) delete geometry.flowSpeedMode;
      else geometry.flowSpeedMode = value;
    } else if (
      (key === "flowActiveValues" || key === "flowReverseValues") &&
      (value === undefined || Array.isArray(value))
    ) {
      if (value === undefined) delete writableGeometry[key];
      else writableGeometry[key] = [...value];
    } else return false;
    changed = true;
  }
  return changed;
}

function applyBinding(
  node: NodeInstance,
  bindingId: string,
  patch: Partial<DataBindingItem["relativeVisual"]>,
): boolean {
  const binding = node.businessData.dataBindings.find((item) => item.id === bindingId);
  if (!binding) return false;
  const keys = Object.keys(patch) as Array<keyof DataBindingItem["relativeVisual"]>;
  if (keys.length === 0) return false;
  for (const key of keys) {
    const value = patch[key];
    if ((key === "x" || key === "y" || key === "fontSize") && finite(value))
      binding.relativeVisual[key] = value;
    else if ((key === "fill" || key === "fontFamily") && typeof value === "string")
      binding.relativeVisual[key] = value;
    else if (key === "align" && (value === "left" || value === "center" || value === "right"))
      binding.relativeVisual.align = value;
    else if (key === "visible" && typeof value === "boolean")
      binding.relativeVisual.visible = value;
    else return false;
  }
  return true;
}

function applyConnectionPortGeometry(
  node: NodeInstance,
  portId: string,
  patch: ConnectionPortGeometryPatch,
): boolean {
  const port = node.connectionPorts?.find((candidate) => candidate.id === portId);
  if (!port) return false;
  const keys = Object.keys(patch) as Array<keyof ConnectionPortGeometryPatch>;
  if (keys.length === 0) return false;
  for (const key of keys) {
    const point = patch[key];
    if (!point || !finite(point.x) || !finite(point.y)) return false;
    if (key === "position" && (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1)) {
      return false;
    }
    if (key === "outward" && Math.hypot(point.x, point.y) === 0) return false;
    port[key] = { ...point };
  }
  return true;
}

export function createControlDraftStageProjection(
  document: DeepReadonly<EditorDocument>,
  descriptor: ControlDraftProjectionDescriptor,
): ControlDraftStageProjection | null {
  switch (descriptor.kind) {
    case "canvas-background":
      return projectCanvas(document, (canvas) => {
        if (typeof descriptor.color !== "string") return false;
        canvas.backgroundColor = descriptor.color;
        return true;
      });
    case "canvas-grid-color":
      return projectCanvas(document, (canvas) => {
        if (typeof descriptor.color !== "string") return false;
        canvas.grid.color = descriptor.color;
        return true;
      });
    case "canvas-underlay-opacity":
      return projectCanvas(document, (canvas) => {
        if (!canvas.underlay || !finite(descriptor.opacity)) return false;
        canvas.underlay.opacity = Math.min(1, Math.max(0, descriptor.opacity));
        return true;
      });
    case "node-appearance":
      return projectNode(document, descriptor.nodeId, (node) =>
        applyAppearance(node, descriptor.patch),
      );
    case "pipe-style":
      return projectNode(document, descriptor.nodeId, (node) => applyPipe(node, descriptor));
    case "connection-port-geometry":
      return projectNode(document, descriptor.nodeId, (node) =>
        applyConnectionPortGeometry(node, descriptor.portId, descriptor.patch),
      );
    case "data-binding-relative-visual":
      return projectNode(document, descriptor.nodeId, (node) =>
        applyBinding(node, descriptor.bindingId, descriptor.patch),
      );
    case "runtime-visual-rule-case-color":
      return projectNode(document, descriptor.nodeId, (node) => {
        const rule = node.runtimeStyle?.visualRules?.find((item) => item.id === descriptor.ruleId);
        const item =
          Number.isInteger(descriptor.caseIndex) && descriptor.caseIndex >= 0
            ? rule?.cases[descriptor.caseIndex]
            : undefined;
        if (!item || typeof item.value !== "string" || typeof descriptor.color !== "string")
          return false;
        item.value = descriptor.color;
        return true;
      });
  }
}
