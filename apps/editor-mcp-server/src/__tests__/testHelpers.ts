import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createLogger } from "../logger";
import { createDocumentStore } from "../store/documentStore";
import type { EditorMcpServerConfig } from "../config";

export const fixtureDir = fileURLToPath(new URL("../__fixtures__/", import.meta.url));
export const validFixturePath = path.join(fixtureDir, "valid-document.json");
export const invalidFixturePath = path.join(fixtureDir, "invalid-document.json");

export function readFixtureDocument(): unknown {
  return JSON.parse(readFileSync(validFixturePath, "utf8")) as unknown;
}

export function createTempRoot(): string {
  return mkdtempSync(path.join(tmpdir(), "editor-mcp-server-"));
}

export function writeTempDocument(root: string, fileName = "document.json"): string {
  const target = path.join(root, fileName);
  writeFileSync(target, readFileSync(validFixturePath, "utf8"));
  return target;
}

export function createTestConfig(
  overrides: Partial<EditorMcpServerConfig> = {},
): EditorMcpServerConfig {
  return {
    transport: "stdio",
    allowedRoots: [fixtureDir],
    maxDocumentBytes: 2 * 1024 * 1024,
    allowWrite: false,
    logLevel: "silent",
    ...overrides,
  };
}

export function createSilentLogger() {
  return createLogger({ level: "silent" });
}

export function createFixtureStore(
  overrides: { allowWrite?: boolean; allowedRoots?: string[] } = {},
) {
  return createDocumentStore({
    allowedRoots: overrides.allowedRoots ?? [fixtureDir],
    maxDocumentBytes: 2 * 1024 * 1024,
    allowWrite: overrides.allowWrite ?? false,
  });
}

export function getStructuredContent(result: unknown): Record<string, unknown> {
  const record = result as { structuredContent?: Record<string, unknown> };
  return record.structuredContent ?? {};
}
