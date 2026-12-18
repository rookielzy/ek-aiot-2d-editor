/**
 * 这是一个 **core-only** 的桥接示例：把 Stage callbacks 映射为本地 React state patch。
 *
 * 该文件用于说明 `@ek-aiot/2d-editor-core` 的自定义集成方式。
 * 如果你在使用 `@ek-aiot/2d-editor-react` 构建壳层，请改用其 controller/actions 驱动状态。
 */
import {
  CanvasSizeMode,
  EditorMode,
  EditorTool,
  projectDataSourceRuntimeValues,
  type BindingValues,
  type CanvasConfig,
  type CreateStageOptions,
  type EditorDocument,
  type EditorModeType,
  type EditorToolType,
  type NodeInstance,
  type PipePoint,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

export interface StageBridgeState {
  mode: EditorModeType;
  tool: EditorToolType;
  canvas: CanvasConfig;
  nodes: NodeInstance[];
  dataSources: EditorDocument["dataSources"];
  selection: string[];
  bindingValues: BindingValues;
}

export interface CreateStageBridgeStateOptions {
  document: EditorDocument;
  mode?: EditorModeType;
  tool?: EditorToolType;
  selection?: string[];
  bindingValues?: BindingValues;
}

const DEFAULT_CANVAS_CONFIG: CanvasConfig = {
  sizeMode: CanvasSizeMode.FIT,
  fixedSize: { width: 1920, height: 1080 },
  backgroundColor: "#ffffff",
  grid: {
    enabled: true,
    size: 24,
    color: "#e2e8f0",
    opacity: 1,
    strokeWidth: 1,
  },
};

let pipeSequence = 0;

function nextPipeId(): string {
  pipeSequence += 1;
  return `pipe-${pipeSequence}`;
}

function fallbackCanvas(document: EditorDocument): CanvasConfig {
  return document.canvas ?? DEFAULT_CANVAS_CONFIG;
}

function getPipeBounds(points: PipePoint[]): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  if (points.length === 0) {
    return { x: 0, y: 0, width: 120, height: 40 };
  }

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);

  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

function createDefaultPipeNode(pointsWorld: PipePoint[]): NodeInstance {
  const bounds = getPipeBounds(pointsWorld);

  return {
    id: nextPipeId(),
    type: "pipe_path",
    name: "新管道",
    visual: {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#0f172a",
      stroke: "#0f172a",
      strokeWidth: 2,
    },
    geometryData: {
      kind: "pipe_path",
      points: pointsWorld,
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
      flowEnabled: false,
      flowActiveValues: [],
      flowReverseValues: [],
    },
    businessData: {
      dataBindings: [],
    },
  };
}

function applyNodesVisualPatches(
  nodes: NodeInstance[],
  patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
): NodeInstance[] {
  if (patches.length === 0) return nodes;

  const patchMap = new Map(patches.map((item) => [item.id, item.patch] as const));
  return nodes.map((node) => {
    const patch = patchMap.get(node.id);
    if (!patch) return node;

    return {
      ...node,
      visual: {
        ...node.visual,
        ...patch,
      },
    };
  });
}

function applyNodeTextPatch(
  nodes: NodeInstance[],
  payload: { id: string; text: string },
): NodeInstance[] {
  return nodes.map((node) => {
    if (node.id !== payload.id) return node;
    return {
      ...node,
      name: payload.text,
    };
  });
}

function applyPipePointsPatch(
  nodes: NodeInstance[],
  payload: { id: string; pointsWorld: PipePoint[] },
): NodeInstance[] {
  return nodes.map((node) => {
    if (node.id !== payload.id) return node;
    if (!node.geometryData || node.geometryData.kind !== "pipe_path") return node;

    return {
      ...node,
      geometryData: {
        ...node.geometryData,
        points: payload.pointsWorld,
      },
    };
  });
}

