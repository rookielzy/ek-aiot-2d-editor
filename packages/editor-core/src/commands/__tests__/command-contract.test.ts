import { describe, expect, it } from "vitest";

import * as packageRoot from "../../index";
import { EditorSchemaVersion, RuntimeVisualRuleTarget } from "../../types/schema";
import type { EditorDocument } from "../../types/schema";
import {
  isIssuedDocumentCommand,
  issueDocumentCommand,
  resolveIssuedDocumentCommand,
} from "../commandIssuer";
import type {
  InternalDocumentCommandExecutor,
  InternalDocumentCommandOutcome,
} from "../commandIssuer";
import * as commandApi from "../index";
import type {
  CommandManagerDocumentChangeListener,
  CommandManagerLifecycleResult,
  CommandManagerListenerError,
  CommandManagerListenerErrorObserver,
  CommandManagerNavigationResult,
  CommandManagerOptions,
  CommandManagerResetOptions,
  CommandManagerSnapshot,
  CommandManagerSnapshotListener,
  DocumentChangeEvent,
  DocumentCommand,
  DocumentCommandExecutionResult,
  DocumentCommandSelectionHint,
  JsonValue,
  ReadonlyEditorDocument,
} from "../index";
import { CommandManager } from "../index";
import {
  CONTENT_COMMAND_FACTORY_NAMES,
  buildContentBinding,
  buildContentDataset,
  buildContentMaterial,
  buildContentReplacementDocument,
  buildContentRule,
} from "./content-command.fixtures";
import {
  buildSpatialClipboardNodes,
  buildSpatialDocument,
  buildSpatialMaterials,
  SPATIAL_COMMAND_FACTORY_NAMES,
} from "./spatial-command.fixtures";
import { expectAllReachableContainersFrozen } from "./testAssertions";
// @ts-expect-error internal executor is not exported from the command public barrel
import type { InternalDocumentCommandExecutor as LeakedCommandExecutor } from "../index";
// @ts-expect-error internal outcome is not exported from the command public barrel
import type { InternalDocumentCommandOutcome as LeakedCommandOutcome } from "../index";
// @ts-expect-error resolved commands are not exported from the command public barrel
import type { ResolvedDocumentCommand as LeakedResolvedCommand } from "../index";
// @ts-expect-error internal history ledger is not exported from the command public barrel
import type { CommandHistoryLedger as LeakedHistoryLedger } from "../index";
// @ts-expect-error internal history entries are not exported from the command public barrel
import type { CommandHistoryEntry as LeakedHistoryEntry } from "../index";
// @ts-expect-error issuer metadata is not exported from the command public barrel
import type { DocumentCommandMetadata as LeakedCommandMetadata } from "../index";
// @ts-expect-error mutable document aliases are not exported from the command public barrel
import type { MutableEditorDocument as LeakedMutableDocument } from "../index";
// @ts-expect-error private dispatch contracts are not exported from the command public barrel
import type { CommandManagerDispatch as LeakedManagerDispatch } from "../index";
// @ts-expect-error CommandManager remains commands-layer-only until the parent-plan cutover
import type { CommandManager as RootLeakedCommandManager } from "../../index";
// @ts-expect-error internal executor is not exported from the package root
import type { InternalDocumentCommandExecutor as RootLeakedCommandExecutor } from "../../index";
// @ts-expect-error internal outcome is not exported from the package root
import type { InternalDocumentCommandOutcome as RootLeakedCommandOutcome } from "../../index";
// @ts-expect-error resolved commands are not exported from the package root
import type { ResolvedDocumentCommand as RootLeakedResolvedCommand } from "../../index";
// @ts-expect-error internal history ledger is not exported from the package root
import type { CommandHistoryLedger as RootLeakedHistoryLedger } from "../../index";
// @ts-expect-error internal history entries are not exported from the package root
import type { CommandHistoryEntry as RootLeakedHistoryEntry } from "../../index";
// @ts-expect-error canvas command factories stay commands-layer-only until parent U5
import type { createSetGridSizeCommand as RootLeakedCanvasFactory } from "../../index";
// @ts-expect-error content command support is package-private
import type { CommandIdentityFactory as LeakedIdentityFactory } from "../index";
// @ts-expect-error canvas command intents and primitives are package-private
import type { CanvasCommandIntent as LeakedCanvasCommandIntent } from "../index";
// @ts-expect-error content command allocators are package-private
import type { allocateCommandIdentity as LeakedIdentityAllocator } from "../index";
// @ts-expect-error issuer functions are package-private
import type { issueDocumentCommand as LeakedCommandIssuer } from "../index";
// @ts-expect-error issuer resolvers are package-private
import type { resolveIssuedDocumentCommand as LeakedCommandResolver } from "../index";
// @ts-expect-error node command intents are package-private
import type { AddNodeFromMaterialIntent as LeakedNodeIntent } from "../index";
// @ts-expect-error binding default builders are package-private
import type { createDefaultDataBindingWithIdentity as LeakedBindingBuilder } from "../index";
// @ts-expect-error rule default builders are package-private
import type { createDefaultVisualRuleWithIdentity as LeakedRuleBuilder } from "../index";
// @ts-expect-error dataset default builders are package-private
import type { createDefaultRuntimeHttpDatasetWithIdentity as LeakedDatasetBuilder } from "../index";
// @ts-expect-error dataset duplicate intents are package-private
import type { RuntimeDatasetDuplicateIntent as LeakedDatasetDuplicateIntent } from "../index";
// @ts-expect-error document assignment targets are package-private
import type { DocumentReplacementTarget as LeakedDocumentReplacementTarget } from "../index";
// @ts-expect-error document replacement primitives are package-private
import type { assignDocumentReplacement as LeakedDocumentReplacementPrimitive } from "../index";
// @ts-expect-error legacy checkpoints are not available from the commands layer
import type { captureHistoryCheckpoint as LeakedLegacyCheckpoint } from "../index";
// @ts-expect-error canonical spatial targets are package-private
import type { canonicalizeCommandTargetIds as LeakedTargetCanonicalizer } from "../index";
// @ts-expect-error spatial merge-key encoding is package-private
import type { encodeCanonicalTargetKey as LeakedTargetKeyEncoder } from "../index";
// @ts-expect-error visual patch projectors are package-private
import type { projectVisualPatches as LeakedVisualProjector } from "../index";
// @ts-expect-error geometry resolvers are package-private
import type { resolveNodesWithAlignment as LeakedGeometryResolver } from "../index";
// @ts-expect-error material decisions are package-private
import type { projectKeepRatioDecisions as LeakedMaterialProjector } from "../index";
// @ts-expect-error layer projectors are package-private
import type { projectLayerPatches as LeakedLayerProjector } from "../index";
// @ts-expect-error layer resolvers are package-private
import type { resolveNodesWithLayerReorder as LeakedLayerResolver } from "../index";
// @ts-expect-error projected pipe geometry is an internal intent shape
import type { ProjectedPipeGeometry as LeakedPipeGeometry } from "../index";
// @ts-expect-error pipe field operations are an internal intent shape
import type { PipeStyleOperation as LeakedPipeStyleOperation } from "../index";
// @ts-expect-error pipe projectors are package-private
import type { normalizePipeWorldPoints as LeakedPipeProjector } from "../index";
// @ts-expect-error pipe resolvers are package-private
import type { resolveNodesWithAddedPipe as LeakedPipeResolver } from "../index";
// @ts-expect-error unique identity allocation is package-private
import type { allocateUniqueCommandIdentity as LeakedUniqueIdentityAllocator } from "../index";
// @ts-expect-error paste intent shapes are package-private
import type { PasteNodesIntent as LeakedPasteIntent } from "../index";
// @ts-expect-error delete intent shapes are package-private
import type { DeleteNodesIntent as LeakedDeleteIntent } from "../index";
// @ts-expect-error paste projectors are package-private
import type { projectPasteNodesIntent as LeakedPasteProjector } from "../index";
// @ts-expect-error paste resolvers are package-private
import type { resolveNodesWithPastedNodes as LeakedPasteResolver } from "../index";
// @ts-expect-error spatial factories stay commands-layer-only until parent U5
import type { createMoveNodesCommand as RootLeakedSpatialFactory } from "../../index";

