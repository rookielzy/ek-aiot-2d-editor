import {
  createAddNodeDataBindingCommand,
  createAddNodeFromMaterialCommand,
  createAddInstanceConnectionPortCommand,
  createAddPipeCommand,
  createAlignNodesCommand,
  createClearNodeDeviceBindingCommand,
  createCreateDataConnectionCommand,
  createDeleteDataConnectionCommand,
  createDeleteInstanceConnectionPortCommand,
  createDeleteNodesCommand,
  createDistributeNodesCommand,
  createDuplicateDataConnectionCommand,
  createMatchNodeSizesCommand,
  createMoveNodesCommand,
  createNudgeNodesCommand,
  createPasteNodesCommand,
  createPatchNodeLayersCommand,
  createPatchNodesAppearanceCommand,
  createPromoteVisualConnectionCommand,
  createRemoveCanvasUnderlayCommand,
  createRemoveNodeDataBindingCommand,
  createReorderNodeLayersCommand,
  createReconnectTopologyConnectionCommand,
  createReplaceDocumentCommand,
  createRerouteConnectionCommand,
  createSaveDataDeviceEndpointCommand,
  createSetCanvasBackgroundColorCommand,
  createSetCanvasFixedSizeCommand,
  createSetCanvasSizeModeCommand,
  createSetCanvasUnderlayCommand,
  type SequenceStep,
  createSetSequenceStepCommand,
  createSaveScenarioCommand,
  type SimulationScenario,
  createSetCanvasPurposeCommand,
  createSetStyleRulesCommand,
  type StyleRule,
  createSetBodyTransformCommand,
  createSetEmphasisCommand,
  createSetTraceCommand,
  createSetCustomEffectCommand,
  createSetMechanicalCommand,
  createSetRangeFillCommand,
  type BodyTransform,
  createSetMotionEventsCommand,
  type MotionEventRule,
  createManageMotionCommand,
  type MotionBatchAction,
  createSetFrameAssetCommand,
  createSetBitmapLayersCommand,
  type FrameAsset,
  type BitmapLayer,
  createSetSvgPartCommand,
  type SvgPartChange,
  createSetRotationRuleCommand,
  type CanvasPurpose,
  type RotationRule,
  createSetGridColorCommand,
  createSetGridEnabledCommand,
  createSetGridOpacityCommand,
  createSetGridSizeCommand,
  createSetGridStrokeWidthCommand,
  createSetNodeDeviceBindingCommand,
  createSetNodeTextCommand,
  createSetNodeVisibleCommand,
  createSetNodesNameCommand,
  createSetNodesTextCommand,
  createSetNodesVisibleCommand,
  createStepNodeLayersCommand,
  createTransformNodesCommand,
  createTopologyBranchCommand,
  createTopologyConnectionCommand,
  selectClipboardSubgraph,
  createUpdateCanvasSettingsCommand,
  createUpdateCanvasUnderlayCommand,
  createUpdateDataConnectionCommand,
  createUpdateInstanceConnectionPortCommand,
  createUpdateNodeDataBindingCommand,
  createUpdatePipeGeometryCommand,
  createUpdatePipeStyleCommand,
  type PipeStylePatch,
  type ClearNodeDeviceBindingCommandInput,
  type CreateDataConnectionCommandInput,
  type DeleteDataConnectionCommandInput,
  type DocumentCommand,
  type DocumentCommandExecutionResult,
  type DocumentCommandHistoryMetadata,
  type DocumentLifecycleType,
  type DuplicateDataConnectionCommandInput,
  type CommandManagerExecuteOptions,
  type AlignKind,
  type AddInstanceConnectionPortDefinition,
  type ConnectionPortCatalog,
  type DistributeKind,
  type HeadlessEditor,
  type HeadlessHotkeyAction,
  type JsonValue,
  type PasteNodesCommandOutput,
  type PromoteVisualConnectionCommandInput,
  type CreateTopologyBranchConnectionInput,
  type CreateTopologyBranchCommandOutput,
  type CreateTopologyConnectionCommandInput,
  type ReconnectTopologyConnectionCommandInput,
  type RerouteConnectionCommandInput,
  type ResolvedHistoryTarget,
  type SaveDataDeviceEndpointCommandInput,
  type SetCanvasUnderlayInput,
  type SetNodeDeviceBindingCommandInput,
  type UpdateCanvasSettingsInput,
  type UpdateCanvasUnderlayInput,
  type UpdateDataConnectionCommandInput,
  type UpdateInstanceConnectionPortPatch,
} from "@ek-aiot/2d-editor-core";