export function createStageBridgeState(options: CreateStageBridgeStateOptions): StageBridgeState {
  return {
    mode: options.mode ?? EditorMode.EDIT,
    tool: options.tool ?? EditorTool.SELECT,
    canvas: fallbackCanvas(options.document),
    nodes: options.document.nodes,
    dataSources: options.document.dataSources,
    selection: options.selection ?? [],
    bindingValues: options.bindingValues ?? {},
  };
}

export function replaceDocumentInBridgeState(
  previous: StageBridgeState,
  document: EditorDocument,
): StageBridgeState {
  const nodeIds = new Set(document.nodes.map((node) => node.id));

  return {
    ...previous,
    canvas: fallbackCanvas(document),
    nodes: document.nodes,
    dataSources: document.dataSources,
    selection: previous.selection.filter((id) => nodeIds.has(id)),
  };
}

export function syncStageFromBridgeState(
  stage: StageHandle,
  previous: StageBridgeState | null,
  next: StageBridgeState,
): void {
  if (!previous || previous.mode !== next.mode) {
    stage.setMode(next.mode);
  }

  if (!previous || previous.tool !== next.tool) {
    stage.setTool(next.tool);
  }

  if (!previous || previous.canvas !== next.canvas) {
    stage.setCanvasConfig(next.canvas);
  }

  if (!previous || previous.nodes !== next.nodes) {
    stage.setNodes(next.nodes);
  }

  if (!previous || previous.selection !== next.selection) {
    stage.setSelection(next.selection);
  }

  if (
    !previous ||
    previous.nodes !== next.nodes ||
    previous.dataSources !== next.dataSources ||
    previous.bindingValues !== next.bindingValues
  ) {
    const projected = projectDataSourceRuntimeValues({
      snapshot: next,
      hostBindingValues: next.bindingValues,
    });
    stage.setBindingValues(
      projected.bindingValues,
      projected.nodeBindingValues,
      projected.nodeEnumLabels,
      projected.pipeBindingValues,
    );
  }
}

export type StageBridgeStateUpdater = (
  updater: (previous: StageBridgeState) => StageBridgeState,
) => void;

export interface StageBridgeCallbackOptions {
  setBridgeState: StageBridgeStateUpdater;
  createPipeNode?: (pointsWorld: PipePoint[]) => NodeInstance;
}

export function createStageBridgeCallbacks(
  options: StageBridgeCallbackOptions,
): Pick<
  CreateStageOptions,
  | "onSelectionChange"
  | "onNodesVisualPatch"
  | "onNodeTextPatch"
  | "onPipeDrawCommit"
  | "onPipeEditCommit"
  | "onToolRequest"
> {
  return {
    onSelectionChange(selectedNodeIds) {
      options.setBridgeState((previous) => ({
        ...previous,
        selection: selectedNodeIds,
      }));
    },
    onNodesVisualPatch(patches) {
      options.setBridgeState((previous) => ({
        ...previous,
        nodes: applyNodesVisualPatches(previous.nodes, patches),
      }));
    },
    onNodeTextPatch(payload) {
      options.setBridgeState((previous) => ({
        ...previous,
        nodes: applyNodeTextPatch(previous.nodes, payload),
      }));
    },
    onPipeDrawCommit(payload) {
      options.setBridgeState((previous) => {
        const createPipeNode = options.createPipeNode ?? createDefaultPipeNode;
        const pipeNode = createPipeNode(payload.pointsWorld);

        return {
          ...previous,
          tool: EditorTool.SELECT,
          nodes: [...previous.nodes, pipeNode],
          selection: [pipeNode.id],
        };
      });
    },
    onPipeEditCommit(payload) {
      options.setBridgeState((previous) => ({
        ...previous,
        nodes: applyPipePointsPatch(previous.nodes, payload),
      }));
    },
    onToolRequest(tool) {
      options.setBridgeState((previous) => ({
        ...previous,
        tool,
      }));
    },
  };
}