type AssertInternalTypesStayPrivate = [
  LeakedCommandExecutor,
  LeakedCommandOutcome,
  LeakedResolvedCommand,
  LeakedHistoryLedger,
  LeakedHistoryEntry,
  LeakedCommandMetadata,
  LeakedMutableDocument,
  LeakedManagerDispatch,
  RootLeakedCommandManager,
  RootLeakedCommandExecutor,
  RootLeakedCommandOutcome,
  RootLeakedResolvedCommand,
  RootLeakedHistoryLedger,
  RootLeakedHistoryEntry,
  RootLeakedCanvasFactory,
  LeakedIdentityFactory,
  LeakedCanvasCommandIntent,
  LeakedUniqueIdentityAllocator,
  LeakedCommandIssuer,
  LeakedCommandResolver,
  LeakedNodeIntent,
  LeakedBindingBuilder,
  LeakedRuleBuilder,
  LeakedDatasetBuilder,
  LeakedDatasetDuplicateIntent,
  LeakedDocumentReplacementTarget,
  LeakedDocumentReplacementPrimitive,
  LeakedLegacyCheckpoint,
  LeakedTargetCanonicalizer,
  LeakedTargetKeyEncoder,
  LeakedVisualProjector,
  LeakedGeometryResolver,
  LeakedMaterialProjector,
  LeakedLayerProjector,
  LeakedLayerResolver,
  LeakedPipeGeometry,
  LeakedPipeStyleOperation,
  LeakedPipeProjector,
  LeakedPipeResolver,
  LeakedIdentityAllocator,
  LeakedPasteIntent,
  LeakedDeleteIntent,
  LeakedPasteProjector,
  LeakedPasteResolver,
  RootLeakedSpatialFactory,
];
void (undefined as unknown as AssertInternalTypesStayPrivate);

