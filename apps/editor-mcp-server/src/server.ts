import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { EditorMcpLogger } from "./logger";
import type { EditorMcpServerConfig } from "./config";
import type { DocumentStore } from "./store/documentStore";
import { createTransport } from "./transports/createTransport";
import { registerEditorMcpTools } from "./tools/editorToolsAdapter";

export interface CreateEditorMcpServerOptions {
  config: EditorMcpServerConfig;
  documentStore: DocumentStore;
  logger: EditorMcpLogger;
}

export interface RunEditorMcpServerOptions {
  config: EditorMcpServerConfig;
  server: McpServer;
}

export function createEditorMcpServer(options: CreateEditorMcpServerOptions): McpServer {
  const server = new McpServer({
    name: "@ek-aiot/2d-editor-mcp-server",
    version: "0.0.0",
  });

  registerEditorMcpTools(server, {
    config: options.config,
    documentStore: options.documentStore,
    logger: options.logger,
  });
  options.logger.debug("server_created", { transport: options.config.transport });
  return server;
}

export async function runEditorMcpServer(options: RunEditorMcpServerOptions): Promise<void> {
  const transport = createTransport(options.config);
  await options.server.connect(transport);
}
