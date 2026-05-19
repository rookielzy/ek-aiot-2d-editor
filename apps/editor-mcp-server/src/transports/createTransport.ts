import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

import { assertNever } from "../redaction";
import type { EditorMcpServerConfig } from "../config";
import { createStdioTransport } from "./createStdioTransport";

export function createTransport(config: EditorMcpServerConfig): Transport {
  if (config.transport === "stdio") return createStdioTransport();
  return assertNever(config.transport);
}