function buildDraft(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 1280, height: 720 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes: [],
  };
}

function assertDocumentCommandTypes(command: DocumentCommand): void {
  const structuralCommand = { type: "node.move" };
  // @ts-expect-error DocumentCommand is opaque and cannot be structurally forged
  const forgedCommand: DocumentCommand = structuralCommand;
  void forgedCommand;

  // @ts-expect-error public command type is readonly
  command.type = "node.resize";
  if (command.merge) {
    // @ts-expect-error public merge metadata is readonly
    command.merge.group = "other";
    // @ts-expect-error public merge target is readonly
    command.merge.targetKey = "other";
  }
  // @ts-expect-error executor is not part of the public command contract
  void command.executor;
  // @ts-expect-error mutable draft callbacks are not part of the public command contract
  void command.apply;
}

void assertDocumentCommandTypes;

function assertDocumentCommandOutputType(command: DocumentCommand<{ nodeId: string }>): void {
  const resolved = resolveIssuedDocumentCommand(command);
  if (!resolved) return;
  const outcome = resolved.executor(buildDraft(), resolved.intent);
  const output: { nodeId: string } | undefined = outcome.output;
  // @ts-expect-error issued command output metadata must not widen to an unrelated shape
  const wrongOutput: { datasetId: string } | undefined = outcome.output;
  void output;
  void wrongOutput;
}

void assertDocumentCommandOutputType;

function assertSynchronousExecutorContract(): void {
  type Intent = { nodeId: string };
  // @ts-expect-error Promise-returning executors are not assignable to the synchronous protocol
  const asyncExecutor: InternalDocumentCommandExecutor<Intent> = async () => ({});
  void asyncExecutor;
}

void assertSynchronousExecutorContract;

function assertResultContracts(result: DocumentCommandExecutionResult<{ nodeId: string }>): string {
  switch (result.status) {
    case "changed":
      if (result.output) {
        // @ts-expect-error changed business output is deeply readonly
        result.output.nodeId = "other";
      }
      if (result.selectionHint) {
        // @ts-expect-error changed selection node IDs are readonly
        result.selectionHint.nodeIds.push("other");
      }
      // @ts-expect-error changed results do not carry a failure reason
      void result.reason;
      return "changed";
    case "no-op":
      // @ts-expect-error no-op results do not carry business output
      void result.output;
      // @ts-expect-error no-op results do not carry selection hints
      void result.selectionHint;
      // @ts-expect-error no-op results do not carry a failure reason
      void result.reason;
      return "no-op";
    case "failed":
      // @ts-expect-error failed results do not carry business output
      void result.output;
      // @ts-expect-error failed results do not carry selection hints
      void result.selectionHint;
      return `${result.reason}:${result.message}`;
    default: {
      const exhaustive: never = result;
      return exhaustive;
    }
  }
}

void assertResultContracts;

function assertNavigationResultContract(result: CommandManagerNavigationResult): string {
  switch (result.status) {
    case "changed":
      return "changed";
    case "no-op":
      return "no-op";
    case "failed":
      return `${result.reason}:${result.message}`;
    default: {
      const exhaustive: never = result;
      return exhaustive;
    }
  }
}

function assertLifecycleResultContract(result: CommandManagerLifecycleResult): string {
  switch (result.status) {
    case "applied":
      return result.documentChanged ? "changed" : "equal";
    case "failed":
      return `${result.reason}:${result.message}`;
    default: {
      const exhaustive: never = result;
      return exhaustive;
    }
  }
}

function assertCatalogResultContract(result: DocumentCommandExecutionResult): string {
  switch (result.status) {
    case "changed":
      return "changed";
    case "no-op":
      return "no-op";
    case "failed":
      return `${result.reason}:${result.message}`;
    default: {
      const exhaustive: never = result;
      return exhaustive;
    }
  }
}

