import {
  createEditorToolCanvasSettingsObservation,
  createEditorToolConnectionPortObservation,
  createEditorToolTopologicalConnectionObservation,
  type AgentClientToolPort,
  type AgentHighlightCandidate,
  type AgentHighlightRequest,
  type EditorToolCommand,
  type EditorToolCommandResult,
  type EditorToolPort,
} from "@ek-aiot/2d-editor-agent";
import {
  cloneMaterialItem,
  createAddNodeFromMaterialCommand,
  createAddPipeCommand,
  createAlignNodesCommand,
  createTopologyBranchCommand,
  createTopologyConnectionCommand,
  createDeleteNodesCommand,
  createDistributeNodesCommand,
  createMoveNodesCommand,
  createPasteNodesCommand,
  createPatchNodesAppearanceCommand,
  createPromoteVisualConnectionCommand,
  createReconnectTopologyConnectionCommand,
  createReorderNodeLayersCommand,
  createRerouteConnectionCommand,
  createSetNodeVisibleCommand,
  createSetNodesNameCommand,
  createSetNodesTextCommand,
  createSetNodesVisibleCommand,
  createStepNodeLayersCommand,
  createTransformNodesCommand,
  auditMotionProjectForAgent,
  createUpdateCanvasSettingsCommand,
  findMotionRulesForAgent,
  inspectNodeMotionForAgent,
  listMotionFieldsForAgent,
  listMotionTemplatesForAgent,
  prepareMotionBatchApplyForAgent,
  prepareMotionPresetApplyForAgent,
  prepareMotionPresetSaveForAgent,
  prepareMotionRotationSetForAgent,
  prepareMotionRuleDeleteForAgent,
  prepareMotionScenarioSaveForAgent,
  prepareMotionSequenceApplyForAgent,
  prepareMotionStyleUpsertForAgent,
  previewMotionBatchForAgent,
  previewMotionScenarioForAgent,
  projectConnectionPortPose,
  selectClipboardSubgraph,
  type DataDeviceRealtimeItem,
  type DocumentCommand,
  type DocumentCommandExecutionResult,
  type DeepReadonly,
  type EditorDocument,
  type MaterialItem,
  type MotionAgentMutationError,
  type MotionAuditInput,
  type MotionBatchApplyInput,
  type MotionBatchPreviewInput,
  type MotionMetrics,
  type MotionPresetApplyInputSource,
  type MotionReport,
  type MotionScenarioPlanInput,
  type MotionScenarioSaveInput,
  type MotionSequenceApplyInput,
  type MotionSources,
  type ReadingDiagnostic,
  type RotationRule,
  type StyleRule,
} from "@ek-aiot/2d-editor-core";

import type { EditorController } from "../controller/editorController";

export type { AgentHighlightCandidate, AgentHighlightRequest };

function detachMaterial(material: DeepReadonly<MaterialItem>): MaterialItem {
  return cloneMaterialItem(material);
}

export interface ReactEditorToolHighlightPort {
  show(request: AgentHighlightRequest): void;
  clear(): void;
}

export interface ReactEditorToolMotionSource {
  inspectMotion?: (nodeId: string) => MotionReport | undefined;
  getMotionMetrics?: () => MotionMetrics | undefined;
  getReadings?: () => readonly ReadingDiagnostic[];
  getCanRead?: () => MotionSources["canRead"];
  lookupDevice?: (connectionId: string, deviceId: string) => DataDeviceRealtimeItem | null;
  getDeviceName?: (connectionId: string, deviceId: string) => string | undefined;
}

export interface CreateReactEditorToolPortOptions {
  controller: EditorController;
  highlight: ReactEditorToolHighlightPort;
  motion?: ReactEditorToolMotionSource;
  canWrite?: () => boolean;
}

export type ReactEditorToolExecutor = AgentClientToolPort<EditorDocument>;