import { ZH_CN_MESSAGES } from "../../../i18n/messages";
import type {
  DataBindingItem,
  EditorDocument,
  MaterialItem,
  NodeInstance,
  PipePoint,
} from "../../../types/schema";
import type { EditorTool } from "../../../types/interaction";

export interface EditorActionContext {
  readonly editor: HeadlessEditor;
  readonly isDisposed: () => boolean;
  readonly cancelAllStagePreviews: () => void;
  readonly cancelAllControlDrafts: () => boolean;
  readonly notifyCopiedBoundDevices?: (deviceIds: readonly string[]) => void;
}

function failed<TOutput extends JsonValue = JsonValue>(
  message: string,
): DocumentCommandExecutionResult<TOutput> {
  return Object.freeze({ status: "failed", reason: "execution-error", message });
}

function execute<TOutput extends JsonValue>(
  context: EditorActionContext,
  factory: () => DocumentCommand<TOutput>,
  options: CommandManagerExecuteOptions = {},
): DocumentCommandExecutionResult<TOutput> {
  if (context.isDisposed()) return failed("Editor store has been disposed");
  cancelTransientInteractions(context);
  try {
    return context.editor.execute(factory(), options);
  } catch {
    return failed("Could not prepare editor command");
  }
}

function cancelTransientInteractions(context: EditorActionContext): void {
  context.cancelAllControlDrafts();
  context.cancelAllStagePreviews();
}

function clone<TValue>(value: TValue): TValue {
  return structuredClone(value);
}

function selectedIds(context: EditorActionContext): string[] {
  return [...context.editor.getSnapshot().session.selectedNodeIds];
}