function assertCommandManagerBarrelConsumer(
  document: EditorDocument,
  command: DocumentCommand<{ nodeId: string }>,
): void {
  const diagnostics: CommandManagerListenerError[] = [];
  const errorObserver: CommandManagerListenerErrorObserver = (diagnostic) => {
    diagnostics.push(diagnostic);
  };
  const options: CommandManagerOptions = { now: () => 100, onListenerError: errorObserver };
  const resetOptions: CommandManagerResetOptions = {
    lifecycleType: "replace",
    reason: "type-contract",
  };
  const manager = new CommandManager(document, options);
  const snapshot: CommandManagerSnapshot = manager.getSnapshot();
  const snapshotListener: CommandManagerSnapshotListener = () => manager.getSnapshot();
  const documentListener: CommandManagerDocumentChangeListener = (event) =>
    assertEventContracts(event);

  // @ts-expect-error Manager snapshots are readonly
  snapshot.documentRevision = 1;
  // @ts-expect-error Manager documents remain deeply readonly through the commands barrel
  snapshot.document.nodes.push();

  assertResultContracts(manager.execute(command));
  assertNavigationResultContract(manager.undo());
  assertNavigationResultContract(manager.redo());
  assertLifecycleResultContract(manager.resetDocument(document, resetOptions));
  manager.subscribe(snapshotListener)();
  manager.subscribeDocumentChanges(documentListener)();
  void diagnostics;
}

void assertNavigationResultContract;
void assertLifecycleResultContract;
void assertCommandManagerBarrelConsumer;

function assertContentFactoryBarrelConsumer(manager: CommandManager): void {
  const material = buildContentMaterial();
  const commands: DocumentCommand[] = [
    commandApi.createSetCanvasSizeModeCommand("fixed"),
    commandApi.createSetCanvasFixedSizeCommand(1920, 1080),
    commandApi.createSetCanvasBackgroundColorCommand("#ffffff"),
    commandApi.createSetGridEnabledCommand(false),
    commandApi.createSetGridSizeCommand(32),
    commandApi.createSetGridColorCommand("#cbd5e1"),
    commandApi.createSetGridOpacityCommand(0.5),
    commandApi.createSetGridStrokeWidthCommand(2),
    commandApi.createAddNodeFromMaterialCommand({ material, dropWorld: { x: 100, y: 100 } }),
    commandApi.createSetNodeTextCommand("node-1", "Label"),
    commandApi.createSetNodeDeviceInfoCommand({
      nodeId: "node-1",
      deviceId: "device-1",
      deviceName: "Device",
    }),
    commandApi.createAddNodeDataBindingCommand({ nodeId: "node-1" }),
    commandApi.createUpdateNodeDataBindingCommand({
      nodeId: "node-1",
      binding: buildContentBinding(),
    }),
    commandApi.createRemoveNodeDataBindingCommand({
      nodeId: "node-1",
      bindingId: "binding-1",
    }),
    commandApi.createAddNodeVisualRuleCommand({
      nodeId: "node-1",
      target: RuntimeVisualRuleTarget.FILL,
    }),
    commandApi.createUpdateNodeVisualRuleCommand({ nodeId: "node-1", rule: buildContentRule() }),
    commandApi.createRemoveNodeVisualRuleCommand({ nodeId: "node-1", ruleId: "rule-1" }),
    commandApi.createAddRuntimeHttpDatasetCommand(),
    commandApi.createUpdateRuntimeHttpDatasetCommand({ dataset: buildContentDataset() }),
    commandApi.createDuplicateRuntimeHttpDatasetCommand({ sourceDataset: buildContentDataset() }),
    commandApi.createRemoveRuntimeHttpDatasetCommand({ datasetId: "dataset-1" }),
    commandApi.createSetRuntimeHttpDatasetEnabledCommand({
      datasetId: "dataset-1",
      enabled: false,
    }),
    commandApi.createReorderRuntimeHttpDatasetCommand({ datasetId: "dataset-1", toIndex: 0 }),
    commandApi.createReplaceDocumentCommand(buildContentReplacementDocument()),
  ];

  for (const command of commands) assertCatalogResultContract(manager.execute(command));
}

void assertContentFactoryBarrelConsumer;

