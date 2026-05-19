import { existsSync, realpathSync, statSync } from "node:fs";
import path from "node:path";

import { McpServerSafeError } from "./redaction";
import type { LogLevel } from "./logger";

export type EditorMcpTransport = "stdio";

export interface EditorMcpServerConfig {
  transport: EditorMcpTransport;
  allowedRoots: string[];
  maxDocumentBytes: number;
  allowWrite: boolean;
  logLevel: LogLevel;
}

export type ConfigParseResult =
  | { ok: true; config: EditorMcpServerConfig }
  | { ok: false; error: McpServerSafeError };

const DEFAULT_MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
const LOG_LEVELS = new Set<LogLevel>(["debug", "info", "warn", "error", "silent"]);

function readFlagValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) {
    throw new McpServerSafeError("invalid-config", `${flag} requires a value`);
  }
  return value;
}

function splitPathList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(path.delimiter)
    .flatMap((item) => item.split(","))
    .flatMap((item) => (path.delimiter === ":" ? item.split(";") : [item]))
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeAllowedRoots(rawRoots: readonly string[], cwd: string): string[] {
  const roots = rawRoots.length > 0 ? rawRoots : [cwd];
  const normalized = roots.map((root) => {
    const absolute = path.resolve(cwd, root);
    if (!existsSync(absolute)) {
      throw new McpServerSafeError("invalid-allowed-root", "Allowed root does not exist", {
        root: absolute,
      });
    }
    const stat = statSync(absolute);
    if (!stat.isDirectory()) {
      throw new McpServerSafeError("invalid-allowed-root", "Allowed root must be a directory", {
        root: absolute,
      });
    }
    return realpathSync(absolute);
  });
  return Array.from(new Set(normalized));
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return /^(1|true|yes|on)$/i.test(value);
}

function parsePositiveInteger(value: string | undefined, fallback: number, label: string): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new McpServerSafeError("invalid-config", `${label} must be a positive integer`);
  }
  return parsed;
}

function parseLogLevel(value: string | undefined): LogLevel {
  if (!value) return "info";
  if (LOG_LEVELS.has(value as LogLevel)) return value as LogLevel;
  throw new McpServerSafeError("invalid-config", "Invalid log level");
}

export function parseServerConfig(
  argv: readonly string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
  cwd = process.cwd(),
): ConfigParseResult {
  try {
    let transport = env.EDITOR_MCP_TRANSPORT ?? "stdio";
    const roots = splitPathList(env.EDITOR_MCP_ALLOWED_ROOTS);
    let maxDocumentBytes = parsePositiveInteger(
      env.EDITOR_MCP_MAX_DOCUMENT_BYTES,
      DEFAULT_MAX_DOCUMENT_BYTES,
      "EDITOR_MCP_MAX_DOCUMENT_BYTES",
    );
    let allowWrite = parseBoolean(env.EDITOR_MCP_ALLOW_WRITE, false);
    let logLevel = parseLogLevel(env.EDITOR_MCP_LOG_LEVEL);

    for (let index = 0; index < argv.length; index += 1) {
      const arg = argv[index];
      if (arg === "--transport") {
        transport = readFlagValue(argv, index, arg);
        index += 1;
      } else if (arg === "--allowed-root") {
        roots.push(readFlagValue(argv, index, arg));
        index += 1;
      } else if (arg === "--allowed-roots") {
        roots.push(...splitPathList(readFlagValue(argv, index, arg)));
        index += 1;
      } else if (arg === "--max-document-bytes") {
        maxDocumentBytes = parsePositiveInteger(
          readFlagValue(argv, index, arg),
          DEFAULT_MAX_DOCUMENT_BYTES,
          arg,
        );
        index += 1;
      } else if (arg === "--allow-write") {
        allowWrite = true;
      } else if (arg === "--log-level") {
        logLevel = parseLogLevel(readFlagValue(argv, index, arg));
        index += 1;
      } else {
        throw new McpServerSafeError("invalid-config", `Unknown argument: ${arg}`);
      }
    }

    if (transport !== "stdio") {
      throw new McpServerSafeError("unsupported-transport", "Only stdio transport is supported");
    }

    return {
      ok: true,
      config: {
        transport,
        allowedRoots: normalizeAllowedRoots(roots, cwd),
        maxDocumentBytes,
        allowWrite,
        logLevel,
      },
    };
  } catch (error) {
    if (error instanceof McpServerSafeError) return { ok: false, error };
    return {
      ok: false,
      error: new McpServerSafeError("invalid-config", "Unable to parse server config"),
    };
  }
}
