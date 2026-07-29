import type { HeadlessEditor, MaterialItem } from "@ek-aiot/2d-editor-core";
import {
  CANVAS_PLAN_SCHEMA_VERSION,
  compileCanvasChangePlan,
  createCanvasAgentRuntime,
  createCanvasPlanningProjection,
  executeCompiledPlan,
  type AgentTurnRequest,
  type CanvasAgentApprovalResult,
  type CanvasAgentRuntime,
} from "@ek-aiot/2d-editor-agent";

import {
  EditorLayout,
  EditorMode,
  type EditorLayout as EditorLayoutValue,
  type EditorMode as EditorModeValue,
} from "../../types/interaction";
import { EditorSchemaVersion } from "../../types/schema";
import type { EditorAgentConfig } from "../../types/agent";

export function isEditorAgentEnabled(input: {
  readonly mode: EditorModeValue;
  readonly layout: EditorLayoutValue;
  readonly agent: EditorAgentConfig | null;
}): boolean {
  return (
    input.agent !== null && input.mode === EditorMode.EDIT && input.layout === EditorLayout.FULL
  );
}

export type EditorAgentController = {
  readonly runtime: CanvasAgentRuntime;
  readonly submit: (message: string) => Promise<void>;
  readonly respondToClarification: (answer: string) => Promise<void>;
  readonly approve: (options?: {
    readonly enhancedConfirmation?: boolean;
  }) => Promise<CanvasAgentApprovalResult>;
  readonly cancel: () => void;
  readonly reset: () => void;
  readonly dispose: () => void;
};

export function createEditorAgentController(input: {
  readonly editor: HeadlessEditor;
  readonly config: EditorAgentConfig;
  readonly getMaterials: () => readonly MaterialItem[];
  readonly getSelection: () => readonly string[];
  readonly getPromptLocale: () => string;
}): EditorAgentController {
  let turnSequence = 0;
  const requestNamespace = crypto.randomUUID();

  const buildRequest = (requestInput: {
    readonly planningSessionId: string | null;
    readonly userMessage: string;
    readonly compilerFeedback?: AgentTurnRequest["compilerFeedback"];
  }): AgentTurnRequest => {
    turnSequence += 1;
    const turnId = `${requestNamespace}-${turnSequence}`;
    const snapshot = input.editor.getSnapshot();
    const materials = input.getMaterials();
    return {
      turnId,
      sequence: turnSequence,
      idempotencyKey: `${turnId}-attempt-1`,
      planningSessionId: requestInput.planningSessionId,
      userMessage: requestInput.userMessage,
      projection: createCanvasPlanningProjection({
        document: input.editor.exportDocument(),
        documentRevision: snapshot.documentRevision,
        materials,
        materialCatalogRevision: input.config.materialCatalogRevision,
        selection: input.getSelection(),
        safeDataPointCatalog: input.config.safeDataPointCatalog,
        policy: input.config.projectionPolicy ?? { mode: "full" },
      }),
      capabilities: {
        supportedPlanSchemaVersions: [CANVAS_PLAN_SCHEMA_VERSION],
        supportedOperations: input.config.policy.allowedOperations,
        documentSchemaVersion: EditorSchemaVersion,
        editorVersion: input.config.editorVersion,
        materialCatalogRevision: input.config.materialCatalogRevision,
        promptLocale: input.getPromptLocale(),
      },
      ...(requestInput.compilerFeedback ? { compilerFeedback: requestInput.compilerFeedback } : {}),
    };
  };

  const runtime = createCanvasAgentRuntime({
    client: input.config.client,
    compilePlan: (plan) =>
      compileCanvasChangePlan({
        plan,
        editor: input.editor,
        materialCatalog: {
          revision: input.config.materialCatalogRevision,
          materials: input.getMaterials(),
        },
        safeDataPointCatalog: input.config.safeDataPointCatalog,
        policy: input.config.policy,
      }),
    executePlan: (compiledPlan, signal) =>
      executeCompiledPlan({
        compiledPlan,
        editor: input.editor,
        materialCatalogRevision: input.config.materialCatalogRevision,
        safeDataPointCatalogRevision: input.config.safeDataPointCatalog.revision,
        policyRevision: input.config.policy.revision,
        signal,
      }),
    createContinuationRequest: ({ planningSessionId, userMessage, compilerFeedback }) =>
      buildRequest({
        planningSessionId,
        userMessage,
        compilerFeedback: compilerFeedback ?? undefined,
      }),
  });

  return {
    runtime,
    async submit(message) {
      const normalizedMessage = message.trim();
      if (!normalizedMessage) return;
      if (["succeeded", "failed", "cancelled"].includes(runtime.getSnapshot().status)) {
        runtime.reset({ preserveTranscript: true });
      }
      await runtime.submit(
        buildRequest({ planningSessionId: null, userMessage: normalizedMessage }),
      );
    },
    respondToClarification: (answer) => runtime.respondToClarification(answer),
    approve: (options) => runtime.approve(options),
    cancel: () => runtime.cancel(),
    reset: () => runtime.reset(),
    dispose() {
      runtime.cancel();
    },
  };
}
