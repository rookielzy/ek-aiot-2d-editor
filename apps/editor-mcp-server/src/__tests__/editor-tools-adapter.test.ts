import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it } from "vitest";

import { createLogger } from "../logger";
import { McpServerSafeError } from "../redaction";
import { registerEditorMcpTools } from "../tools/editorToolsAdapter";
import type { RegisterableMcpServer } from "../tools/editorToolsAdapter";
import {
  createFixtureStore,
  createTestConfig,
  getStructuredContent,
  validFixturePath,
} from "./testHelpers";

interface RegisteredTool {
  name: string;
  config: {
    title?: string;
    description?: string;
    inputSchema?: Record<string, unknown>;
  };
  handler: (input: Record<string, unknown>) => Promise<CallToolResult>;
}

function createFakeServer(): { server: RegisterableMcpServer; tools: RegisteredTool[] } {
  const tools: RegisteredTool[] = [];
  return {
    tools,
    server: {
      registerTool: (name, config, handler) => {
        tools.push({ name, config, handler });
      },
    },
  };
}

describe("editor MCP tool adapter", () => {
  it("registers read, validate and proposal tools with stable names", () => {
    const fake = createFakeServer();

    registerEditorMcpTools(fake.server, {
      config: createTestConfig(),
      documentStore: createFixtureStore(),
      logger: createLogger({ level: "silent" }),
    });

    expect(fake.tools.map((tool) => tool.name)).toEqual([
      "read_editor_context",
      "read_editor_document",
      "list_editor_nodes",
      "collect_required_binding_keys",
      "read_editor_capabilities",
      "validate_editor_document",
      "diff_editor_documents",
      "create_editor_change_proposal",
    ]);
    expect(fake.tools.every((tool) => tool.config.description && tool.config.inputSchema)).toBe(
      true,
    );
  });

  it("registers the write tool only when allowWrite is enabled", () => {
    const fake = createFakeServer();

    registerEditorMcpTools(fake.server, {
      config: createTestConfig({ allowWrite: true }),
      documentStore: createFixtureStore({ allowWrite: true }),
      logger: createLogger({ level: "silent" }),
    });

    expect(fake.tools.map((tool) => tool.name)).toContain("save_editor_candidate_document");
  });

  it("returns typed target errors without throwing through the MCP handler", async () => {
    const fake = createFakeServer();
    registerEditorMcpTools(fake.server, {
      config: createTestConfig(),
      documentStore: createFixtureStore(),
      logger: createLogger({ level: "silent" }),
    });
    const tool = fake.tools.find((item) => item.name === "validate_editor_document");

    const result = await tool?.handler({});

    expect(result?.isError).toBe(true);
    expect(getStructuredContent(result).code).toBe("invalid-document-target");
  });

  it("redacts Unit 1 or store failures before returning tool errors", async () => {
    const fake = createFakeServer();
    const stderr: string[] = [];
    registerEditorMcpTools(fake.server, {
      config: createTestConfig(),
      documentStore: {
        load: () => {
          throw new McpServerSafeError("boom", "Bearer abc1234567890abc1234567890abc1234567890");
        },
        createSession: createFixtureStore().createSession,
        loadCandidate: createFixtureStore().loadCandidate,
        write: createFixtureStore().write,
      },
      logger: createLogger({ level: "error", stderr: { write: (chunk) => stderr.push(chunk) } }),
    });
    const tool = fake.tools.find((item) => item.name === "validate_editor_document");

    const result = await tool?.handler({ documentPath: validFixturePath });
    const text = JSON.stringify({ result, stderr });

    expect(result?.isError).toBe(true);
    expect(text).not.toContain("abc1234567890abc1234567890abc1234567890");
  });
});