function normalizeCommandResult(result: DocumentCommandExecutionResult): EditorToolCommandResult {
  if (result.status === "failed") {
    return {
      status: "failed",
      reason: result.reason,
      message: result.message,
      ...(result.domainError === undefined
        ? {}
        : {
            domainError: {
              code: result.domainError.code,
              message: result.domainError.message,
              details: structuredClone(result.domainError.details),
            },
          }),
    };
  }
  if (result.status === "no-op") return { status: "no-op" };
  const rawOutput = result.output;
  if (!rawOutput || typeof rawOutput !== "object" || Array.isArray(rawOutput)) {
    return { status: "changed" };
  }
  const output = {
    ...("nodeId" in rawOutput && typeof rawOutput.nodeId === "string"
      ? { nodeId: rawOutput.nodeId }
      : {}),
    ...("pipeId" in rawOutput && typeof rawOutput.pipeId === "string"
      ? { pipeId: rawOutput.pipeId }
      : {}),
    ...("nodeIds" in rawOutput &&
    Array.isArray(rawOutput.nodeIds) &&
    rawOutput.nodeIds.every((id) => typeof id === "string")
      ? { nodeIds: rawOutput.nodeIds }
      : {}),
    ...("fittingNodeId" in rawOutput && typeof rawOutput.fittingNodeId === "string"
      ? { fittingNodeId: rawOutput.fittingNodeId }
      : {}),
    ...("connectionIds" in rawOutput &&
    Array.isArray(rawOutput.connectionIds) &&
    rawOutput.connectionIds.every((id) => typeof id === "string")
      ? { connectionIds: rawOutput.connectionIds }
      : {}),
    ...("routeNodeIds" in rawOutput &&
    Array.isArray(rawOutput.routeNodeIds) &&
    rawOutput.routeNodeIds.every((id) => typeof id === "string")
      ? { routeNodeIds: rawOutput.routeNodeIds }
      : {}),
    ...("affectedNodeIds" in rawOutput &&
    Array.isArray(rawOutput.affectedNodeIds) &&
    rawOutput.affectedNodeIds.every((id) => typeof id === "string")
      ? { affectedNodeIds: rawOutput.affectedNodeIds }
      : {}),
    ...("affectedConnectionIds" in rawOutput &&
    Array.isArray(rawOutput.affectedConnectionIds) &&
    rawOutput.affectedConnectionIds.every((id) => typeof id === "string")
      ? { affectedConnectionIds: rawOutput.affectedConnectionIds }
      : {}),
    ...("affectedRouteNodeIds" in rawOutput &&
    Array.isArray(rawOutput.affectedRouteNodeIds) &&
    rawOutput.affectedRouteNodeIds.every((id) => typeof id === "string")
      ? { affectedRouteNodeIds: rawOutput.affectedRouteNodeIds }
      : {}),
  };
  return Object.keys(output).length > 0 ? { status: "changed", output } : { status: "changed" };
}

function historyOptions(batchId: string) {
  return { history: { batchId, source: "agent" as const } };
}

type PreparedMotionCommand<TOutput> =
  | { ok: true; noop?: true; command?: DocumentCommand; output: TOutput }
  | { ok: false; error: MotionAgentMutationError };

function executePreparedMotionCommand<
  TKey extends
    | "motion"
    | "motionPresetSave"
    | "motionBatchApply"
    | "motionSequenceApply"
    | "motionScenarioSave",
>(
  controller: EditorController,
  options: ReturnType<typeof historyOptions>,
  outputKey: TKey,
  prepared: PreparedMotionCommand<
    NonNullable<Extract<EditorToolCommandResult, { status: "changed" }>["output"]>[TKey]
  >,
): EditorToolCommandResult {
  if (!prepared.ok) {
    return {
      status: "failed",
      reason: prepared.error.code,
      message: prepared.error.message,
      domainError: {
        code: prepared.error.code,
        message: prepared.error.message,
        details: structuredClone(prepared.error.details),
      },
    };
  }
  if (prepared.noop || !prepared.command) return { status: "no-op" };
  const result = normalizeCommandResult(controller.actions.execute(prepared.command, options));
  if (result.status === "no-op") {
    return {
      status: "no-op",
      output: { [outputKey]: structuredClone(prepared.output) },
    };
  }
  if (result.status !== "changed") return result;
  return {
    status: "changed",
    output: { ...result.output, [outputKey]: structuredClone(prepared.output) },
  };
}