export function createEditorActions(context: EditorActionContext) {
  const executeMotionCommand = (
    command: DocumentCommand,
    options: CommandManagerExecuteOptions = {},
  ) => execute(context, () => command, options);
  return {
    setCanvasSizeMode: (mode: EditorDocument["canvas"]["sizeMode"]) =>
      execute(context, () => createSetCanvasSizeModeCommand(mode)),
    setCanvasFixedSize: (width: number, height: number) =>
      execute(context, () => createSetCanvasFixedSizeCommand(width, height)),
    setCanvasBackgroundColor: (color: string) =>
      execute(context, () => createSetCanvasBackgroundColorCommand(color)),
    setSequenceStep: (id: string, step: SequenceStep | null) =>
      execute(context, () => createSetSequenceStepCommand(id, step)),
    saveScenario: (scenario: SimulationScenario) =>
      execute(context, () => createSaveScenarioCommand(scenario)),
    setCanvasPurpose: (purpose: CanvasPurpose) =>
      execute(context, () => createSetCanvasPurposeCommand(purpose)),
    setStyleRules: (id: string, rules: StyleRule[]) =>
      execute(context, () => createSetStyleRulesCommand(id, rules)),
    setEmphasis: (id: string, rule: import("@ek-aiot/2d-editor-core").Emphasis | null) =>
      execute(context, () => createSetEmphasisCommand(id, rule)),
    setTrace: (id: string, rule: import("@ek-aiot/2d-editor-core").PathTrace | null) =>
      execute(context, () => createSetTraceCommand(id, rule)),
    setCustomEffect: (id: string, rule: import("@ek-aiot/2d-editor-core").CustomEffect | null) =>
      execute(context, () => createSetCustomEffectCommand(id, rule)),

    setMechanical: (id: string, rule: import("@ek-aiot/2d-editor-core").Mechanical | null) =>
      execute(context, () => createSetMechanicalCommand(id, rule)),
    setRangeFill: (id: string, rule: import("@ek-aiot/2d-editor-core").RangeFill | null) =>
      execute(context, () => createSetRangeFillCommand(id, rule)),
    setBodyTransform: (id: string, rule: BodyTransform | null) =>
      execute(context, () => createSetBodyTransformCommand(id, rule)),
    setMotionEvents: (id: string, events: readonly MotionEventRule[]) =>
      execute(context, () => createSetMotionEventsCommand(id, events)),
    executeMotionCommand,
    copyMotion: executeMotionCommand,
    manageMotion: (keys: string[], action: MotionBatchAction) =>
      execute(context, () => createManageMotionCommand(keys, action)),
    setFrameAsset: (id: string, asset: FrameAsset | null) =>
      execute(context, () => createSetFrameAssetCommand(id, asset)),
    setBitmapLayers: (id: string, layers: BitmapLayer[] | null) =>
      execute(context, () => createSetBitmapLayersCommand(id, layers)),
    setSvgPart: (id: string, part: SvgPartChange) =>
      execute(context, () => createSetSvgPartCommand(id, part)),
    setRotationRule: (id: string, rule: RotationRule | null) =>
      execute(context, () => createSetRotationRuleCommand(id, rule)),
    setCanvasUnderlay: (input: SetCanvasUnderlayInput) =>
      execute(context, () => createSetCanvasUnderlayCommand(clone(input))),
    removeCanvasUnderlay: () => execute(context, () => createRemoveCanvasUnderlayCommand()),
    updateCanvasUnderlay: (input: UpdateCanvasUnderlayInput) =>
      execute(context, () => createUpdateCanvasUnderlayCommand(clone(input))),
    setGridEnabled: (enabled: boolean) =>
      execute(context, () => createSetGridEnabledCommand(enabled)),
    setGridSize: (size: number) => execute(context, () => createSetGridSizeCommand(size)),
    setGridColor: (color: string) => execute(context, () => createSetGridColorCommand(color)),
    setGridOpacity: (opacity: number) =>
      execute(context, () => createSetGridOpacityCommand(opacity)),
    setGridStrokeWidth: (strokeWidth: number) =>
      execute(context, () => createSetGridStrokeWidthCommand(strokeWidth)),
    updateCanvasSettings: (params: {
      settings: UpdateCanvasSettingsInput;
      history?: DocumentCommandHistoryMetadata;
    }) =>
      execute(
        context,
        () => createUpdateCanvasSettingsCommand(clone(params.settings)),
        params.history ? { history: params.history } : {},
      ),
    setSnappingEnabled: (enabled: boolean) =>
      !context.isDisposed() && context.editor.setSnappingEnabled(enabled),
    setSnappingThresholdPx: (thresholdPx: number) =>
      !context.isDisposed() && context.editor.setSnappingThresholdPx(thresholdPx),
    setMaterials: (materials: readonly MaterialItem[]) =>
      !context.isDisposed() && context.editor.setMaterials(clone(materials)),
    setSelectedNodeIds: (ids: readonly string[]) => {
      if (context.isDisposed()) return false;
      cancelTransientInteractions(context);
      return context.editor.setSelectedNodeIds([...ids]);
    },
    clearSelection: () => {
      if (context.isDisposed()) return false;
      cancelTransientInteractions(context);
      return context.editor.clearSelection();
    },
    setActiveTool: (tool: EditorTool) => {
      if (context.isDisposed()) return false;
      context.cancelAllControlDrafts();
      return context.editor.setActiveTool(tool);
    },
    copySelectedNodes: () =>
      context.isDisposed()
        ? Object.freeze({ status: "no-op", changed: false } as const)
        : context.editor.copySelectedNodes(),
    pasteClipboard: () => {
      if (context.isDisposed()) {
        return failed<PasteNodesCommandOutput>("Editor store has been disposed");
      }
      cancelTransientInteractions(context);
      const result = context.editor.pasteClipboard();
      if (result.status === "changed" && result.output?.copiedBoundDeviceIds?.length) {
        context.notifyCopiedBoundDevices?.(result.output.copiedBoundDeviceIds);
      }
      return result;
    },
    duplicateNodes: (params: {
      targetIds: readonly string[];
      history?: DocumentCommandHistoryMetadata;
    }) => {
      const source = selectClipboardSubgraph(
        context.editor.getSnapshot().document,
        params.targetIds,
      );
      const result = execute(
        context,
        () => createPasteNodesCommand({ ...source, pasteCount: 0 }),
        params.history ? { history: params.history } : {},
      );
      if (result.status === "changed" && result.output?.copiedBoundDeviceIds?.length) {
        context.notifyCopiedBoundDevices?.(result.output.copiedBoundDeviceIds);
      }
      return result;
    },
    deleteNodes: (params: {
      targetIds: readonly string[];
      history?: DocumentCommandHistoryMetadata;
    }) =>
      execute(
        context,
        () => createDeleteNodesCommand({ targetIds: params.targetIds }),
        params.history ? { history: params.history } : {},
      ),
    deleteSelectedNodes: () => {
      const targetIds = selectedIds(context);
      return execute(context, () => createDeleteNodesCommand({ targetIds }));
    },
    undo: () =>
      context.isDisposed()
        ? Object.freeze({
            status: "failed",
            reason: "reentrant",
            message: "Editor store has been disposed",
          } as const)
        : (cancelTransientInteractions(context), context.editor.undo()),
    redo: () =>
      context.isDisposed()
        ? Object.freeze({
            status: "failed",
            reason: "reentrant",
            message: "Editor store has been disposed",
          } as const)
        : (cancelTransientInteractions(context), context.editor.redo()),
    getResolvedHistoryTargets: () => context.editor.getResolvedHistoryTargets(),
    undoResolved: (target: ResolvedHistoryTarget) =>
      context.isDisposed()
        ? failed("Editor store has been disposed")
        : (cancelTransientInteractions(context), context.editor.undoResolved(target)),
    redoResolved: (target: ResolvedHistoryTarget) =>
      context.isDisposed()
        ? failed("Editor store has been disposed")
        : (cancelTransientInteractions(context), context.editor.redoResolved(target)),
    canUndoBatch: (batchId: string) =>
      !context.isDisposed() && context.editor.canUndoBatch(batchId),
    undoBatch: (batchId: string) =>
      context.isDisposed()
        ? Object.freeze({
            status: "failed",
            reason: "reentrant",
            message: "Editor store has been disposed",
          } as const)
        : (cancelTransientInteractions(context), context.editor.undoBatch(batchId)),
    rollbackLatestBatchEntry: (batchId: string) =>
      context.isDisposed()
        ? Object.freeze({
            status: "failed",
            reason: "reentrant",
            message: "Editor store has been disposed",
          } as const)
        : (cancelTransientInteractions(context), context.editor.rollbackLatestBatchEntry(batchId)),
    breakHistoryMerge: () => {
      if (!context.isDisposed()) context.editor.breakMerge();
    },
    dispatchHotkeyAction: (action: HeadlessHotkeyAction) => {
      if (context.isDisposed()) return;
      cancelTransientInteractions(context);
      if (action.kind === "paste-clipboard") {
        const result = context.editor.pasteClipboard();
        if (result.status === "changed" && result.output?.copiedBoundDeviceIds?.length) {
          context.notifyCopiedBoundDevices?.(result.output.copiedBoundDeviceIds);
        }
        return;
      }
      context.editor.dispatchHotkeyAction(action);
    },
    addNodeFromMaterial: (params: {
      materialType: string;
      dropWorld: { x: number; y: number };
      textMultiFallback?: string;
      history?: DocumentCommandHistoryMetadata;
    }) => {
      const material = context.editor
        .getSnapshot()
        .session.materials.find((item) => item.type === params.materialType);
      if (!material) return failed<{ nodeId: string }>("Material was not found");
      const input = {
        material: clone(material),
        dropWorld: { ...params.dropWorld },
        textMultiFallback: params.textMultiFallback,
        fallbackTextMultiFallback: ZH_CN_MESSAGES.defaults.textMultiFallback,
      };
      return execute(
        context,
        () => createAddNodeFromMaterialCommand(input),
        params.history ? { history: params.history } : {},
      );
    },
    patchNodeText: (params: { id: string; text: string }) => {
      const input = { ...params };
      return execute(context, () => createSetNodeTextCommand(input.id, input.text));
    },
    patchInstanceConnectionPort: (params: {
      nodeId: string;
      portId: string;
      patch: UpdateInstanceConnectionPortPatch;
      catalog?: ConnectionPortCatalog;
    }) => {
      const snapshot = context.editor.getSnapshot();
      const node = snapshot.document.nodes.find((candidate) => candidate.id === params.nodeId);
      const material = snapshot.session.materials.find(
        (candidate) => candidate.type === node?.type,
      );
      return execute(context, () =>
        createUpdateInstanceConnectionPortCommand({
          nodeId: params.nodeId,
          portId: params.portId,
          patch: { ...params.patch },
          catalog: params.catalog,
          objectRenderType: material?.defaultVisual.renderType ?? null,
        }),
      );
    },
    deleteInstanceConnectionPort: (params: { nodeId: string; portId: string }) => {
      const snapshot = context.editor.getSnapshot();
      const node = snapshot.document.nodes.find((candidate) => candidate.id === params.nodeId);
      const material = snapshot.session.materials.find(
        (candidate) => candidate.type === node?.type,
      );
      return execute(context, () =>
        createDeleteInstanceConnectionPortCommand({
          nodeId: params.nodeId,
          portId: params.portId,
          objectRenderType: material?.defaultVisual.renderType ?? null,
        }),
      );
    },
    addInstanceConnectionPort: (params: {
      nodeId: string;
      port: AddInstanceConnectionPortDefinition;
      catalog?: ConnectionPortCatalog;
    }) => {
      const snapshot = context.editor.getSnapshot();
      const node = snapshot.document.nodes.find((candidate) => candidate.id === params.nodeId);
      const material = snapshot.session.materials.find(
        (candidate) => candidate.type === node?.type,
      );
      return execute(context, () =>
        createAddInstanceConnectionPortCommand({
          nodeId: params.nodeId,
          existingPortIds: node?.connectionPorts?.map((port) => port.id) ?? [],
          port: clone(params.port),
          catalog: params.catalog,
          objectRenderType: material?.defaultVisual.renderType ?? null,
        }),
      );
    },
    setNodesText: (params: {
      targetIds: readonly string[];
      text: string;
      history?: DocumentCommandHistoryMetadata;
    }) =>
      execute(
        context,
        () => createSetNodesTextCommand(params.targetIds, params.text),
        params.history ? { history: params.history } : {},
      ),
    setNodesName: (params: {
      targetIds: readonly string[];
      name: string;
      history?: DocumentCommandHistoryMetadata;
    }) =>
      execute(
        context,
        () => createSetNodesNameCommand(params.targetIds, params.name),
        params.history ? { history: params.history } : {},
      ),
    setNodesAppearance: (params: {
      targetIds: readonly string[];
      appearance: Partial<
        Pick<NodeInstance["visual"], "fill" | "stroke" | "strokeWidth" | "opacity">
      >;
      history?: DocumentCommandHistoryMetadata;
    }) =>
      execute(
        context,
        () =>
          createPatchNodesAppearanceCommand(
            params.targetIds.map((id) => ({ id, patch: clone(params.appearance) })),
          ),
        params.history ? { history: params.history } : {},
      ),
    setNodesVisibility: (params: {
      targetIds: readonly string[];
      visible: boolean;
      history?: DocumentCommandHistoryMetadata;
    }) =>
      execute(
        context,
        () =>
          params.targetIds.length === 1
            ? createSetNodeVisibleCommand(params.targetIds[0] as string, params.visible)
            : createSetNodesVisibleCommand(params.targetIds, params.visible),
        params.history ? { history: params.history } : {},
      ),
    addNodeDataBinding: (params: {
      nodeId: string;
      propertyName?: string;
      propertyId?: string;
      unit?: string;
      showLabel?: boolean;
      relativeVisual?: Partial<DataBindingItem["relativeVisual"]>;
    }) =>
      execute(context, () =>
        createAddNodeDataBindingCommand({
          ...params,
          fallbackPropertyName: ZH_CN_MESSAGES.defaults.newBindingName,
        }),
      ),
    patchNodeDataBinding: (params: { nodeId: string; binding: DataBindingItem }) => {
      const input = { nodeId: params.nodeId, binding: clone(params.binding) };
      return execute(context, () => createUpdateNodeDataBindingCommand(input));
    },
    removeNodeDataBinding: (params: { nodeId: string; bindingId: string }) =>
      execute(context, () => createRemoveNodeDataBindingCommand({ ...params })),
    createDataConnection: (input: CreateDataConnectionCommandInput) =>
      execute(context, () => createCreateDataConnectionCommand(clone(input))),
    updateDataConnection: (input: UpdateDataConnectionCommandInput) =>
      execute(context, () => createUpdateDataConnectionCommand(clone(input))),
    duplicateDataConnection: (input: DuplicateDataConnectionCommandInput) =>
      execute(context, () => createDuplicateDataConnectionCommand(clone(input))),
    deleteDataConnection: (input: DeleteDataConnectionCommandInput) =>
      execute(context, () => createDeleteDataConnectionCommand(clone(input))),
    saveDataDeviceEndpoint: (input: SaveDataDeviceEndpointCommandInput) =>
      execute(context, () => createSaveDataDeviceEndpointCommand(clone(input))),
    setNodeDeviceBinding: (input: SetNodeDeviceBindingCommandInput) =>
      execute(context, () => createSetNodeDeviceBindingCommand(clone(input))),
    clearNodeDeviceBinding: (input: ClearNodeDeviceBindingCommandInput) =>
      execute(context, () => createClearNodeDeviceBindingCommand(clone(input))),
    alignNodes: (params: {
      targetIds: readonly string[];
      kind: AlignKind;
      history?: DocumentCommandHistoryMetadata;
    }) =>
      execute(
        context,
        () => createAlignNodesCommand({ targetIds: [...params.targetIds], kind: params.kind }),
        params.history ? { history: params.history } : {},
      ),
    alignSelectedNodes: (params: { kind: AlignKind }) =>
      execute(context, () =>
        createAlignNodesCommand({ targetIds: selectedIds(context), kind: params.kind }),
      ),
    distributeNodes: (params: {
      targetIds: readonly string[];
      kind: DistributeKind;
      history?: DocumentCommandHistoryMetadata;
    }) =>
      execute(
        context,
        () => createDistributeNodesCommand({ targetIds: [...params.targetIds], kind: params.kind }),
        params.history ? { history: params.history } : {},
      ),
    distributeSelectedNodes: (params: { kind: DistributeKind }) =>
      execute(context, () =>
        createDistributeNodesCommand({ targetIds: selectedIds(context), kind: params.kind }),
      ),
    matchSelectedSizes: (params: { kind: "width" | "height" | "both" }) => {
      const snapshot = context.editor.getSnapshot();
      return execute(context, () =>
        createMatchNodeSizesCommand({
          targetIds: [...snapshot.session.selectedNodeIds],
          kind: params.kind,
          nodes: snapshot.document.nodes,
          materials: snapshot.session.materials,
        }),
      );
    },
    setSelectedNodesVisible: (visible: boolean) =>
      execute(context, () => createSetNodesVisibleCommand(selectedIds(context), visible)),
    nudgeSelectedNodes: (params: { dx: number; dy: number }) => {
      const targetIds = selectedIds(context);
      const delta = { ...params };
      return execute(context, () => createNudgeNodesCommand(targetIds, delta));
    },
    patchNodesVisual: (patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>) => {
      const input = patches.map((item) => ({ id: item.id, patch: clone(item.patch) }));
      return execute(context, () => createTransformNodesCommand(input));
    },
    moveNodes: (
      patches: Array<{ id: string; patch: Partial<Pick<NodeInstance["visual"], "x" | "y">> }>,
      history?: DocumentCommandHistoryMetadata,
    ) => {
      const input = patches.map((item) => ({ id: item.id, patch: clone(item.patch) }));
      return execute(context, () => createMoveNodesCommand(input), history ? { history } : {});
    },
    transformNodes: (
      patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
      history?: DocumentCommandHistoryMetadata,
    ) => {
      const input = patches.map((item) => ({ id: item.id, patch: clone(item.patch) }));
      return execute(context, () => createTransformNodesCommand(input), history ? { history } : {});
    },
    applyLayerPatches: (patches: Array<{ id: string; zIndex: number }>) =>
      execute(context, () => createPatchNodeLayersCommand(patches.map((patch) => ({ ...patch })))),
    applyLayerReorder: (kind: "front" | "back") =>
      execute(context, () =>
        createReorderNodeLayersCommand({ targetIds: selectedIds(context), kind }),
      ),
    reorderNodes: (params: {
      targetIds: readonly string[];
      kind: "front" | "back" | "forward" | "backward";
      history?: DocumentCommandHistoryMetadata;
    }) =>
      execute(
        context,
        () =>
          params.kind === "front" || params.kind === "back"
            ? createReorderNodeLayersCommand({
                targetIds: [...params.targetIds],
                kind: params.kind,
              })
            : createStepNodeLayersCommand({
                targetIds: [...params.targetIds],
                kind: params.kind,
              }),
        params.history ? { history: params.history } : {},
      ),
    applyLayerStepMove: (kind: "forward" | "backward") =>
      execute(context, () =>
        createStepNodeLayersCommand({ targetIds: selectedIds(context), kind }),
      ),
    bringSelectedToFront: () =>
      execute(context, () =>
        createReorderNodeLayersCommand({ targetIds: selectedIds(context), kind: "front" }),
      ),
    sendSelectedToBack: () =>
      execute(context, () =>
        createReorderNodeLayersCommand({ targetIds: selectedIds(context), kind: "back" }),
      ),
    bringSelectedForward: () =>
      execute(context, () =>
        createStepNodeLayersCommand({ targetIds: selectedIds(context), kind: "forward" }),
      ),
    sendSelectedBackward: () =>
      execute(context, () =>
        createStepNodeLayersCommand({ targetIds: selectedIds(context), kind: "backward" }),
      ),
    addPipeFromWorldPoints: (params: {
      points: PipePoint[];
      name?: string;
      history?: DocumentCommandHistoryMetadata;
    }) =>
      execute(
        context,
        () =>
          createAddPipeCommand({
            points: clone(params.points),
            name: params.name,
            fallbackName: ZH_CN_MESSAGES.defaults.pipeName,
          }),
        params.history ? { history: params.history } : {},
      ),
    createTopologyConnection: (
      params: CreateTopologyConnectionCommandInput & {
        history?: DocumentCommandHistoryMetadata;
      },
    ) => {
      const { history, ...input } = params;
      return execute(
        context,
        () => createTopologyConnectionCommand(clone(input)),
        history ? { history } : {},
      );
    },
    createTopologyBranch: (params: {
      fittingMaterialType: string;
      dropWorld: { x: number; y: number };
      connections: readonly CreateTopologyBranchConnectionInput[];
      history?: DocumentCommandHistoryMetadata;
    }): DocumentCommandExecutionResult<CreateTopologyBranchCommandOutput> => {
      const material = context.editor
        .getSnapshot()
        .session.materials.find((item) => item.type === params.fittingMaterialType);
      if (!material) {
        return {
          status: "failed",
          reason: "invalid-command",
          message: "Fitting material was not found",
          domainError: {
            code: "fitting_material_not_found",
            message: "Fitting material was not found",
            details: { fittingMaterialType: params.fittingMaterialType },
          },
        };
      }
      return execute(
        context,
        () =>
          createTopologyBranchCommand({
            fittingMaterial: clone(material),
            dropWorld: { ...params.dropWorld },
            connections: clone(params.connections),
          }),
        params.history ? { history: params.history } : {},
      );
    },
    promoteVisualConnection: (
      params: PromoteVisualConnectionCommandInput & {
        history?: DocumentCommandHistoryMetadata;
      },
    ) => {
      const { history, ...input } = params;
      return execute(
        context,
        () => createPromoteVisualConnectionCommand(clone(input)),
        history ? { history } : {},
      );
    },
    reconnectTopologyConnection: (
      params: ReconnectTopologyConnectionCommandInput & {
        history?: DocumentCommandHistoryMetadata;
      },
    ) => {
      const { history, ...input } = params;
      return execute(
        context,
        () => createReconnectTopologyConnectionCommand(clone(input)),
        history ? { history } : {},
      );
    },
    rerouteConnection: (
      params: RerouteConnectionCommandInput & {
        history?: DocumentCommandHistoryMetadata;
      },
    ) => {
      const { history, ...input } = params;
      return execute(
        context,
        () => createRerouteConnectionCommand(clone(input)),
        history ? { history } : {},
      );
    },
    patchPipeFromWorldPoints: (params: { id: string; pointsWorld: PipePoint[] }) =>
      execute(context, () =>
        createUpdatePipeGeometryCommand({ id: params.id, pointsWorld: clone(params.pointsWorld) }),
      ),
    patchPipeGeometryStyle: (params: { id: string; patch: PipeStylePatch }) =>
      execute(context, () =>
        createUpdatePipeStyleCommand({ id: params.id, patch: clone(params.patch) }),
      ),
    exportDocument: () => context.editor.exportDocument(),
    importDocument: (document: EditorDocument) =>
      execute(context, () => createReplaceDocumentCommand(clone(document))),
    resetDocument: (
      document: EditorDocument,
      reason: string,
      lifecycleType: DocumentLifecycleType = "reset",
    ) => {
      if (context.isDisposed())
        return Object.freeze({
          status: "failed",
          reason: "reentrant",
          message: "Editor store has been disposed",
        } as const);
      try {
        cancelTransientInteractions(context);
        return context.editor.resetDocument(clone(document), { lifecycleType, reason });
      } catch {
        return Object.freeze({
          status: "failed",
          reason: "invalid-document",
          message: "Could not prepare reset document",
        } as const);
      }
    },
  };
}

export type EditorActions = ReturnType<typeof createEditorActions>;
