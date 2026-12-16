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

export type ControlDraftToken = {
  readonly generation: number;
  readonly targetKey: string;
  readonly fieldKey: string;
  readonly baselineDocumentRevision: number;
  readonly restoreStrategy: "latest-canonical";
};

export type ControlDraftCommitResult = {
  readonly status: "changed" | "no-op" | "failed";
};

type ActiveControlDraft = {
  readonly token: ControlDraftToken;
  readonly restore: () => void;
};

export type ControlDraftCoordinatorAdapter = {
  readonly getDocumentRevision: () => number;
  readonly cancelStagePreview: () => void;
  readonly applyProjection: (descriptor: ControlDraftProjectionDescriptor) => boolean;
  readonly restoreProjection: (notify: boolean) => void;
  readonly finishCommit: (changed: boolean) => void;
};

export type ControlDraftCoordinator = {
  begin: (params: {
    readonly targetKey: string;
    readonly fieldKey: string;
    readonly restore: () => void;
  }) => ControlDraftToken;
  preview: (token: ControlDraftToken, descriptor: ControlDraftProjectionDescriptor) => boolean;
  settle: (token: ControlDraftToken) => boolean;
  commit: <TResult extends ControlDraftCommitResult>(
    token: ControlDraftToken,
    commit: () => TResult,
  ) => TResult | undefined;
  cancel: (token: ControlDraftToken) => boolean;
  cancelActive: () => boolean;
  isActive: (token: ControlDraftToken) => boolean;
};

function freezeReachableContainers(value: unknown): void {
  if (typeof value !== "object" || value === null || Object.isFrozen(value)) return;
  for (const child of Object.values(value)) freezeReachableContainers(child);
  Object.freeze(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function projectCanvas(
  document: DeepReadonly<EditorDocument>,
  apply: (canvas: CanvasConfig) => boolean,
): ControlDraftStageProjection | null {
  const canvas = cloneEditorDocument({
    schemaVersion: document.schemaVersion,
    topologicalConnections: document.topologicalConnections,
    canvas: document.canvas,
    nodes: [],
    dataSources: document.dataSources,
  }).canvas;
  if (!apply(canvas)) return null;
  freezeReachableContainers(canvas);
  return Object.freeze({ canvas, nodes: document.nodes });
}

function projectNode(
  document: DeepReadonly<EditorDocument>,
  nodeId: string,
  apply: (node: NodeInstance) => boolean,
): ControlDraftStageProjection | null {
  const nodeIndex = document.nodes.findIndex((node) => node.id === nodeId);
  const sourceNode = document.nodes[nodeIndex];
  if (nodeIndex < 0 || !sourceNode) return null;
  const node = cloneEditorDocument({
    schemaVersion: document.schemaVersion,
    topologicalConnections: document.topologicalConnections,
    canvas: document.canvas,
    nodes: [sourceNode],
    dataSources: document.dataSources,
  }).nodes[0];
  if (!node) return null;
  if (!apply(node)) return null;
  freezeReachableContainers(node);
  const nodes: Array<DeepReadonly<NodeInstance>> = [...document.nodes];
  nodes[nodeIndex] = node;
  Object.freeze(nodes);
  return Object.freeze({ canvas: document.canvas, nodes });
}

function applyAppearancePatch(node: NodeInstance, patch: NodeAppearancePatch): boolean {
  const keys = Object.keys(patch);
  if (keys.length === 0) return false;
  for (const key of keys) {
    if (key === "fill" || key === "stroke") {
      const value = patch[key];
      if (typeof value !== "string") return false;
      node.visual[key] = value;
      continue;
    }
    if (key === "strokeWidth" || key === "opacity") {
      const value = patch[key];
      if (!isFiniteNumber(value)) return false;
      node.visual[key] = value;
      continue;
    }
    if (key === "visible") {
      const value = patch.visible;
      if (typeof value !== "boolean") return false;
      node.visual.visible = value;
      continue;
    }
    return false;
  }
  return true;
}

function applyPipeStylePatch(
  node: NodeInstance,
  descriptor: Extract<ControlDraftProjectionDescriptor, { kind: "pipe-style" }>,
): boolean {
  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return false;
  let changed = false;
  const visualPatch = descriptor.visualPatch;
  if (visualPatch) {
    for (const key of Object.keys(visualPatch)) {
      if (key === "stroke") {
        if (typeof visualPatch.stroke !== "string") return false;
        node.visual.stroke = visualPatch.stroke;
      } else if (key === "strokeWidth") {
        if (!isFiniteNumber(visualPatch.strokeWidth)) return false;
        node.visual.strokeWidth = visualPatch.strokeWidth;
      } else {
        return false;
      }
      changed = true;
    }
  }

  const patch = descriptor.geometryPatch;
  if (!patch) return changed;
  for (const key of Object.keys(patch) as Array<keyof PipeStylePatch>) {
    switch (key) {
      case "dashed":
      case "arrowStart":
      case "arrowEnd":
      case "flowEnabled": {
        const value = patch[key];
        if (typeof value !== "boolean") return false;
        geometry[key] = value;
        break;
      }
      case "cornerRadius": {
        const value = patch.cornerRadius;
        if (!isFiniteNumber(value)) return false;
        geometry.cornerRadius = value;
        break;
      }
      case "flowSpeed": {
        const value = patch[key];
        if (value !== undefined && !isFiniteNumber(value)) return false;
        if (value === undefined) delete geometry[key];
        else geometry[key] = value;
        break;
      }
      case "flowBindingKey":
      case "flowSpeedBindingKey": {
        const value = patch[key];
        if (value !== undefined && typeof value !== "string") return false;
        if (value === undefined) delete geometry[key];
        else geometry[key] = value;
        break;
      }
      case "flowSpeedMode": {
        const value = patch.flowSpeedMode;
        if (value !== undefined && value !== "fixed" && value !== "value") return false;
        if (value === undefined) delete geometry.flowSpeedMode;
        else geometry.flowSpeedMode = value;
        break;
      }
      case "flowActiveValues":
      case "flowReverseValues": {
        const value = patch[key];
        if (value !== undefined && !Array.isArray(value)) return false;
        if (value === undefined) delete geometry[key];
        else geometry[key] = [...value];
        break;
      }
      default:
        return false;
    }
    changed = true;
  }
  return changed;
}

function applyBindingPatch(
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
    if (key === "x" || key === "y" || key === "fontSize") {
      if (!isFiniteNumber(value)) return false;
      binding.relativeVisual[key] = value;
    } else if (key === "fill" || key === "fontFamily") {
      if (typeof value !== "string") return false;
      binding.relativeVisual[key] = value;
    } else if (key === "align") {
      if (value !== "left" && value !== "center" && value !== "right") return false;
      binding.relativeVisual.align = value;
    } else if (key === "visible") {
      if (typeof value !== "boolean") return false;
      binding.relativeVisual.visible = value;
    } else {
      return false;
    }
  }
  return true;
}

function applyConnectionPortGeometryPatch(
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
    if (!point || !isFiniteNumber(point.x) || !isFiniteNumber(point.y)) return false;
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
        if (!canvas.underlay || !isFiniteNumber(descriptor.opacity)) return false;
        canvas.underlay.opacity = Math.min(1, Math.max(0, descriptor.opacity));
        return true;
      });
    case "node-appearance":
      return projectNode(document, descriptor.nodeId, (node) =>
        applyAppearancePatch(node, descriptor.patch),
      );
    case "pipe-style":
      return projectNode(document, descriptor.nodeId, (node) =>
        applyPipeStylePatch(node, descriptor),
      );
    case "connection-port-geometry":
      return projectNode(document, descriptor.nodeId, (node) =>
        applyConnectionPortGeometryPatch(node, descriptor.portId, descriptor.patch),
      );
    case "data-binding-relative-visual":
      return projectNode(document, descriptor.nodeId, (node) =>
        applyBindingPatch(node, descriptor.bindingId, descriptor.patch),
      );
    case "runtime-visual-rule-case-color":
      return projectNode(document, descriptor.nodeId, (node) => {
        if (!Number.isInteger(descriptor.caseIndex) || descriptor.caseIndex < 0) return false;
        if (typeof descriptor.color !== "string") return false;
        const rule = node.runtimeStyle?.visualRules?.find((item) => item.id === descriptor.ruleId);
        if (!rule || (rule.target !== "fill" && rule.target !== "stroke")) return false;
        const item = rule.cases[descriptor.caseIndex];
        if (!item || typeof item.value !== "string") return false;
        item.value = descriptor.color;
        return true;
      });
    default:
      return null;
  }
}

