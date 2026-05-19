#!/usr/bin/env node
import { pathToFileURL } from "node:url";

import { createLogger } from "./logger";
import { createDocumentStore } from "./store/documentStore";
import { parseServerConfig } from "./config";
import { createEditorMcpServer, runEditorMcpServer } from "./server";
import { toSafeClientError } from "./redaction";

export { parseServerConfig } from "./config";
export { createLogger } from "./logger";
export { createEditorMcpServer, runEditorMcpServer } from "./server";
export { createDocumentStore } from "./store/documentStore";
export type {
  DocumentCandidateInput,
  DocumentSource,
  DocumentStore,
  LoadedDocument,
} from "./store/documentStore";

async function main(): Promise<void> {
  const configResult = parseServerConfig();
  const logger = createLogger({
    level: configResult.ok ? configResult.config.logLevel : "error",
  });

  if (!configResult.ok) {
    logger.error("startup_config_error", toSafeClientError(configResult.error));
    process.exitCode = 1;
    return;
  }

  const documentStore = createDocumentStore({
    allowedRoots: configResult.config.allowedRoots,
    maxDocumentBytes: configResult.config.maxDocumentBytes,
    allowWrite: configResult.config.allowWrite,
  });
  const server = createEditorMcpServer({ config: configResult.config, documentStore, logger });

  try {
    await runEditorMcpServer({ config: configResult.config, server });
  } catch (error) {
    logger.error("startup_error", toSafeClientError(error));
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main();
}
