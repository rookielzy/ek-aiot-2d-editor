import { computed, ref, type ComputedRef, type Ref } from "vue";

import { extractRuntimeDatasetPlaceholders } from "@ek-aiot/2d-editor-core";

import {
  EditorMode,
  EditorTool,
  type EditorMode as EditorModeValue,
} from "../../types/interaction";
import type { EditorDocument, MaterialItem } from "../../types/schema";
import type { EditorStore } from "../../stores/editor.store";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";
import type {
  EditorAgentApprovalResponseRequest,
  EditorAgentCreationCatalogEntry,
  EditorAgentCreationCatalogSummary,
  EditorAgentContextInput,
  EditorAgentError,
  EditorAgentMaterialSummary,
  EditorAgentProposal,
  EditorAgentProposalAppliedEvent,
  EditorAgentProposalDeniedEvent,
  EditorAgentRequest,
  EditorAgentResponse,
  EditorAgentRunStatus,
  EditorAgentRuntime,
  EditorAgentStreamEvent,
  EditorAgentSuccessResponse,
  EditorAgentToolCallTrace,
} from "../../types/agent";

export interface EditorAgentSessionProposal extends EditorAgentProposal {
  status: "pending" | "applied" | "denied";
  requestId: string;
  baselineDocument: EditorDocument;
  baselineDocumentHash: string;
  auditRecordId?: string;
}

export interface EditorAgentProposalState {
  stale: boolean;
  malformed: boolean;
  emptyDiff: boolean;
  canApply: boolean;
  reason: "none" | "readonly" | "stale" | "malformed" | "empty-diff" | "not-pending";
}

export interface EditorAgentSession {
  status: Ref<EditorAgentRunStatus>;
  applying: Ref<boolean>;
  latestAudit: Ref<EditorAgentSuccessResponse | null>;
  latestResponse: Ref<EditorAgentResponse | null>;
  currentAnswer: ComputedRef<string>;
  currentToolCalls: ComputedRef<readonly EditorAgentToolCallTrace[]>;
  pendingProposal: Ref<EditorAgentSessionProposal | null>;
  proposalState: ComputedRef<EditorAgentProposalState>;
  error: Ref<EditorAgentError | null>;
  auditWarning: Ref<string | null>;
  runAudit: (prompt: string) => Promise<EditorAgentResponse | null>;
  runProposal: (prompt: string) => Promise<EditorAgentResponse | null>;
  applyProposal: (store: EditorStore) => Promise<EditorAgentProposalAppliedEvent | null>;
  rejectProposal: (reason?: string) => Promise<EditorAgentProposalDeniedEvent | null>;
  reset: () => void;
}

export interface UseEditorAgentSessionOptions {
  getRuntime: () => EditorAgentRuntime | null | undefined;
  getMode: () => EditorModeValue;
  getDocument: () => EditorDocument;
  getSelectedNodeIds: () => readonly string[];
  getMaterials: () => readonly MaterialItem[];
  getRequiredBindingKeys: () => readonly string[];
  getRuntimeDatasetVariableNames: () => readonly string[];
  createRequestId?: () => string;
  onAuditComplete?: (response: EditorAgentSuccessResponse) => void;
  onError?: (error: EditorAgentError) => void;
  onProposalApplied?: (event: EditorAgentProposalAppliedEvent) => void;
  onProposalDenied?: (event: EditorAgentProposalDeniedEvent) => void;
}

function cloneDocument(document: EditorDocument): EditorDocument {
  const serialized = JSON.stringify(document);
  const parsed = parseEditorDocumentJson(serialized);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value;
}

type ParsedEditorDocument = { ok: true; document: EditorDocument } | { ok: false; error: string };

function parseEditorDocumentValue(value: unknown): ParsedEditorDocument {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "candidateDocument must be an EditorDocument object." };
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return { ok: false, error: "candidateDocument must be JSON-serializable." };
  }

  if (typeof serialized !== "string") {
    return { ok: false, error: "candidateDocument must be an EditorDocument object." };
  }

  const parsed = parseEditorDocumentJson(serialized);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  return { ok: true, document: parsed.value };
}

