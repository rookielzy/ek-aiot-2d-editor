import { buildEditorAgentContext, diffEditorDocuments } from "@ek-aiot/2d-editor-agent";
import { parseEditorDocumentJson } from "@ek-aiot/2d-editor-core";
import type { AgentDocumentDiffResult } from "@ek-aiot/2d-editor-agent";
import type {
  EditorDocument,
  EditorMode,
  EditorModeType,
  MaterialItem,
} from "@ek-aiot/2d-editor-core";
import { useCallback, useEffect, useRef, useState } from "react";

import { ApplyDocumentHistoryPolicy } from "../controller/editorController";
import type {
  ReactEditorAgentApprovalResponse,
  ReactEditorAgentAuditCompleteEvent,
  ReactEditorAgentErrorEvent,
  ReactEditorAgentPendingProposal,
  ReactEditorAgentProposal,
  ReactEditorAgentProposalAppliedEvent,
  ReactEditorAgentProposalApplyState,
  ReactEditorAgentProposalDeniedEvent,
  ReactEditorAgentRequest,
  ReactEditorAgentRequestKind,
  ReactEditorAgentRuntime,
  ReactEditorAgentStatus,
} from "../types/agent";
import type { ReactEditorAgentAuditResult, ReactEditorAgentMaterialSummary } from "../types/agent";

type AgentSessionActiveRequest = ReactEditorAgentRequestKind | null;

type ApplyDocumentFn = (
  document: EditorDocument,
  options: { source: "user"; historyPolicy: typeof ApplyDocumentHistoryPolicy.CHECKPOINT },
) => void;

export interface UseEditorAgentSessionOptions {
  runtime: ReactEditorAgentRuntime;
  getDocument: () => EditorDocument;
  getSelectedNodeIds: () => readonly string[];
  getMaterials: () => readonly MaterialItem[];
  getMode: () => EditorMode;
  getRuntimeDatasetVariableNames: () => readonly string[];
  getRequiredBindingKeys: () => readonly string[];
  applyDocument?: ApplyDocumentFn;
  onError?: (event: ReactEditorAgentErrorEvent) => void;
  onAuditComplete?: (event: ReactEditorAgentAuditCompleteEvent) => void;
  onProposalApplied?: (event: ReactEditorAgentProposalAppliedEvent) => void;
  onProposalDenied?: (event: ReactEditorAgentProposalDeniedEvent) => void;
}

export interface UseEditorAgentSessionState {
  status: ReactEditorAgentStatus;
  activeRequest: AgentSessionActiveRequest;
  error: string | null;
  latestAudit: ReactEditorAgentAuditResult | null;
  pendingProposal: ReactEditorAgentPendingProposal | null;
  applying: boolean;
  applyError: string | null;
  approvalWarning: string | null;
  lastApprovalResponse: ReactEditorAgentApprovalResponse | null;
}

export interface UseEditorAgentSessionResult extends UseEditorAgentSessionState {
  runAudit: () => Promise<void>;
  requestProposal: (prompt: string) => Promise<void>;
  applyProposal: () => Promise<boolean>;
  rejectProposal: (reason?: string) => Promise<boolean>;
  resetError: () => void;
  clearProposal: () => void;
  buildRequest: (kind: ReactEditorAgentRequestKind, prompt?: string) => ReactEditorAgentRequest;
  getPendingProposalApplyState: () => ReactEditorAgentProposalApplyState;
}

function createEmptyDiff(): AgentDocumentDiffResult {
  return {
    records: [],
    summary: {
      total: 0,
      highRiskCount: 0,
      destructiveCount: 0,
      truncated: false,
      omittedCount: 0,
    },
  };
}

function uniqueSorted(values: readonly string[]): string[] {
  return [
    ...new Set(values.map((value) => value.trim()).filter((value) => value.length > 0)),
  ].sort();
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function cloneDocument(document: EditorDocument): EditorDocument {
  const serialized = JSON.stringify(document);
  const parsed = parseEditorDocumentJson(serialized);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value;
}

function sortJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => sortJsonValue(item));
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, sortJsonValue(record[key])]),
    );
  }
  return value;
}

export function hashEditorAgentDocument(document: EditorDocument): string {
  return JSON.stringify(sortJsonValue(document));
}

function validateCandidateDocument(document: EditorDocument | undefined): {
  valid: boolean;
  document?: EditorDocument;
  error?: string;
} {
  if (!document) return { valid: false, error: "缺少候选文档" };

  try {
    const cloned = cloneDocument(document);
    return { valid: true, document: cloned };
  } catch (error) {
    return { valid: false, error: getErrorMessage(error, "候选文档格式无效") };
  }
}

function summarizeMaterials(materials: readonly MaterialItem[]): ReactEditorAgentMaterialSummary[] {
  return materials.map((item) => ({
    type: item.type,
    name: item.name,
    category: item.category,
    dimensions: {
      width: item.defaultVisual.width,
      height: item.defaultVisual.height,
    },
    renderType: item.defaultVisual.renderType,
  }));
}