function assertSpatialFactoryBarrelConsumer(manager: CommandManager): void {
  const document = buildSpatialDocument();
  const materials = buildSpatialMaterials();
  const commands: DocumentCommand[] = [
    commandApi.createMoveNodesCommand([{ id: "rect-a", patch: { x: 32, y: 48 } }]),
    commandApi.createTransformNodesCommand([
      { id: "rect-a", patch: { width: 72, height: 44, rotation: 15 } },
    ]),
    commandApi.createPatchNodesAppearanceCommand([
      { id: "rect-a", patch: { opacity: 0.8, fill: "#334155" } },
    ]),
    commandApi.createSetNodesVisibleCommand(["rect-a", "circle-b"], false),
    commandApi.createNudgeNodesCommand(["rect-a"], { dx: 1, dy: -1 }),
    commandApi.createAlignNodesCommand({
      targetIds: ["rect-a", "circle-b"],
      kind: "left",
    }),
    commandApi.createDistributeNodesCommand({
      targetIds: ["rect-a", "circle-b", "image-c"],
      kind: "hspace",
    }),
    commandApi.createMatchNodeSizesCommand({
      targetIds: ["rect-a", "image-c"],
      kind: "both",
      nodes: document.nodes,
      materials,
    }),
    commandApi.createPatchNodeLayersCommand([{ id: "rect-a", zIndex: 4 }]),
    commandApi.createReorderNodeLayersCommand({ targetIds: ["rect-a"], kind: "front" }),
    commandApi.createStepNodeLayersCommand({ targetIds: ["rect-a"], kind: "backward" }),
    commandApi.createUpdatePipeGeometryCommand({
      id: "pipe-seed",
      pointsWorld: [
        { x: 10, y: 10 },
        { x: 100, y: 40 },
      ],
    }),
    commandApi.createUpdatePipeStyleCommand({ id: "pipe-seed", patch: { dashed: true } }),
    commandApi.createDeleteNodesCommand({ targetIds: ["missing"] }),
  ];
  for (const command of commands) assertCatalogResultContract(manager.execute(command));

  const addPipeResult = manager.execute(
    commandApi.createAddPipeCommand({
      points: [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
      ],
    }),
  );
  if (addPipeResult.status === "changed" && addPipeResult.output) {
    const pipeId: string = addPipeResult.output.pipeId;
    void pipeId;
  }
  const pasteResult = manager.execute(
    commandApi.createPasteNodesCommand({ nodes: buildSpatialClipboardNodes(), pasteCount: 0 }),
  );
  if (pasteResult.status === "changed" && pasteResult.output) {
    const nodeIds: readonly string[] = pasteResult.output.nodeIds;
    void nodeIds;
  }
}

void assertSpatialFactoryBarrelConsumer;

const invalidNoOpResult: DocumentCommandExecutionResult = {
  status: "no-op",
  // @ts-expect-error no-op is success without output or selection metadata
  selectionHint: { kind: "replace", nodeIds: [] },
};
const invalidFailedResult: DocumentCommandExecutionResult = {
  status: "failed",
  reason: "execution-error",
  message: "failed",
  // @ts-expect-error failed results cannot carry a selection hint
  selectionHint: { kind: "replace", nodeIds: [] },
};
void invalidNoOpResult;
void invalidFailedResult;

function assertEventContracts(event: DocumentChangeEvent): string {
  switch (event.kind) {
    case "command":
      // @ts-expect-error command events do not carry lifecycle metadata
      void event.lifecycleType;
      // @ts-expect-error execute/undo/redo events never carry selection hints
      void event.selectionHint;
      return `${event.operation}:${event.commandType}:${event.revision}`;
    case "lifecycle":
      // @ts-expect-error lifecycle events do not forge a command type
      void event.commandType;
      // @ts-expect-error lifecycle events never carry selection hints
      void event.selectionHint;
      return `${event.lifecycleType}:${event.reason}:${event.revision}`;
    default: {
      const exhaustive: never = event;
      return exhaustive;
    }
  }
}

void assertEventContracts;

function assertInvalidEventCombinations(document: ReadonlyEditorDocument): void {
  // @ts-expect-error command events require commandType
  const missingCommandType: DocumentChangeEvent = {
    kind: "command",
    operation: "undo",
    revision: 1,
    document,
  };
  const forgedLifecycleCommand: DocumentChangeEvent = {
    kind: "lifecycle",
    // @ts-expect-error lifecycle events use lifecycleType/reason instead of commandType
    commandType: "document.replace",
    revision: 2,
    document,
  };
  const commandSelectionHint: DocumentChangeEvent = {
    kind: "command",
    operation: "redo",
    commandType: "node.move",
    revision: 3,
    document,
    // @ts-expect-error command events cannot carry selection hints
    selectionHint: { kind: "replace", nodeIds: [] },
  };
  void missingCommandType;
  void forgedLifecycleCommand;
  void commandSelectionHint;
}