function executeControllerCommand(
  controller: EditorController,
  command: EditorToolCommand,
  motion?: ReactEditorToolMotionSource,
): EditorToolCommandResult {
  if (command.kind === "selection.set") {
    return {
      status: controller.actions.setSelectedNodeIds(command.targetIds) ? "changed" : "no-op",
    };
  }

  const options = historyOptions(command.batchId);
  const motionMutationContext = () => {
    const snapshot = controller.getSnapshot();
    return {
      document: snapshot.document,
      materials: snapshot.materials,
      lookupDevice: motion?.lookupDevice,
    };
  };
  if (command.kind === "motion.preset.save") {
    return executePreparedMotionCommand(
      controller,
      options,
      "motionPresetSave",
      prepareMotionPresetSaveForAgent(motionMutationContext(), {
        sourceNodeId: command.sourceNodeId,
        name: command.name,
        kind: command.entryKind,
      }),
    );
  }
  if (command.kind === "motion.batch.apply") {
    return executePreparedMotionCommand(
      controller,
      options,
      "motionBatchApply",
      prepareMotionBatchApplyForAgent(motionMutationContext(), {
        source: command.source as MotionBatchApplyInput["source"],
        targetIds: command.targetIds,
        ...(command.mode === undefined ? {} : { mode: command.mode }),
        ...(command.merge === undefined ? {} : { merge: command.merge }),
        ...(command.fieldMapping === undefined ? {} : { fieldMapping: command.fieldMapping }),
        ...(command.skippedSubscribers === undefined
          ? {}
          : { skippedSubscribers: command.skippedSubscribers }),
      }),
    );
  }
  if (command.kind === "motion.sequence.apply") {
    return executePreparedMotionCommand(
      controller,
      options,
      "motionSequenceApply",
      prepareMotionSequenceApplyForAgent(motionMutationContext(), {
        steps: command.steps as MotionSequenceApplyInput["steps"],
        ...(command.clearTargetIds === undefined ? {} : { clearTargetIds: command.clearTargetIds }),
      }),
    );
  }
  if (command.kind === "motion.scenario.save") {
    return executePreparedMotionCommand(
      controller,
      options,
      "motionScenarioSave",
      prepareMotionScenarioSaveForAgent(motionMutationContext(), {
        name: command.name,
        frames: command.frames as MotionScenarioSaveInput["frames"],
        ...(command.overwriteExisting === undefined
          ? {}
          : { overwriteExisting: command.overwriteExisting }),
      }),
    );
  }
  if (
    command.kind === "motion.rotation.set" ||
    command.kind === "motion.style.upsert" ||
    command.kind === "motion.preset.apply" ||
    command.kind === "motion.rule.delete"
  ) {
    const context = motionMutationContext();
    const prepared =
      command.kind === "motion.rotation.set"
        ? prepareMotionRotationSetForAgent(context, {
            targetId: command.targetId,
            operation: command.operation,
            rule: command.rule as Partial<RotationRule>,
            ...(command.clearFields === undefined ? {} : { clearFields: command.clearFields }),
          })
        : command.kind === "motion.style.upsert"
          ? prepareMotionStyleUpsertForAgent(context, {
              targetId: command.targetId,
              rule: command.rule as StyleRule,
            })
          : command.kind === "motion.preset.apply"
            ? prepareMotionPresetApplyForAgent(context, {
                targetId: command.targetId,
                source: command.source as MotionPresetApplyInputSource,
              })
            : prepareMotionRuleDeleteForAgent(context, {
                targetId: command.targetId,
                ruleKind: command.ruleKind,
                ...(command.ruleId === undefined ? {} : { ruleId: command.ruleId }),
              });
    return executePreparedMotionCommand(controller, options, "motion", prepared);
  }
  if (command.kind === "nodes.create") {
    const material = controller
      .getSnapshot()
      .materials.find((candidate) => candidate.type === command.materialType);
    if (!material) {
      return {
        status: "failed",
        reason: "invalid-command",
        message: "Material was not found",
      };
    }
    return normalizeCommandResult(
      controller.actions.execute(
        createAddNodeFromMaterialCommand({
          material: detachMaterial(material),
          dropWorld: { ...command.worldPosition },
          ...(command.initialText === undefined ? {} : { textMultiFallback: command.initialText }),
        }),
        options,
      ),
    );
  }
  if (command.kind === "pipes.create") {
    return normalizeCommandResult(
      controller.actions.execute(
        createAddPipeCommand({
          points: command.points.map((point) => ({ ...point })),
          ...(command.name === undefined ? {} : { name: command.name }),
        }),
        options,
      ),
    );
  }
  if (command.kind === "connections.create") {
    return normalizeCommandResult(
      controller.actions.execute(
        createTopologyConnectionCommand({
          source: { ...command.source },
          target: { ...command.target },
          ...(command.routeMode === undefined ? {} : { routeMode: command.routeMode }),
          ...(command.waypoints === undefined
            ? {}
            : {
                waypoints: command.waypoints.map((waypoint) => ({
                  id: waypoint.id,
                  position: { ...waypoint.position },
                })),
              }),
        }),
        options,
      ),
    );
  }
  if (command.kind === "connections.create_branch") {
    const material = controller
      .getSnapshot()
      .materials.find((candidate) => candidate.type === command.fittingMaterialType);
    if (!material) {
      return {
        status: "failed",
        reason: "invalid-command",
        message: "Fitting material was not found",
        domainError: {
          code: "fitting_material_not_found",
          message: "Fitting material was not found",
          details: { fittingMaterialType: command.fittingMaterialType },
        },
      };
    }
    return normalizeCommandResult(
      controller.actions.execute(
        createTopologyBranchCommand({
          fittingMaterial: detachMaterial(material),
          dropWorld: { ...command.worldPosition },
          connections: command.connections.map((connection) => ({
            source: { ...connection.source },
            target: { ...connection.target },
            ...(connection.routeMode === undefined ? {} : { routeMode: connection.routeMode }),
            ...(connection.waypoints === undefined
              ? {}
              : {
                  waypoints: connection.waypoints.map((waypoint) => ({
                    id: waypoint.id,
                    position: { ...waypoint.position },
                  })),
                }),
          })),
        }),
        options,
      ),
    );
  }
  if (command.kind === "connections.reroute") {
    return normalizeCommandResult(
      controller.actions.execute(
        createRerouteConnectionCommand({
          connectionId: command.connectionId,
          ...(command.routeMode === undefined ? {} : { routeMode: command.routeMode }),
          ...(command.waypoints === undefined
            ? {}
            : {
                waypoints: command.waypoints.map((waypoint) => ({
                  id: waypoint.id,
                  position: { ...waypoint.position },
                })),
              }),
        }),
        options,
      ),
    );
  }
  if (command.kind === "connections.reconnect") {
    return normalizeCommandResult(
      controller.actions.execute(
        createReconnectTopologyConnectionCommand({
          connectionId: command.connectionId,
          endpoint: command.endpoint,
          replacement: { ...command.replacement },
          ...(command.routeMode === undefined ? {} : { routeMode: command.routeMode }),
          ...(command.waypoints === undefined
            ? {}
            : {
                waypoints: command.waypoints.map((waypoint) => ({
                  id: waypoint.id,
                  position: { ...waypoint.position },
                })),
              }),
        }),
        options,
      ),
    );
  }
  if (command.kind === "connections.promote") {
    return normalizeCommandResult(
      controller.actions.execute(
        createPromoteVisualConnectionCommand({
          visualPipeNodeId: command.visualPipeNodeId,
          source: { ...command.source },
          target: { ...command.target },
          ...(command.routeMode === undefined ? {} : { routeMode: command.routeMode }),
          ...(command.waypoints === undefined
            ? {}
            : {
                waypoints: command.waypoints.map((waypoint) => ({
                  id: waypoint.id,
                  position: { ...waypoint.position },
                })),
              }),
        }),
        options,
      ),
    );
  }
  if (command.kind === "nodes.duplicate") {
    const source = selectClipboardSubgraph(controller.getSnapshot().document, command.targetIds);
    return normalizeCommandResult(
      controller.actions.execute(createPasteNodesCommand({ ...source, pasteCount: 0 }), options),
    );
  }
  if (command.kind === "nodes.delete") {
    return normalizeCommandResult(
      controller.actions.execute(
        createDeleteNodesCommand({ targetIds: command.targetIds }),
        options,
      ),
    );
  }
  if (command.kind === "nodes.move") {
    return normalizeCommandResult(
      controller.actions.execute(
        createMoveNodesCommand(
          command.patches.map(({ id, patch }) => ({ id, patch: { ...patch } })),
        ),
        options,
      ),
    );
  }
  if (command.kind === "nodes.transform") {
    return normalizeCommandResult(
      controller.actions.execute(
        createTransformNodesCommand(
          command.patches.map(({ id, patch }) => ({ id, patch: { ...patch } })),
        ),
        options,
      ),
    );
  }
  if (command.kind === "nodes.reorder") {
    const layerCommand =
      command.order === "front" || command.order === "back"
        ? createReorderNodeLayersCommand({
            targetIds: command.targetIds,
            kind: command.order,
          })
        : createStepNodeLayersCommand({
            targetIds: command.targetIds,
            kind: command.order,
          });
    return normalizeCommandResult(controller.actions.execute(layerCommand, options));
  }
  if (command.kind === "nodes.align") {
    return normalizeCommandResult(
      controller.actions.execute(
        createAlignNodesCommand({
          targetIds: command.targetIds,
          kind: command.alignment,
        }),
        options,
      ),
    );
  }
  if (command.kind === "nodes.distribute") {
    return normalizeCommandResult(
      controller.actions.execute(
        createDistributeNodesCommand({
          targetIds: command.targetIds,
          kind: command.distribution,
        }),
        options,
      ),
    );
  }
  if (command.kind === "nodes.set_name") {
    return normalizeCommandResult(
      controller.actions.execute(
        createSetNodesNameCommand(command.targetIds, command.name),
        options,
      ),
    );
  }
  if (command.kind === "nodes.set_text") {
    return normalizeCommandResult(
      controller.actions.execute(
        createSetNodesTextCommand(command.targetIds, command.text),
        options,
      ),
    );
  }
  if (command.kind === "nodes.set_appearance") {
    return normalizeCommandResult(
      controller.actions.execute(
        createPatchNodesAppearanceCommand(
          command.targetIds.map((id) => ({ id, patch: { ...command.appearance } })),
        ),
        options,
      ),
    );
  }
  if (command.kind === "nodes.set_visibility") {
    return normalizeCommandResult(
      controller.actions.execute(
        command.targetIds.length === 1
          ? createSetNodeVisibleCommand(command.targetIds[0] as string, command.visible)
          : createSetNodesVisibleCommand(command.targetIds, command.visible),
        options,
      ),
    );
  }
  if (command.kind === "canvas.update_settings") {
    return normalizeCommandResult(
      controller.actions.execute(
        createUpdateCanvasSettingsCommand(structuredClone(command.settings)),
        options,
      ),
    );
  }
  if (command.kind === "history.undo") {
    return normalizeCommandResult(controller.actions.undoResolved(command.target));
  }
  if (command.kind === "history.redo") {
    return normalizeCommandResult(controller.actions.redoResolved(command.target));
  }
  throw new Error("Unsupported editor tool command");
}

