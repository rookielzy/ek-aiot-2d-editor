import { createPinia, setActivePinia } from "pinia";

import { createEditorStore } from "../stores/editor.store";
import type { EditorStore } from "../stores/editor.store";
import type { EditorAgentProposal, EditorAgentResponse } from "../types/agent";
import {
  CanvasSizeMode,
  EditorSchemaVersion,
  RuntimeHttpDatasetMethod,
  type EditorDocument,
  type NodeInstance,
} from "../types/schema";

export function createTestEditorStore(id = `agent-test-${crypto.randomUUID()}`): EditorStore {
  setActivePinia(createPinia());
  return createEditorStore(id)();
}

export function buildNode(params: Partial<NodeInstance> & { id: string }): NodeInstance {
  return {
    id: params.id,
    type: params.type ?? "rect",
    name: params.name ?? params.id,
    visual: {
      x: params.visual?.x ?? 0,
      y: params.visual?.y ?? 0,
      width: params.visual?.width ?? 120,
      height: params.visual?.height ?? 80,
      rotation: params.visual?.rotation ?? 0,
      zIndex: params.visual?.zIndex ?? 0,
      scaleX: params.visual?.scaleX ?? 1,
      scaleY: params.visual?.scaleY ?? 1,
      opacity: params.visual?.opacity ?? 1,
      visible: params.visual?.visible ?? true,
      fill: params.visual?.fill ?? "#ffffff",
      stroke: params.visual?.stroke ?? "#0f172a",
      strokeWidth: params.visual?.strokeWidth ?? 1,
    },
    businessData: params.businessData ?? {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
    runtimeStyle: params.runtimeStyle,
    geometryData: params.geometryData,
  };
}

export function buildDocument(params: Partial<EditorDocument> = {}): EditorDocument {
  return {
    schemaVersion: params.schemaVersion ?? EditorSchemaVersion,
    canvas: params.canvas ?? {
      sizeMode: CanvasSizeMode.FIXED,
      fixedSize: { width: 1024, height: 768 },
      backgroundColor: "#ffffff",
      grid: { enabled: true, size: 20, color: "#e2e8f0", opacity: 0.5, strokeWidth: 1 },
    },
    nodes: params.nodes ?? [buildNode({ id: "node-1", name: "Pump" })],
    ...(params.runtimeDatasets ? { runtimeDatasets: params.runtimeDatasets } : {}),
  };
}

export function buildDocumentWithDataset(): EditorDocument {
  return buildDocument({
    runtimeDatasets: [
      {
        id: "dataset-1",
        name: "Runtime API",
        enabled: true,
        request: {
          method: RuntimeHttpDatasetMethod.POST,
          url: "/api/runtime/${tenant}",
          query: [{ id: "q-1", key: "site", value: "${siteId}", enabled: true }],
          headers: [{ id: "h-1", key: "Authorization", value: "Bearer ${token}", enabled: true }],
          bodyJson: '{"scope":"${scope}"}',
          includeRequiredKeys: true,
          requiredKeysParamName: "keys",
          intervalMs: 5000,
          timeoutMs: 3000,
        },
        mapping: { mode: "v1" },
      },
    ],
  });
}

export function buildProposal(params: {
  id?: string;
  candidateDocument?: EditorDocument;
  baseDocumentHash?: string;
  risk?: EditorAgentProposal["risk"];
}): EditorAgentProposal {
  return {
    id: params.id ?? "proposal-1",
    status: "pending",
    risk: params.risk ?? "medium",
    candidateDocument: params.candidateDocument,
    baseDocumentHash: params.baseDocumentHash,
    summary: {
      title: "Update canvas",
      rationale: "Align node names",
      requiresApproval: true,
      canApplyLive: false,
      diff: {
        records: [
          {
            id: "nodeName-1",
            kind: "nodeName",
            path: "nodes.node-1.name",
            affected: [{ kind: "node", id: "node-1", label: "Pump" }],
            beforeSummary: "Pump",
            afterSummary: "Pump A",
            risk: params.risk ?? "medium",
            requiresReview: true,
          },
        ],
        summary: {
          total: 1,
          highRiskCount: params.risk === "high" ? 1 : 0,
          destructiveCount: 0,
          truncated: false,
          omittedCount: 0,
        },
      },
    },
  };
}

export function successResponse(
  kind: "audit" | "propose" | "approval_response",
  proposal?: EditorAgentProposal,
): EditorAgentResponse {
  return {
    ok: true,
    kind,
    answer: "ok",
    auditRecordId: `audit-${kind}`,
    issues: [],
    ...(proposal ? { proposal } : {}),
    toolCalls: [],
  };
}