function safelyRestore(restore: () => void): void {
  try {
    restore();
  } catch {
    // A local display restore cannot keep the global coordinator active.
  }
}

export function createControlDraftCoordinator(
  adapter: ControlDraftCoordinatorAdapter,
): ControlDraftCoordinator {
  let nextGeneration = 1;
  let active: ActiveControlDraft | null = null;

  function isActive(token: ControlDraftToken): boolean {
    return active?.token.generation === token.generation;
  }

  function close(token: ControlDraftToken, notify: boolean, restoreDisplay: boolean): boolean {
    if (!isActive(token)) return false;
    const closing = active;
    active = null;
    adapter.restoreProjection(notify);
    if (restoreDisplay && closing) safelyRestore(closing.restore);
    return true;
  }

  function cancelActive(): boolean {
    const token = active?.token;
    return token ? close(token, true, true) : false;
  }

  return {
    begin: ({ targetKey, fieldKey, restore }) => {
      adapter.cancelStagePreview();
      cancelActive();
      const token = Object.freeze({
        generation: nextGeneration,
        targetKey,
        fieldKey,
        baselineDocumentRevision: adapter.getDocumentRevision(),
        restoreStrategy: "latest-canonical" as const,
      });
      nextGeneration += 1;
      active = { token, restore };
      return token;
    },
    preview: (token, descriptor) => {
      if (!isActive(token)) return false;
      if (adapter.applyProjection(descriptor)) return true;
      close(token, true, true);
      return false;
    },
    settle: (token) => close(token, true, false),
    commit: (token, commit) => {
      if (!isActive(token)) return undefined;
      const closing = active;
      active = null;
      adapter.restoreProjection(false);
      try {
        const result = commit();
        const changed = result.status === "changed";
        adapter.finishCommit(changed);
        if (!changed && closing) safelyRestore(closing.restore);
        return result;
      } catch (error) {
        adapter.finishCommit(false);
        if (closing) safelyRestore(closing.restore);
        throw error;
      }
    },
    cancel: (token) => close(token, true, true),
    cancelActive,
    isActive,
  };
}
