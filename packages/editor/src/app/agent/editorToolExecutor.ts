import {
  createEditorToolCanvasSettingsObservation,
  createEditorToolConnectionPortObservation,
  createEditorToolTopologicalConnectionObservation,
  createEditorToolExecutor as createSharedEditorToolExecutor,
  type AgentClientToolPort,
  type AgentHighlightCandidate,
  type AgentHighlightRequest,
  type EditorToolCommand,
  type EditorToolCommandResult,
  type EditorToolExecutorPort,
  type EditorToolPort,
} from "@ek-aiot/2d-editor-agent";
import {
  auditMotionProjectForAgent,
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
  type DataDeviceRealtimeItem,
  type DocumentCommand,
  type DocumentCommandExecutionResult,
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

import type { EditorStore } from "../../stores/editor.store";
import type { EditorDocument } from "../../types/schema";

export type { AgentHighlightCandidate, AgentHighlightRequest };

export interface AgentHighlightPort {
  show(request: AgentHighlightRequest): void;
  clear(): void;
}

type VueEditorToolStore = Pick<
  EditorStore,
  | "document"
  | "documentRevision"
  | "revision"
  | "materials"
  | "snapping"
  | "selectedNodeIds"
  | "canUndo"
  | "canRedo"
  | "setSelectedNodeIds"
  | "addNodeFromMaterial"
  | "addPipeFromWorldPoints"
  | "createTopologyConnection"
  | "createTopologyBranch"
  | "promoteVisualConnection"
  | "reconnectTopologyConnection"
  | "rerouteConnection"
  | "duplicateNodes"
  | "deleteNodes"
  | "moveNodes"
  | "transformNodes"
  | "reorderNodes"
  | "alignNodes"
  | "distributeNodes"
  | "setNodesName"
  | "setNodesText"
  | "setNodesAppearance"
  | "setNodesVisibility"
  | "updateCanvasSettings"
  | "executeMotionCommand"
  | "getResolvedHistoryTargets"
  | "undoResolved"
  | "redoResolved"
  | "canUndoBatch"
  | "undoBatch"
  | "rollbackLatestBatchEntry"
  | "breakHistoryMerge"
  | "exportDocument"
  | "resetDocument"
>;

export type EditorToolExecutor = AgentClientToolPort<EditorDocument>;

export interface VueEditorToolMotionSource {
  inspectMotion?: (nodeId: string) => MotionReport | undefined;
  getMotionMetrics?: () => MotionMetrics | undefined;
  getReadings?: () => readonly ReadingDiagnostic[];
  getCanRead?: () => MotionSources["canRead"];
  lookupDevice?: (connectionId: string, deviceId: string) => DataDeviceRealtimeItem | null;
  getDeviceName?: (connectionId: string, deviceId: string) => string | undefined;
}

export interface CreateEditorToolPortOptions {
  store: VueEditorToolStore;
  highlight: AgentHighlightPort;
  motion?: VueEditorToolMotionSource;
  canWrite?: () => boolean;
}

export type CreateEditorToolExecutorOptions = CreateEditorToolPortOptions;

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

function historyMetadata(batchId: string) {
  return { batchId, source: "agent" as const };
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
  store: VueEditorToolStore,
  batchId: string,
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
  const result = normalizeCommandResult(
    store.executeMotionCommand(prepared.command, { history: historyMetadata(batchId) }),
  );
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

function executeStoreCommand(
  store: VueEditorToolStore,
  command: EditorToolCommand,
  motion?: VueEditorToolMotionSource,
): EditorToolCommandResult {
  if (command.kind === "selection.set") {
    return { status: store.setSelectedNodeIds(command.targetIds) ? "changed" : "no-op" };
  }
  const history = historyMetadata(command.batchId);
  const motionMutationContext = () => ({
    document: store.document,
    materials: store.materials,
    lookupDevice: motion?.lookupDevice,
  });
  if (command.kind === "motion.preset.save") {
    return executePreparedMotionCommand(
      store,
      command.batchId,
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
      store,
      command.batchId,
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
      store,
      command.batchId,
      "motionSequenceApply",
      prepareMotionSequenceApplyForAgent(motionMutationContext(), {
        steps: command.steps as MotionSequenceApplyInput["steps"],
        ...(command.clearTargetIds === undefined ? {} : { clearTargetIds: command.clearTargetIds }),
      }),
    );
  }
  if (command.kind === "motion.scenario.save") {
    return executePreparedMotionCommand(
      store,
      command.batchId,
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
    return executePreparedMotionCommand(store, command.batchId, "motion", prepared);
  }
  if (command.kind === "nodes.create") {
    return normalizeCommandResult(
      store.addNodeFromMaterial({
        materialType: command.materialType,
        dropWorld: { ...command.worldPosition },
        textMultiFallback: command.initialText,
        history,
      }),
    );
  }
  if (command.kind === "pipes.create") {
    return normalizeCommandResult(
      store.addPipeFromWorldPoints({
        points: command.points.map((point) => ({ ...point })),
        name: command.name,
        history,
      }),
    );
  }
  if (command.kind === "connections.create") {
    return normalizeCommandResult(
      store.createTopologyConnection({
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
        history,
      }),
    );
  }
  if (command.kind === "connections.create_branch") {
    return normalizeCommandResult(
      store.createTopologyBranch({
        fittingMaterialType: command.fittingMaterialType,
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
        history,
      }),
    );
  }
  if (command.kind === "connections.reroute") {
    return normalizeCommandResult(
      store.rerouteConnection({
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
        history,
      }),
    );
  }
  if (command.kind === "connections.reconnect") {
    return normalizeCommandResult(
      store.reconnectTopologyConnection({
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
        history,
      }),
    );
  }
  if (command.kind === "connections.promote") {
    return normalizeCommandResult(
      store.promoteVisualConnection({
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
        history,
      }),
    );
  }
  if (command.kind === "nodes.duplicate") {
    return normalizeCommandResult(store.duplicateNodes({ targetIds: command.targetIds, history }));
  }
  if (command.kind === "nodes.delete") {
    return normalizeCommandResult(store.deleteNodes({ targetIds: command.targetIds, history }));
  }
  if (command.kind === "nodes.move") {
    return normalizeCommandResult(
      store.moveNodes(
        command.patches.map(({ id, patch }) => ({ id, patch: { ...patch } })),
        history,
      ),
    );
  }
  if (command.kind === "nodes.transform") {
    return normalizeCommandResult(
      store.transformNodes(
        command.patches.map(({ id, patch }) => ({ id, patch: { ...patch } })),
        history,
      ),
    );
  }
  if (command.kind === "nodes.reorder") {
    return normalizeCommandResult(
      store.reorderNodes({ targetIds: command.targetIds, kind: command.order, history }),
    );
  }
  if (command.kind === "nodes.align") {
    return normalizeCommandResult(
      store.alignNodes({ targetIds: command.targetIds, kind: command.alignment, history }),
    );
  }
  if (command.kind === "nodes.distribute") {
    return normalizeCommandResult(
      store.distributeNodes({ targetIds: command.targetIds, kind: command.distribution, history }),
    );
  }
  if (command.kind === "nodes.set_name") {
    return normalizeCommandResult(
      store.setNodesName({ targetIds: command.targetIds, name: command.name, history }),
    );
  }
  if (command.kind === "nodes.set_text") {
    return normalizeCommandResult(
      store.setNodesText({ targetIds: command.targetIds, text: command.text, history }),
    );
  }
  if (command.kind === "nodes.set_appearance") {
    return normalizeCommandResult(
      store.setNodesAppearance({
        targetIds: command.targetIds,
        appearance: { ...command.appearance },
        history,
      }),
    );
  }
  if (command.kind === "nodes.set_visibility") {
    return normalizeCommandResult(
      store.setNodesVisibility({
        targetIds: command.targetIds,
        visible: command.visible,
        history,
      }),
    );
  }
  if (command.kind === "canvas.update_settings") {
    return normalizeCommandResult(
      store.updateCanvasSettings({ settings: structuredClone(command.settings), history }),
    );
  }
  if (command.kind === "history.undo") {
    return normalizeCommandResult(store.undoResolved(command.target));
  }
  if (command.kind === "history.redo") {
    return normalizeCommandResult(store.redoResolved(command.target));
  }
  throw new Error("Unsupported editor tool command");
}

export function createVueEditorToolPort(
  options: CreateEditorToolPortOptions,
): EditorToolPort<EditorDocument> {
  const motionContext = () => ({
    document: options.store.document,
    materials: options.store.materials,
    inspectMotion: options.motion?.inspectMotion,
    getMotionMetrics: options.motion?.getMotionMetrics,
    readings: options.motion?.getReadings?.(),
    canRead: options.motion?.getCanRead?.(),
    lookupDevice: options.motion?.lookupDevice,
    getDeviceName: options.motion?.getDeviceName,
  });
  return {
    getSnapshot: () => {
      const history = options.store.getResolvedHistoryTargets();
      const document = options.store.document;
      const nodesById = new Map(document.nodes.map((node) => [node.id, node]));
      return {
        documentRevision: options.store.documentRevision,
        snapshotRevision: options.store.revision,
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
        selectedNodeIds: options.store.selectedNodeIds,
        materials: options.store.materials,
        canvas: createEditorToolCanvasSettingsObservation(document.canvas),
        snapping: { enabled: options.store.snapping.enabled },
        history: {
          canUndo: options.store.canUndo,
          canRedo: options.store.canRedo,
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
      return executeStoreCommand(options.store, command, options.motion);
    },
    breakHistoryMerge: () => options.store.breakHistoryMerge(),
    exportDocument: () => options.store.exportDocument(),
    restoreDocument: (document) =>
      (options.canWrite?.() ?? true) &&
      options.store.resetDocument(document, "Agent document commit failed").status === "applied",
    rollbackLatestBatchEntry: (batchId) =>
      (options.canWrite?.() ?? true) &&
      options.store.rollbackLatestBatchEntry(batchId).status === "changed",
    canUndoBatch: (batchId) =>
      (options.canWrite?.() ?? true) && options.store.canUndoBatch(batchId),
    undoBatch: (batchId) =>
      (options.canWrite?.() ?? true) && options.store.undoBatch(batchId).status === "changed",
    showHighlights: (request) => options.highlight.show(request),
    clearHighlights: () => options.highlight.clear(),
  };
}

export function createEditorToolExecutor(
  options: CreateEditorToolExecutorOptions,
): EditorToolExecutorPort<EditorDocument> {
  return createSharedEditorToolExecutor({ port: createVueEditorToolPort(options) });
}