function createRequestContext(options: UseEditorAgentSessionOptions) {
  const document = cloneDocument(options.getDocument());
  const selectedNodeIds = uniqueSorted([...options.getSelectedNodeIds()]);
  const materials = [...options.getMaterials()];
  const mode = options.getMode() as EditorModeType;
  const runtimeDatasetVariableNames = uniqueSorted([...options.getRuntimeDatasetVariableNames()]);
  const requiredBindingKeys = uniqueSorted([...options.getRequiredBindingKeys()]);

  return {
    document,
    selectedNodeIds,
    materials: summarizeMaterials(materials),
    mode,
    runtimeDatasetVariableNames,
    requiredBindingKeys,
    summary: buildEditorAgentContext({
      document,
      selectedNodeIds,
      materials,
      mode,
      runtimeDatasetVariableNames,
    }),
  };
}

function normalizeProposal(
  proposal: ReactEditorAgentProposal,
  baselineDocument: EditorDocument,
): ReactEditorAgentPendingProposal {
  const baselineHash = hashEditorAgentDocument(baselineDocument);
  const candidateValidation = validateCandidateDocument(proposal.candidateDocument);
  const candidateDocument = candidateValidation.document;
  const candidateHash = candidateDocument ? hashEditorAgentDocument(candidateDocument) : undefined;
  const diff =
    proposal.diff ??
    (candidateDocument
      ? diffEditorDocuments({ currentDocument: baselineDocument, candidateDocument })
      : createEmptyDiff());

  return {
    ...proposal,
    candidateDocument,
    affected: proposal.affected,
    status: "pending",
    baselineDocument,
    baselineHash,
    candidateHash,
    candidateValidation: {
      valid: candidateValidation.valid,
      error: candidateValidation.error,
    },
    diff,
  };
}

function initialState(): UseEditorAgentSessionState {
  return {
    status: "idle",
    activeRequest: null,
    error: null,
    latestAudit: null,
    pendingProposal: null,
    applying: false,
    applyError: null,
    approvalWarning: null,
    lastApprovalResponse: null,
  };
}