void assertInvalidEventCombinations;

function assertJsonSafePublicContracts(): void {
  const defaultOutput: DocumentCommandExecutionResult = {
    status: "changed",
    output: { nodeId: "node-1", nested: [true, null] },
  };
  // @ts-expect-error Date is not a JSON-safe command intent
  const dateIntent: JsonValue = { when: new Date() };
  // @ts-expect-error Map is not a JSON-safe business output
  const mapOutput: DocumentCommandExecutionResult<{ values: Map<string, string> }> = {
    status: "changed",
  };
  // @ts-expect-error functions are not JSON-safe business output
  const functionOutput: DocumentCommandExecutionResult<{ run: () => void }> = {
    status: "changed",
  };
  const undefinedArrayItem: string | undefined = undefined;
  // @ts-expect-error undefined array items are not JSON-safe business output
  const arrayOutput: DocumentCommandExecutionResult<{ values: (string | undefined)[] }> = {
    status: "changed",
  };
  // @ts-expect-error command metadata type is a string, not an executable callback
  issueDocumentCommand({ type: () => undefined }, {}, () => ({}));
  issueDocumentCommand(
    {
      type: "node.move",
      merge: {
        group: "node-transform",
        // @ts-expect-error command merge metadata only accepts strings
        targetKey: new Date(),
      },
    },
    {},
    () => ({}),
  );
  void defaultOutput;
  void dateIntent;
  void mapOutput;
  void functionOutput;
  void undefinedArrayItem;
  void arrayOutput;
}

void assertJsonSafePublicContracts;

