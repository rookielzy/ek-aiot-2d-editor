export interface EditorMcpStdioCommandOptions {
  cwd?: string;
  allowedRoot: string;
}

export interface EditorMcpStdioCommand {
  command: string;
  args: string[];
  cwd?: string;
  stderr: "pipe";
}

export interface ValidateEditorDocumentToolResult {
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export interface EditorMcpClientLike {
  callTool: (params: {
    name: "validate_editor_document";
    arguments: {
      documentPath: string;
    };
  }) => Promise<ValidateEditorDocumentToolResult>;
}

export function createEditorMcpStdioCommand(
  options: EditorMcpStdioCommandOptions,
): EditorMcpStdioCommand {
  return {
    command: "pnpm",
    args: ["-C", "apps/editor-mcp-server", "dev", "--", "--allowed-root", options.allowedRoot],
    cwd: options.cwd,
    stderr: "pipe",
  };
}

export async function validateEditorDocumentViaMcp(
  client: EditorMcpClientLike,
  documentPath: string,
): Promise<Record<string, unknown> | undefined> {
  const result = await client.callTool({
    name: "validate_editor_document",
    arguments: {
      documentPath,
    },
  });

  if (result.isError) {
    throw new Error("validate_editor_document returned an MCP error");
  }

  return result.structuredContent;
}