export function useEditorAgentSession(
  options: UseEditorAgentSessionOptions,
): UseEditorAgentSessionResult {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const [state, setState] = useState<UseEditorAgentSessionState>(() => initialState());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestSeqRef.current += 1;
    };
  }, []);

  const emitError = useCallback((event: ReactEditorAgentErrorEvent): void => {
    optionsRef.current.onError?.(event);
  }, []);

  const buildRequest = useCallback(
    (kind: ReactEditorAgentRequestKind, prompt?: string): ReactEditorAgentRequest => ({
      kind,
      prompt,
      context: createRequestContext(optionsRef.current),
    }),
    [],
  );

  const runAudit = useCallback(async (): Promise<void> => {
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    setState((current) => ({
      ...current,
      status: "loading",
      activeRequest: "audit",
      error: null,
      applyError: null,
      approvalWarning: null,
    }));

    try {
      const request = buildRequest("audit");
      const response = await optionsRef.current.runtime.run(request);
      if (!mountedRef.current || requestSeqRef.current !== seq) return;
      if (response.kind !== "audit") throw new Error("Agent runtime 返回了非 audit 响应");

      setState((current) => ({
        ...current,
        status: "success",
        activeRequest: null,
        latestAudit: response.audit,
        error: null,
      }));
      optionsRef.current.onAuditComplete?.({ audit: response.audit });
    } catch (error) {
      if (!mountedRef.current || requestSeqRef.current !== seq) return;
      const message = getErrorMessage(error, "Agent 质检失败");
      setState((current) => ({
        ...current,
        status: "error",
        activeRequest: null,
        error: message,
      }));
      emitError({ kind: "audit", message });
    }
  }, [buildRequest, emitError]);

  const requestProposal = useCallback(
    async (prompt: string): Promise<void> => {
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      setState((current) => ({
        ...current,
        status: "loading",
        activeRequest: "proposal",
        error: null,
        applyError: null,
        approvalWarning: null,
      }));

      try {
        const request = buildRequest("proposal", prompt);
        const baselineDocument = request.context.document;
        const response = await optionsRef.current.runtime.run(request);
        if (!mountedRef.current || requestSeqRef.current !== seq) return;
        if (response.kind !== "proposal") throw new Error("Agent runtime 返回了非 proposal 响应");

        setState((current) => ({
          ...current,
          status: "success",
          activeRequest: null,
          pendingProposal: normalizeProposal(response.proposal, baselineDocument),
          error: null,
        }));
      } catch (error) {
        if (!mountedRef.current || requestSeqRef.current !== seq) return;
        const message = getErrorMessage(error, "Agent 生成变更失败");
        setState((current) => ({
          ...current,
          status: "error",
          activeRequest: null,
          error: message,
        }));
        emitError({ kind: "proposal", message });
      }
    },
    [buildRequest, emitError],
  );

  const getPendingProposalApplyState = useCallback((): ReactEditorAgentProposalApplyState => {
    const proposal = state.pendingProposal;
    if (!proposal) return { canApply: false, reason: "没有待确认变更" };
    if (proposal.status !== "pending") return { canApply: false, reason: "变更已处理" };
    if (optionsRef.current.getMode() !== "edit") {
      return { canApply: false, reason: "当前模式只读，不能应用变更" };
    }
    if (!proposal.candidateDocument || !proposal.candidateValidation.valid) {
      return { canApply: false, reason: proposal.candidateValidation.error ?? "候选文档无效" };
    }
    if (proposal.diff.summary.total === 0) {
      return { canApply: false, reason: "候选文档没有可应用的变化" };
    }

    const currentHash = hashEditorAgentDocument(optionsRef.current.getDocument());
    if (currentHash !== proposal.baselineHash) {
      return { canApply: false, reason: "当前文档已变化，请重新生成 proposal" };
    }

    return { canApply: true };
  }, [state.pendingProposal]);

  const recordApproval = useCallback(
    async (response: ReactEditorAgentApprovalResponse): Promise<string | null> => {
      try {
        await optionsRef.current.runtime.respondToApproval?.(response);
        return null;
      } catch (error) {
        return getErrorMessage(error, "Agent approval hook 失败");
      }
    },
    [],
  );

  const applyProposal = useCallback(async (): Promise<boolean> => {
    const proposal = state.pendingProposal;
    if (!proposal) return false;

    const applyState = getPendingProposalApplyState();
    if (!applyState.canApply) {
      const message = applyState.reason ?? "不能应用当前 proposal";
      setState((current) => ({ ...current, applyError: message }));
      emitError({ kind: "apply", message });
      return false;
    }

    if (!optionsRef.current.applyDocument || !proposal.candidateDocument) {
      const message = "缺少应用文档的 controller 边界";
      setState((current) => ({ ...current, applyError: message }));
      emitError({ kind: "apply", message });
      return false;
    }

    setState((current) => ({ ...current, applying: true, applyError: null }));
    try {
      optionsRef.current.applyDocument(proposal.candidateDocument, {
        source: "user",
        historyPolicy: ApplyDocumentHistoryPolicy.CHECKPOINT,
      });

      const approvalResponse: ReactEditorAgentApprovalResponse = {
        proposalId: proposal.id,
        approved: true,
        mode: optionsRef.current.getMode() as EditorModeType,
        baselineHash: proposal.baselineHash,
        candidateHash: proposal.candidateHash,
      };
      const warning = await recordApproval(approvalResponse);
      if (!mountedRef.current) return true;

      setState((current) => ({
        ...current,
        applying: false,
        applyError: null,
        approvalWarning: warning,
        lastApprovalResponse: approvalResponse,
        pendingProposal:
          current.pendingProposal?.id === proposal.id
            ? { ...current.pendingProposal, status: "applied" }
            : current.pendingProposal,
      }));

      optionsRef.current.onProposalApplied?.({
        proposalId: proposal.id,
        summary: proposal.summary,
        risk: proposal.risk,
        diffSummary: proposal.diff.summary,
      });
      if (warning) emitError({ kind: "approval", message: warning });
      return true;
    } catch (error) {
      const message = getErrorMessage(error, "应用 Agent proposal 失败");
      setState((current) => ({
        ...current,
        applying: false,
        applyError: message,
      }));
      emitError({ kind: "apply", message });
      return false;
    }
  }, [emitError, getPendingProposalApplyState, recordApproval, state.pendingProposal]);

  const rejectProposal = useCallback(
    async (reason?: string): Promise<boolean> => {
      const proposal = state.pendingProposal;
      if (!proposal || proposal.status !== "pending") return false;

      const approvalResponse: ReactEditorAgentApprovalResponse = {
        proposalId: proposal.id,
        approved: false,
        mode: optionsRef.current.getMode() as EditorModeType,
        reason,
        baselineHash: proposal.baselineHash,
        candidateHash: proposal.candidateHash,
      };
      const warning = await recordApproval(approvalResponse);
      if (!mountedRef.current) return true;

      setState((current) => ({
        ...current,
        approvalWarning: warning,
        lastApprovalResponse: approvalResponse,
        pendingProposal:
          current.pendingProposal?.id === proposal.id
            ? { ...current.pendingProposal, status: "denied" }
            : current.pendingProposal,
      }));
      optionsRef.current.onProposalDenied?.({ proposalId: proposal.id, reason });
      if (warning) emitError({ kind: "approval", message: warning });
      return true;
    },
    [emitError, recordApproval, state.pendingProposal],
  );

  const resetError = useCallback((): void => {
    setState((current) => ({
      ...current,
      error: null,
      applyError: null,
      approvalWarning: null,
      status: current.status === "error" ? "idle" : current.status,
    }));
  }, []);

  const clearProposal = useCallback((): void => {
    setState((current) => ({ ...current, pendingProposal: null, applyError: null }));
  }, []);

  return {
    ...state,
    runAudit,
    requestProposal,
    applyProposal,
    rejectProposal,
    resetError,
    clearProposal,
    buildRequest,
    getPendingProposalApplyState,
  };
}