export function createReactEditorToolPort(
  options: CreateReactEditorToolPortOptions,
): EditorToolPort<EditorDocument> {
  const motionContext = () => {
    const snapshot = options.controller.getSnapshot();
    return {
      document: snapshot.document,
      materials: snapshot.materials,
      inspectMotion: options.motion?.inspectMotion,
      getMotionMetrics: options.motion?.getMotionMetrics,
      readings: options.motion?.getReadings?.(),
      canRead: options.motion?.getCanRead?.(),
      lookupDevice: options.motion?.lookupDevice,
      getDeviceName: options.motion?.getDeviceName,
    };
  };
  return {
    getSnapshot: () => {
      const snapshot = options.controller.getSnapshot();
      const history = options.controller.actions.getResolvedHistoryTargets();
      const document = snapshot.document;
      const nodesById = new Map(document.nodes.map((node) => [node.id, node]));
      return {
        documentRevision: snapshot.documentRevision,
        snapshotRevision: snapshot.revision,
        nodes: document.nodes.map(({ connectionPorts, ...node }) => ({
          ...node,
          ...(connectionPorts === undefined
            ? {}
            : {
                connectionPorts: connectionPorts.map((port) =>
                  createEditorToolConnectionPortObservation({
                    nodeId: node.id,
                    port,
                    worldPose: projectConnectionPortPose(port, node.visual),
                    topologicalConnections: document.topologicalConnections,
                  }),
                ),
              }),
        })),
        topologicalConnections: document.topologicalConnections.flatMap((connection) => {
          const routeNode = nodesById.get(connection.routeNodeId);
          const geometry = routeNode?.geometryData;
          if (!routeNode || geometry?.kind !== "connection_route") return [];
          return [
            createEditorToolTopologicalConnectionObservation({
              connection,
              route: { visual: routeNode.visual, geometry },
            }),
          ];
        }),
        selectedNodeIds: snapshot.selectedNodeIds,
        materials: snapshot.materials,
        canvas: createEditorToolCanvasSettingsObservation(document.canvas),
        snapping: { enabled: snapshot.session.snapping.enabled },
        history: {
          canUndo: snapshot.capabilities.canUndo,
          canRedo: snapshot.capabilities.canRedo,
          undoTarget: history.undoTarget,
          redoTarget: history.redoTarget,
        },
      };
    },
    canWrite: () => options.canWrite?.() ?? true,
    motion: {
      inspectNode: (nodeId) => inspectNodeMotionForAgent(motionContext(), nodeId),
      findRules: (query) => findMotionRulesForAgent(motionContext(), query),
      listFields: (input) => listMotionFieldsForAgent(motionContext(), input),
      listTemplates: (filter) => listMotionTemplatesForAgent(motionContext(), filter),
      previewBatch: (input) =>
        previewMotionBatchForAgent(motionContext(), input as MotionBatchPreviewInput),
      previewScenario: (input) =>
        previewMotionScenarioForAgent(motionContext(), input as MotionScenarioPlanInput),
      audit: (input) => auditMotionProjectForAgent(motionContext(), input as MotionAuditInput),
    },
    executeCommand: (command) => {
      if (command.kind !== "selection.set" && !(options.canWrite?.() ?? true)) {
        return {
          status: "failed",
          reason: "read_only_mode",
          message: "Write operations are disabled in read-only or non-edit mode.",
          domainError: {
            code: "read_only_mode",
            message: "Write operations are disabled in read-only or non-edit mode.",
            details: {},
          },
        };
      }
      return executeControllerCommand(options.controller, command, options.motion);
    },
    breakHistoryMerge: () => options.controller.actions.breakMerge(),
    exportDocument: () => options.controller.exportDocument(),
    restoreDocument: (document) =>
      (options.canWrite?.() ?? true) &&
      options.controller.resetDocument(document, {
        lifecycleType: "reset",
        reason: "Agent document commit failed",
      }).status === "applied",
    rollbackLatestBatchEntry: (batchId) =>
      (options.canWrite?.() ?? true) &&
      options.controller.actions.rollbackLatestBatchEntry(batchId).status === "changed",
    canUndoBatch: (batchId) =>
      (options.canWrite?.() ?? true) && options.controller.actions.canUndoBatch(batchId),
    undoBatch: (batchId) =>
      (options.canWrite?.() ?? true) &&
      options.controller.actions.undoBatch(batchId).status === "changed",
    showHighlights: (request) => options.highlight.show(request),
    clearHighlights: () => options.highlight.clear(),
  };
}
