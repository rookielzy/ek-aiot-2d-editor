import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import type { EditorMcpLogger } from "../logger";
import { redactValue, toSafeClientError } from "../redaction";
import type { EditorMcpServerConfig } from "../config";
import type { DocumentStore } from "../store/documentStore";
import {
  collectRequiredBindingKeys,
  listEditorNodes,
  readEditorCapabilities,
  readEditorContext,
  readEditorDocument,
} from "./readTools";
import { createEditorChangeProposal, diffEditorDocuments } from "./proposalTools";
import { saveEditorCandidateDocument } from "./writeTools";
import { validateEditorDocument } from "./validateTools";
import { createTextSummary } from "./toolResults";

type ToolHandlerInput = Record<string, unknown>;

export interface RegisterableMcpServer {
  registerTool: (
    name: string,
    config: {
      title?: string;
      description?: string;
      inputSchema?: Record<string, z.ZodType>;
      annotations?: {
        readOnlyHint?: boolean;
        destructiveHint?: boolean;
        idempotentHint?: boolean;
        openWorldHint?: boolean;
      };
      _meta?: Record<string, unknown>;
    },
    handler: (input: ToolHandlerInput) => Promise<CallToolResult>,
  ) => unknown;
}

export interface CreateEditorMcpToolsOptions {
  documentStore: DocumentStore;
  config: EditorMcpServerConfig;
  logger: EditorMcpLogger;
}

const targetSchema = {
  documentPath: z.string().min(1).optional(),
  sessionId: z.string().min(1).optional(),
};

const readOptionsSchema = {
  ...targetSchema,
  includeDocument: z.boolean().optional(),
  selectedNodeIds: z.array(z.string()).optional(),
  mode: z.enum(["edit", "preview", "display", "unknown"]).optional(),
  runtimeDatasetVariableNames: z.array(z.string()).optional(),
};

const candidateSchema = {
  candidateDocument: z.unknown().optional(),
  candidateDocumentPath: z.string().min(1).optional(),
  candidateSessionId: z.string().min(1).optional(),
};

const proposalSchema = {
  ...targetSchema,
  ...candidateSchema,
  maxRecords: z.number().int().positive().optional(),
  title: z.string().min(1).optional(),
  rationale: z.string().min(1).optional(),
  storeCandidateSession: z.boolean().optional(),
};

function toStructuredContent(result: unknown): Record<string, unknown> {
  const redacted = redactValue(result);
  if (typeof redacted === "object" && redacted !== null && !Array.isArray(redacted)) {
    return redacted as Record<string, unknown>;
  }
  return { value: redacted };
}

function toMcpResult(toolName: string, result: unknown, isError = false): CallToolResult {
  const structuredContent = toStructuredContent(result);
  return {
    content: [{ type: "text", text: createTextSummary(toolName, structuredContent) }],
    structuredContent,
    isError,
  };
}

function createHandler(
  toolName: string,
  logger: EditorMcpLogger,
  handler: (input: ToolHandlerInput) => Promise<object> | object,
): (input: ToolHandlerInput) => Promise<CallToolResult> {
  return async (input) => {
    try {
      const result = await handler(input);
      return toMcpResult(toolName, result);
    } catch (error) {
      const safeError = toSafeClientError(error);
      logger.error("tool_error", { toolName, error: safeError });
      return toMcpResult(toolName, safeError, true);
    }
  };
}

export function registerEditorMcpTools(
  server: RegisterableMcpServer,
  options: CreateEditorMcpToolsOptions,
): void {
  const dependencies = { documentStore: options.documentStore };
  const readAnnotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
  const proposalAnnotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };

  server.registerTool(
    "read_editor_context",
    {
      title: "Read editor context",
      description: "Return a compact, prompt-safe context summary for an explicit document target.",
      inputSchema: readOptionsSchema,
      annotations: readAnnotations,
    },
    createHandler("read_editor_context", options.logger, (input) =>
      readEditorContext(dependencies, input),
    ),
  );

  server.registerTool(
    "read_editor_document",
    {
      title: "Read editor document",
      description: "Return a sanitized full editor document only when includeDocument is true.",
      inputSchema: readOptionsSchema,
      annotations: readAnnotations,
    },
    createHandler("read_editor_document", options.logger, (input) =>
      readEditorDocument(dependencies, input),
    ),
  );

  server.registerTool(
    "list_editor_nodes",
    {
      title: "List editor nodes",
      description: "Return compact node inventory and selected-node metadata.",
      inputSchema: readOptionsSchema,
      annotations: readAnnotations,
    },
    createHandler("list_editor_nodes", options.logger, (input) =>
      listEditorNodes(dependencies, input),
    ),
  );

  server.registerTool(
    "collect_required_binding_keys",
    {
      title: "Collect required binding keys",
      description: "Return binding keys required by data bindings, visual rules and pipe flow.",
      inputSchema: targetSchema,
      annotations: readAnnotations,
    },
    createHandler("collect_required_binding_keys", options.logger, (input) =>
      collectRequiredBindingKeys(dependencies, input),
    ),
  );

  server.registerTool(
    "read_editor_capabilities",
    {
      title: "Read editor tool capabilities",
      description: "Return editor agent tool metadata and MCP adapter capability flags.",
      inputSchema: {},
      annotations: readAnnotations,
    },
    createHandler("read_editor_capabilities", options.logger, () => readEditorCapabilities()),
  );

  server.registerTool(
    "validate_editor_document",
    {
      title: "Validate editor document",
      description: "Run deterministic editor validation for an explicit document target.",
      inputSchema: {
        ...targetSchema,
        datasetMappedValuePreviews: z
          .array(
            z.object({
              datasetId: z.string(),
              datasetName: z.string().optional(),
              keys: z.array(z.string()),
            }),
          )
          .optional(),
      },
      annotations: readAnnotations,
    },
    createHandler("validate_editor_document", options.logger, (input) =>
      validateEditorDocument(dependencies, input),
    ),
  );

  server.registerTool(
    "diff_editor_documents",
    {
      title: "Diff editor documents",
      description: "Compare the current document target with a candidate document target or value.",
      inputSchema: proposalSchema,
      annotations: proposalAnnotations,
    },
    createHandler("diff_editor_documents", options.logger, (input) =>
      diffEditorDocuments(dependencies, input),
    ),
  );

  server.registerTool(
    "create_editor_change_proposal",
    {
      title: "Create editor change proposal",
      description:
        "Package a candidate document as a reviewable proposal without mutating the source.",
      inputSchema: proposalSchema,
      annotations: proposalAnnotations,
    },
    createHandler("create_editor_change_proposal", options.logger, (input) =>
      createEditorChangeProposal(dependencies, input),
    ),
  );

  if (options.config.allowWrite) {
    server.registerTool(
      "save_editor_candidate_document",
      {
        title: "Save editor candidate document",
        description:
          "Atomically write a candidate document when write mode and baseline guard are enabled.",
        inputSchema: {
          documentPath: z.string().min(1),
          baselineHash: z.string().min(1),
          outputPath: z.string().min(1).optional(),
          ...candidateSchema,
        },
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      createHandler("save_editor_candidate_document", options.logger, (input) =>
        saveEditorCandidateDocument(
          { documentStore: options.documentStore, allowWrite: options.config.allowWrite },
          input,
        ),
      ),
    );
  }
}