describe("opaque document command issuer", () => {
  it("签发可解析的 descriptor，并把同步 executor 保留在私有 registry", () => {
    const intent = {
      nodeIds: ["node-1"],
      options: { dx: 8, dy: -4 },
    };
    const executor: InternalDocumentCommandExecutor<typeof intent, { movedNodeId: string }> = (
      draft,
      readonlyIntent,
    ) => {
      draft.canvas.grid.size += readonlyIntent.options.dx;
      return {
        output: { movedNodeId: readonlyIntent.nodeIds[0] ?? "" },
        selectionHint: { kind: "replace", nodeIds: [...readonlyIntent.nodeIds] },
      };
    };

    const command = issueDocumentCommand(
      {
        type: "node.move",
        merge: { group: "node-transform", targetKey: "node-1" },
      },
      intent,
      executor,
    );
    const resolved = resolveIssuedDocumentCommand(command);

    expect(isIssuedDocumentCommand(command)).toBe(true);
    expect(resolved).toBeDefined();
    expect(resolved?.executor).toBe(executor);
    expect(resolved?.intent).toEqual(intent);
    if (!resolved) return;

    const draft = buildDraft();
    const outcome = resolved.executor(draft, resolved.intent);
    expect(outcome).toEqual({
      output: { movedNodeId: "node-1" },
      selectionHint: { kind: "replace", nodeIds: ["node-1"] },
    });
    expect(draft.canvas.grid.size).toBe(32);
  });

  it("拒绝 plain、spread、prototype 和 frozen lookalike", () => {
    const command = issueDocumentCommand(
      { type: "node.delete" },
      { nodeIds: ["node-1"] },
      () => ({}),
    );
    const plain = { type: command.type };
    const spread = { ...command };
    const prototypeClone = Object.create(command) as object;
    const frozenLookalike = Object.freeze({ type: command.type });
    const guessedBrand = Object.freeze({
      type: command.type,
      [Symbol("DocumentCommand")]: true,
    });

    expect(isIssuedDocumentCommand(command)).toBe(true);
    for (const counterfeit of [plain, spread, prototypeClone, frozenLookalike, guessedBrand]) {
      expect(isIssuedDocumentCommand(counterfeit)).toBe(false);
      expect(resolveIssuedDocumentCommand(counterfeit as DocumentCommand)).toBeUndefined();
    }
  });

  it("runtime descriptor 只暴露冻结的 type 和 merge metadata", () => {
    const metadata = {
      type: "node.move",
      merge: { group: "node-transform", targetKey: "node-1" },
    };
    const command = issueDocumentCommand(metadata, { dx: 1 }, () => ({}));

    expect(Object.keys(command)).toEqual(["type", "merge"]);
    expect(Reflect.ownKeys(command)).toEqual(["type", "merge"]);
    const descriptors = Object.getOwnPropertyDescriptors(command);
    expect(Object.keys(descriptors)).toEqual(["type", "merge"]);
    expect(descriptors.type).toMatchObject({
      enumerable: true,
      configurable: false,
      writable: false,
    });
    expect(descriptors.merge).toMatchObject({
      enumerable: true,
      configurable: false,
      writable: false,
    });
    expect(command).not.toHaveProperty("executor");
    expect(command).not.toHaveProperty("intent");
    expect(command).not.toHaveProperty("draft");
    expect(command).not.toHaveProperty("apply");
    expect(command).not.toHaveProperty("undo");
    expect(Object.isFrozen(command)).toBe(true);
    expect(Object.isFrozen(command.merge)).toBe(true);
  });

  it("防御性复制 metadata，签发后不受输入修改影响", () => {
    const metadata = {
      type: "node.move",
      merge: { group: "node-transform", targetKey: "node-1" },
    };
    const command = issueDocumentCommand(metadata, { dx: 1 }, () => ({}));

    metadata.type = "node.resize";
    metadata.merge.group = "other";
    metadata.merge.targetKey = "node-2";

    expect(command).toEqual({
      type: "node.move",
      merge: { group: "node-transform", targetKey: "node-1" },
    });
    expect(Object.isFrozen(metadata)).toBe(false);
    expect(Object.isFrozen(metadata.merge)).toBe(false);
  });

  it("每个 merge 字段只读取一次，避免 accessor/Proxy 的检查使用时差", () => {
    const reads = { group: 0, targetKey: 0 };
    const merge = new Proxy(
      { group: "node-transform", targetKey: "node-1" },
      {
        get: (target, property, receiver) => {
          if (property === "group" || property === "targetKey") reads[property] += 1;
          return Reflect.get(target, property, receiver);
        },
      },
    );

    const command = issueDocumentCommand({ type: "node.move", merge }, {}, () => ({}));

    expect(command.merge).toEqual({ group: "node-transform", targetKey: "node-1" });
    expect(reads).toEqual({ group: 1, targetKey: 1 });
  });

  it("防御性复制并深冻结 private intent，且 descriptor 无法访问它", () => {
    const intent = {
      nodeIds: ["node-1"],
      options: { axis: "x", offsets: [1, 2] },
    };
    const command = issueDocumentCommand({ type: "node.move" }, intent, () => ({}));
    const resolved = resolveIssuedDocumentCommand(command);
    expect(resolved).toBeDefined();
    if (!resolved) return;

    intent.nodeIds.push("node-2");
    intent.options.axis = "y";
    intent.options.offsets[0] = 99;

    expect(resolved.intent).toEqual({
      nodeIds: ["node-1"],
      options: { axis: "x", offsets: [1, 2] },
    });
    expectAllReachableContainersFrozen(resolved.intent);
    expect(command).not.toHaveProperty("intent");
  });

  it.each([
    [{ bad: () => undefined }, "invalid-type", "$.bad"],
    [{ bad: new Date("2026-07-17T00:00:00.000Z") }, "non-plain-object", "$.bad"],
    [{ bad: new Map([["key", "value"]]) }, "non-plain-object", "$.bad"],
    [{ bad: document.createElement("div") }, "non-plain-object", "$.bad"],
    [{ bad: ["valid", undefined] }, "undefined-array-item", "$.bad[1]"],
  ])("拒绝绕过类型断言传入的 invalid intent %#", (intent, category, path) => {
    expect(() =>
      issueDocumentCommand(
        { type: "test.invalid-intent" },
        intent as unknown as { bad: string },
        () => ({}),
      ),
    ).toThrow(`${category} at ${path}`);
  });

  it.each([
    [{ type: "" }, "Command type must be a non-blank string"],
    [{ type: "   " }, "Command type must be a non-blank string"],
    [
      { type: "node.move", merge: { group: "", targetKey: "node-1" } },
      "Command merge group must be a non-blank string",
    ],
    [
      { type: "node.move", merge: { group: "node-transform", targetKey: "  " } },
      "Command merge targetKey must be a non-blank string",
    ],
  ])("拒绝非法 metadata %#", (metadata, message) => {
    expect(() => issueDocumentCommand(metadata, {}, () => ({}))).toThrow(message);
  });

  it.each([
    [null, {}, () => ({}), "Command metadata must be an object"],
    ["node.move", {}, () => ({}), "Command metadata must be an object"],
    [{ type: "node.move", merge: 1 }, {}, () => ({}), "Command merge metadata must be an object"],
    [{ type: "node.move" }, {}, null, "Command executor must be a synchronous function"],
  ])("运行时拒绝绕过类型系统的 issuer 参数 %#", (metadata, intent, executor, message) => {
    expect(() =>
      issueDocumentCommand(
        metadata as unknown as { type: string },
        intent,
        executor as unknown as InternalDocumentCommandExecutor<Record<string, never>>,
      ),
    ).toThrow(message);
  });
});

