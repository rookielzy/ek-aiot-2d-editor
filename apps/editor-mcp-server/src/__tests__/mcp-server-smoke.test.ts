import { PassThrough } from "node:stream";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { describe, expect, it } from "vitest";

import { parseServerConfig } from "../config";
import { createLogger } from "../logger";
import { createEditorMcpServer } from "../server";
import { createDocumentStore } from "../store/documentStore";
import { createStdioTransport } from "../transports/createStdioTransport";
import { createTestConfig, fixtureDir, readFixtureDocument, validFixturePath } from "./testHelpers";

function structured(result: unknown): Record<string, unknown> {
  return (result as { structuredContent?: Record<string, unknown> }).structuredContent ?? {};
}

describe("MCP server smoke", () => {
  it("parses default and explicit server config", () => {
    const defaultConfig = parseServerConfig([], {}, fixtureDir);
    const explicitConfig = parseServerConfig(
      ["--allowed-root", fixtureDir, "--max-document-bytes", "4096", "--log-level", "error"],
      {},
      fixtureDir,
    );
    const unsupported = parseServerConfig(["--transport", "http"], {}, fixtureDir);

    expect(defaultConfig.ok && defaultConfig.config.transport).toBe("stdio");
    expect(defaultConfig.ok && defaultConfig.config.allowWrite).toBe(false);
    expect(explicitConfig.ok && explicitConfig.config.maxDocumentBytes).toBe(4096);
    expect(unsupported.ok).toBe(false);
  });

  it("creates stdio transport without writing startup diagnostics to stdout", () => {
    const stdout = new PassThrough();
    const chunks: Buffer[] = [];
    stdout.on("data", (chunk: Buffer) => chunks.push(chunk));

    const transport = new StdioServerTransport(new PassThrough(), stdout);
    const appTransport = createStdioTransport();

    expect(transport).toBeInstanceOf(StdioServerTransport);
    expect(appTransport).toBeInstanceOf(StdioServerTransport);
    expect(Buffer.concat(chunks).toString("utf8")).toBe("");
  });

  it("discovers and invokes tools through a real MCP client/server pair", async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const config = createTestConfig({ allowedRoots: [fixtureDir] });
    const server = createEditorMcpServer({
      config,
      documentStore: createDocumentStore({
        allowedRoots: [fixtureDir],
        maxDocumentBytes: config.maxDocumentBytes,
        allowWrite: false,
      }),
      logger: createLogger({ level: "silent" }),
    });
    const client = new Client({ name: "editor-mcp-test-client", version: "0.0.0" });

    await server.connect(serverTransport);
    await client.connect(clientTransport);

    try {
      const tools = await client.listTools();
      expect(tools.tools.map((tool) => tool.name)).toContain("validate_editor_document");
      expect(tools.tools.map((tool) => tool.name)).not.toContain("save_editor_candidate_document");

      const validation = await client.callTool({
        name: "validate_editor_document",
        arguments: { documentPath: validFixturePath },
      });
      expect(structured(validation).ok).toBe(true);

      const candidate = readFixtureDocument() as { nodes: { name: string }[] };
      candidate.nodes[0].name = "Smoke Candidate";
      const proposal = await client.callTool({
        name: "create_editor_change_proposal",
        arguments: { documentPath: validFixturePath, candidateDocument: candidate },
      });
      expect(structured(proposal).status).toBe("pending-review");

      const missing = await client.callTool({
        name: "validate_editor_document",
        arguments: { documentPath: "missing.json" },
      });
      expect(missing.isError).toBe(true);
      expect(structured(missing).code).toBe("document-not-found");
    } finally {
      await client.close();
      await server.close();
    }
  });
});