function normalizeProposalCandidate(proposal: EditorAgentProposal): EditorAgentProposal {
  const parsed = parseEditorDocumentValue(proposal.candidateDocument);
  if (!parsed.ok) return proposal;
  return { ...proposal, candidateDocument: parsed.document };
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`;
  }
  if (value === undefined) return "undefined";
  return JSON.stringify(value);
}

function hashString(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function hashEditorAgentDocument(document: EditorDocument): string {
  return hashString(stableStringify(document));
}

function uniqueSorted(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
}

function summarizeMaterials(materials: readonly MaterialItem[]): EditorAgentMaterialSummary[] {
  return materials.map((material) => ({
    type: material.type,
    name: material.name,
    category: material.category,
    renderType: material.defaultVisual.renderType,
    defaultSize: {
      width: material.defaultVisual.width,
      height: material.defaultVisual.height,
    },
  }));
}

function summarizeMaterialCreationEntry(material: MaterialItem): EditorAgentCreationCatalogEntry {
  return {
    type: material.type,
    label: material.name,
    creationMode: "material_drag",
    renderType: material.defaultVisual.renderType,
    category: material.category,
    defaultSize: {
      width: material.defaultVisual.width,
      height: material.defaultVisual.height,
    },
    proposalHint:
      "Create this object as a complete node using the material type and default visual size. In the UI it is normally created by dragging from the material panel.",
  };
}

function createPipeCreationEntry(): EditorAgentCreationCatalogEntry {
  return {
    type: "pipe_path",
    label: "管道",
    creationMode: "point_path",
    renderType: "pipe_path",
    category: "basic_shape",
    tools: [EditorTool.DRAW_PIPE, EditorTool.EDIT_PIPE],
    minPointCount: 2,
    requiredNodeFields: ["type", "visual", "geometryData", "businessData"],
    geometryKind: "pipe_path",
    proposalHint:
      "Pipes are not created by material drag. To propose one, add a complete pipe_path node: visual is the world-space bounding box, geometryData.points are local points relative to visual.x/y, and geometryData.kind must be pipe_path.",
  };
}

function buildCreationCatalog(
  materials: readonly MaterialItem[],
): EditorAgentCreationCatalogSummary {
  const entries = new Map<string, EditorAgentCreationCatalogEntry>();
  for (const material of materials) {
    entries.set(material.type, summarizeMaterialCreationEntry(material));
  }
  entries.set("pipe_path", createPipeCreationEntry());
  const items = [...entries.values()].sort((left, right) =>
    left.type.localeCompare(right.type, "en"),
  );
  return { total: items.length, items };
}

function collectDatasetTemplatePlaceholders(document: EditorDocument): string[] {
  const placeholders = new Set<string>();

  for (const dataset of document.runtimeDatasets ?? []) {
    const values = [
      dataset.request.url,
      dataset.request.bodyJson,
      ...dataset.request.query.map((entry) => entry.value),
      ...dataset.request.headers.map((entry) => entry.value),
    ].filter((value): value is string => typeof value === "string");

    for (const value of values) {
      for (const placeholder of extractRuntimeDatasetPlaceholders(value)) {
        placeholders.add(placeholder);
      }
    }
  }

  return [...placeholders].sort((a, b) => a.localeCompare(b));
}

export function buildEditorAgentContext(input: {
  document: EditorDocument;
  selectedNodeIds: readonly string[];
  mode: EditorModeValue;
  materials: readonly MaterialItem[];
  requiredBindingKeys: readonly string[];
  runtimeDatasetVariableNames: readonly string[];
}): EditorAgentContextInput {
  const document = cloneDocument(input.document);

  return {
    document,
    selectedNodeIds: [...input.selectedNodeIds],
    mode: input.mode ?? "unknown",
    materials: summarizeMaterials(input.materials),
    creationCatalog: buildCreationCatalog(input.materials),
    requiredBindingKeys: uniqueSorted(input.requiredBindingKeys),
    runtimeDatasetPlaceholders: collectDatasetTemplatePlaceholders(document),
    runtimeDatasetVariableNames: uniqueSorted(input.runtimeDatasetVariableNames),
    documentHash: hashEditorAgentDocument(document),
  };
}

function createRequestId(): string {
  return `agent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeError(
  error: unknown,
  fallbackCode = "runtime_error",
  auditRecordId?: string,
): EditorAgentError {
  if (error && typeof error === "object" && "message" in error) {
    return {
      code: fallbackCode,
      message: String((error as { message: unknown }).message),
      ...(auditRecordId ? { auditRecordId } : {}),
    };
  }

  return {
    code: fallbackCode,
    message: "Agent runtime failed.",
    ...(auditRecordId ? { auditRecordId } : {}),
  };
}

function responseToError(response: EditorAgentResponse): EditorAgentError | null {
  if (response.ok) return null;
  return {
    code: response.error.code,
    message: response.error.message,
    ...(response.auditRecordId ? { auditRecordId: response.auditRecordId } : {}),
  };
}

function hasDiff(proposal: EditorAgentSessionProposal): boolean {
  const diff = proposal.summary.diff;
  return diff.records.length > 0 || diff.summary.total > 0;
}

function evaluateProposalState(params: {
  proposal: EditorAgentSessionProposal | null;
  document: EditorDocument;
  mode: EditorModeValue;
}): EditorAgentProposalState {
  const proposal = params.proposal;
  const readonlyMode = params.mode !== EditorMode.EDIT;
  if (!proposal) {
    return {
      stale: false,
      malformed: false,
      emptyDiff: false,
      canApply: false,
      reason: "malformed",
    };
  }

  const candidate = parseEditorDocumentValue(proposal.candidateDocument);
  const malformed =
    !candidate.ok ||
    (typeof proposal.baseDocumentHash === "string" &&
      proposal.baseDocumentHash.length > 0 &&
      proposal.baseDocumentHash !== proposal.baselineDocumentHash);
  const stale = hashEditorAgentDocument(params.document) !== proposal.baselineDocumentHash;
  const emptyDiff = !hasDiff(proposal);
  const pending = proposal.status === "pending";

  if (!pending) {
    return { stale, malformed, emptyDiff, canApply: false, reason: "not-pending" };
  }
  if (readonlyMode) {
    return { stale, malformed, emptyDiff, canApply: false, reason: "readonly" };
  }
  if (stale) return { stale, malformed, emptyDiff, canApply: false, reason: "stale" };
  if (malformed) return { stale, malformed, emptyDiff, canApply: false, reason: "malformed" };
  if (emptyDiff) return { stale, malformed, emptyDiff, canApply: false, reason: "empty-diff" };

  return { stale, malformed, emptyDiff, canApply: true, reason: "none" };
}

export function useEditorAgentSession(options: UseEditorAgentSessionOptions): EditorAgentSession {
  const status = ref<EditorAgentRunStatus>("idle");
  const applying = ref(false);
  const latestAudit = ref<EditorAgentSuccessResponse | null>(null);
  const latestResponse = ref<EditorAgentResponse | null>(null);
  const streamedAnswer = ref("");
  const streamedToolCalls = ref<EditorAgentToolCallTrace[]>([]);
  const pendingProposal = ref<EditorAgentSessionProposal | null>(null);
  const error = ref<EditorAgentError | null>(null);
  const auditWarning = ref<string | null>(null);
  let activeRequestSerial = 0;

  const currentAnswer = computed(() => {
    if (status.value === "thinking" || status.value === "streaming") return streamedAnswer.value;
    return latestResponse.value?.ok ? (latestResponse.value.answer ?? "") : streamedAnswer.value;
  });

  const currentToolCalls = computed<readonly EditorAgentToolCallTrace[]>(() => {
    if (status.value === "thinking" || status.value === "streaming") {
      return streamedToolCalls.value;
    }

    return latestResponse.value?.ok
      ? (latestResponse.value.toolCalls ?? [])
      : streamedToolCalls.value;
  });

  function buildRequest(kind: "audit" | "propose", prompt: string): EditorAgentRequest {
    const document = options.getDocument();
    return {
      kind,
      requestId: options.createRequestId?.() ?? createRequestId(),
      prompt: prompt.trim(),
      context: buildEditorAgentContext({
        document,
        selectedNodeIds: options.getSelectedNodeIds(),
        mode: options.getMode(),
        materials: options.getMaterials(),
        requiredBindingKeys: options.getRequiredBindingKeys(),
        runtimeDatasetVariableNames: options.getRuntimeDatasetVariableNames(),
      }),
    };
  }

  function buildApprovalRequest(
    proposal: EditorAgentSessionProposal,
    statusValue: "approved" | "denied",
    reason?: string,
  ): EditorAgentApprovalResponseRequest {
    return {
      kind: "approval_response",
      requestId: options.createRequestId?.() ?? createRequestId(),
      context: buildEditorAgentContext({
        document: options.getDocument(),
        selectedNodeIds: options.getSelectedNodeIds(),
        mode: options.getMode(),
        materials: options.getMaterials(),
        requiredBindingKeys: options.getRequiredBindingKeys(),
        runtimeDatasetVariableNames: options.getRuntimeDatasetVariableNames(),
      }),
      approval: {
        proposalId: proposal.id,
        status: statusValue,
        ...(reason ? { reason } : {}),
      },
    };
  }

  function upsertStreamedToolCall(trace: EditorAgentToolCallTrace): void {
    const index = streamedToolCalls.value.findIndex((item) => item.name === trace.name);
    if (index < 0) {
      streamedToolCalls.value = [...streamedToolCalls.value, trace];
      return;
    }

    streamedToolCalls.value = streamedToolCalls.value.map((item, itemIndex) =>
      itemIndex === index ? { ...item, ...trace } : item,
    );
  }

  function handleStreamEvent(event: EditorAgentStreamEvent, requestSerial: number): void {
    if (requestSerial !== activeRequestSerial) return;

    if (event.type === "status") {
      status.value = event.status;
      return;
    }

    if (event.type === "text_delta") {
      streamedAnswer.value += event.text;
      status.value = "streaming";
      return;
    }

    if (event.type === "tool_call") {
      upsertStreamedToolCall({ name: event.toolName, status: "ok" });
      return;
    }

    if (event.type === "tool_result") {
      upsertStreamedToolCall({
        name: event.toolName,
        status: event.status,
        ...(event.errorSummary ? { errorSummary: event.errorSummary } : {}),
      });
    }
  }

  async function runRuntimeRequest(
    runtime: EditorAgentRuntime,
    request: EditorAgentRequest,
    requestSerial: number,
  ): Promise<EditorAgentResponse> {
    if (request.kind !== "approval_response" && runtime.stream) {
      return await runtime.stream(request, {
        onEvent: (event) => handleStreamEvent(event, requestSerial),
      });
    }

    return await runtime.run(request);
  }

  async function run(
    kind: "audit" | "propose",
    prompt: string,
  ): Promise<EditorAgentResponse | null> {
    const runtime = options.getRuntime();
    const trimmedPrompt = prompt.trim();
    if (!runtime || trimmedPrompt.length === 0) return null;

    activeRequestSerial += 1;
    const requestSerial = activeRequestSerial;
    const baselineDocument = cloneDocument(options.getDocument());
    const baselineDocumentHash = hashEditorAgentDocument(baselineDocument);
    const request = buildRequest(kind, trimmedPrompt);

    status.value = runtime.stream ? "thinking" : "loading";
    error.value = null;
    auditWarning.value = null;
    streamedAnswer.value = "";
    streamedToolCalls.value = [];
    if (kind === "propose") pendingProposal.value = null;

    try {
      const response = await runRuntimeRequest(runtime, request, requestSerial);
      if (requestSerial !== activeRequestSerial) return response;

      latestResponse.value = response;
      if (!response.ok) {
        const responseError = responseToError(response) ?? {
          code: "runtime_error",
          message: "Agent runtime failed.",
        };
        status.value = "error";
        error.value = responseError;
        options.onError?.(responseError);
        return response;
      }

      status.value = "success";
      if (response.kind === "audit" || response.issues.length > 0) {
        latestAudit.value = response;
        options.onAuditComplete?.(response);
      }

      if (kind === "propose" && response.proposal) {
        const proposal = normalizeProposalCandidate(response.proposal);
        pendingProposal.value = {
          ...proposal,
          status: "pending",
          requestId: request.requestId,
          baselineDocument,
          baselineDocumentHash,
          auditRecordId: response.auditRecordId,
        };
      }

      return response;
    } catch (caught) {
      if (requestSerial !== activeRequestSerial) return null;
      const nextError = normalizeError(caught);
      status.value = "error";
      error.value = nextError;
      latestResponse.value = null;
      options.onError?.(nextError);
      return null;
    }
  }

  const proposalState = computed<EditorAgentProposalState>(() =>
    evaluateProposalState({
      proposal: pendingProposal.value,
      document: options.getDocument(),
      mode: options.getMode(),
    }),
  );

  async function notifyApproval(
    proposal: EditorAgentSessionProposal,
    statusValue: "approved" | "denied",
    reason?: string,
  ): Promise<string | undefined> {
    const runtime = options.getRuntime();
    if (!runtime) return undefined;

    const request = buildApprovalRequest(proposal, statusValue, reason);
    const response = runtime.respondToApproval
      ? await runtime.respondToApproval(request)
      : await runtime.run(request);

    if (!response) return undefined;
    const responseError = responseToError(response);
    if (responseError) throw new Error(responseError.message);
    return response.auditRecordId;
  }

  async function applyProposal(
    store: EditorStore,
  ): Promise<EditorAgentProposalAppliedEvent | null> {
    const proposal = pendingProposal.value;
    if (!proposal) return null;

    const currentState = evaluateProposalState({
      proposal,
      document: store.exportDocument(),
      mode: options.getMode(),
    });
    const candidate = parseEditorDocumentValue(proposal.candidateDocument);
    if (!currentState.canApply || !candidate.ok) {
      error.value = {
        code: `proposal_${currentState.reason}`,
        message: candidate.ok
          ? `Proposal cannot be applied: ${currentState.reason}.`
          : `Proposal cannot be applied: ${candidate.error}.`,
        ...(proposal.auditRecordId ? { auditRecordId: proposal.auditRecordId } : {}),
      };
      options.onError?.(error.value);
      return null;
    }

    applying.value = true;
    error.value = null;
    auditWarning.value = null;

    try {
      store.checkpointHistory();
      store.applyDocument(candidate.document);
      const documentHash = hashEditorAgentDocument(store.exportDocument());

      let approvalAuditRecordId: string | undefined;
      try {
        approvalAuditRecordId = await notifyApproval(proposal, "approved");
      } catch (caught) {
        auditWarning.value =
          caught instanceof Error ? caught.message : "Agent approval audit failed.";
      }

      const event: EditorAgentProposalAppliedEvent = {
        proposalId: proposal.id,
        status: "applied",
        documentHash,
        auditRecordId: approvalAuditRecordId ?? proposal.auditRecordId,
      };

      pendingProposal.value = { ...proposal, status: "applied" };
      options.onProposalApplied?.(event);
      return event;
    } finally {
      applying.value = false;
    }
  }

  async function rejectProposal(reason?: string): Promise<EditorAgentProposalDeniedEvent | null> {
    const proposal = pendingProposal.value;
    if (!proposal || proposal.status !== "pending") return null;

    error.value = null;
    auditWarning.value = null;

    let approvalAuditRecordId: string | undefined;
    try {
      approvalAuditRecordId = await notifyApproval(proposal, "denied", reason);
    } catch (caught) {
      auditWarning.value = caught instanceof Error ? caught.message : "Agent denial audit failed.";
    }

    const event: EditorAgentProposalDeniedEvent = {
      proposalId: proposal.id,
      status: "denied",
      auditRecordId: approvalAuditRecordId ?? proposal.auditRecordId,
    };

    pendingProposal.value = { ...proposal, status: "denied" };
    options.onProposalDenied?.(event);
    return event;
  }

  function reset(): void {
    activeRequestSerial += 1;
    status.value = "idle";
    applying.value = false;
    latestAudit.value = null;
    latestResponse.value = null;
    streamedAnswer.value = "";
    streamedToolCalls.value = [];
    pendingProposal.value = null;
    error.value = null;
    auditWarning.value = null;
  }

  return {
    status,
    applying,
    latestAudit,
    latestResponse,
    currentAnswer,
    currentToolCalls,
    pendingProposal,
    proposalState,
    error,
    auditWarning,
    runAudit: (prompt) => run("audit", prompt),
    runProposal: (prompt) => run("propose", prompt),
    applyProposal,
    rejectProposal,
    reset,
  };
}