describe("command public barrel", () => {
  it("导出可直接消费的 CommandManager，并继续隐藏内部 runtime values", () => {
    expect(Object.keys(commandApi)).toEqual(
      expect.arrayContaining([
        "CommandManager",
        "DocumentCommandFailureReason",
        "areEditorDocumentsEqual",
        "cloneAndFreezeJsonValue",
        "createReadonlyEditorDocumentSnapshot",
        "normalizeEditorDocument",
        "validateEditorDocument",
        ...CONTENT_COMMAND_FACTORY_NAMES,
        ...SPATIAL_COMMAND_FACTORY_NAMES,
      ]),
    );
    for (const name of CONTENT_COMMAND_FACTORY_NAMES) {
      expect(commandApi[name]).toBeTypeOf("function");
      expect(packageRoot).not.toHaveProperty(name);
    }
    for (const name of SPATIAL_COMMAND_FACTORY_NAMES) {
      expect(commandApi[name]).toBeTypeOf("function");
      expect(packageRoot).not.toHaveProperty(name);
    }
    for (const name of [
      "issueDocumentCommand",
      "isIssuedDocumentCommand",
      "resolveIssuedDocumentCommand",
      "CommandHistoryLedger",
      "CommandHistoryEntry",
      "HISTORY_LIMIT",
      "HISTORY_MERGE_WINDOW_MS",
      "commandRegistry",
      "executor",
      "intent",
      "draft",
      "dispatchListeners",
      "allocateCommandIdentity",
      "requireNonBlankIdentity",
      "commandInputTypeError",
      "resolveNextCanvasConfig",
      "projectCanvasCommandIntent",
      "projectNodeMaterial",
      "projectNodeDropWorld",
      "buildNodeFromProjectedMaterial",
      "resolveNodesWithAddedMaterial",
      "createDefaultDataBindingWithIdentity",
      "projectDataBindingReplacement",
      "resolveNodesWithAddedDataBinding",
      "createDefaultVisualRuleWithIdentity",
      "projectRuntimeVisualRuleReplacement",
      "resolveNodesWithAddedVisualRule",
      "createDefaultRuntimeHttpDatasetWithIdentity",
      "projectRuntimeDatasetReplacement",
      "resolveRuntimeDatasetsWithAddedDataset",
      "prepareDocumentReplacement",
      "assignDocumentReplacement",
      "DocumentReplacementTarget",
      "MutableEditorDocument",
      "captureHistoryCheckpoint",
      "createSetSnappingEnabledCommand",
      "createSetSnappingThresholdPxCommand",
      "canonicalizeCommandTargetIds",
      "encodeCanonicalTargetKey",
      "projectVisualPatches",
      "resolveNodesWithVisualPatches",
      "projectKeepRatioDecisions",
      "resolveNodesWithAlignment",
      "projectLayerPatches",
      "resolveNodesWithLayerReorder",
      "normalizePipeWorldPoints",
      "projectPipeStyleOperations",
      "resolveNodesWithAddedPipe",
      "allocateUniqueCommandIdentity",
      "projectPasteNodesIntent",
      "resolveNodesWithPastedNodes",
      "PasteNodesIntent",
      "DeleteNodesIntent",
    ]) {
      expect(commandApi).not.toHaveProperty(name);
      if (name !== "captureHistoryCheckpoint") expect(packageRoot).not.toHaveProperty(name);
    }
    expect(commandApi.CommandManager).toBe(CommandManager);
    expect(packageRoot).not.toHaveProperty("CommandManager");

    const manager = new CommandManager(buildDraft(), { now: () => 100 });
    const command = issueDocumentCommand(
      { type: "canvas.grid.resize" },
      { size: 32 },
      (draft, intent) => {
        draft.canvas.grid.size = intent.size;
        return { output: { nodeId: "canvas" } };
      },
    );

    expect(manager.execute(command)).toEqual({
      status: "changed",
      output: { nodeId: "canvas" },
    });
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 1,
      canUndo: true,
      canRedo: false,
    });
  });
});

const changedSelectionHint: DocumentCommandSelectionHint = {
  kind: "replace",
  nodeIds: [],
};
const internalOutcome: InternalDocumentCommandOutcome<{ nodeId: string }> = {
  output: { nodeId: "node-1" },
  selectionHint: changedSelectionHint,
};
void changedSelectionHint;
void internalOutcome;
