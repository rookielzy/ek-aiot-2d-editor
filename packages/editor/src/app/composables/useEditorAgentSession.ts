import { computed, ref, type ComputedRef, type Ref } from "vue";

import { extractRuntimeDatasetPlaceholders } from "@ek-aiot/2d-editor-core";

import { EditorMode, type EditorMode as EditorModeValue } from "../../types/interaction";
import type { EditorDocument, MaterialItem } from "../../types/schema";
import type { EditorStore } from "../../stores/editor.store";
import type {
  EditorAgentApprovalResponseRequest,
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
  EditorAgentSuccessResponse,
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
  return JSON.parse(JSON.stringify(document)) as EditorDocument;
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

function isEditorDocumentLike(value: unknown): value is EditorDocument {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<EditorDocument>;
  return (
    typeof record.schemaVersion === "number" &&
    Boolean(record.canvas) &&
    typeof record.canvas === "object" &&
    Array.isArray(record.nodes)
  );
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

  const malformed =
    !isEditorDocumentLike(proposal.candidateDocument) ||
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
  const pendingProposal = ref<EditorAgentSessionProposal | null>(null);
  const error = ref<EditorAgentError | null>(null);
  const auditWarning = ref<string | null>(null);
  let activeRequestSerial = 0;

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

    status.value = "loading";
    error.value = null;
    auditWarning.value = null;

    try {
      const response = await runtime.run(request);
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
        pendingProposal.value = {
          ...response.proposal,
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
    if (!currentState.canApply || !isEditorDocumentLike(proposal.candidateDocument)) {
      error.value = {
        code: `proposal_${currentState.reason}`,
        message: `Proposal cannot be applied: ${currentState.reason}.`,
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
      store.applyDocument(proposal.candidateDocument);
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
    pendingProposal.value = null;
    error.value = null;
    auditWarning.value = null;
  }

  return {
    status,
    applying,
    latestAudit,
    latestResponse,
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
