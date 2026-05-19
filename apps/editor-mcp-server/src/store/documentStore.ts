import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

import { parseEditorDocumentJson } from "@ek-aiot/2d-editor-core";
import type { EditorDocument } from "@ek-aiot/2d-editor-core";

import { McpServerSafeError } from "../redaction";
import { createDocumentHash } from "./documentHash";
import {
  assertJsonDocumentPath,
  readExplicitDocumentTarget,
  resolveDocumentPath,
} from "./documentTargets";
import type { DocumentTarget } from "./documentTargets";

export type DocumentSource =
  | {
      type: "file";
      documentPath: string;
      bytes: number;
    }
  | {
      type: "session";
      sessionId: string;
    }
  | {
      type: "inline";
    };

export interface LoadedDocument {
  document: EditorDocument;
  source: DocumentSource;
  hash: string;
}

export interface DocumentCandidateInput {
  candidateDocument?: unknown;
  candidateDocumentPath?: string;
  candidateSessionId?: string;
}

export interface WriteDocumentInput {
  documentPath: string;
  candidate: DocumentCandidateInput;
  baselineHash: string;
  outputPath?: string;
}

export interface WriteDocumentResult {
  writtenPath: string;
  previousHash: string;
  newHash: string;
  document: EditorDocument;
}

export interface DocumentStore {
  load: (target: DocumentTarget) => LoadedDocument;
  createSession: (document: unknown) => LoadedDocument;
  loadCandidate: (input: DocumentCandidateInput) => LoadedDocument;
  write: (input: WriteDocumentInput) => WriteDocumentResult;
}

export interface CreateDocumentStoreOptions {
  allowedRoots: readonly string[];
  maxDocumentBytes: number;
  allowWrite: boolean;
}

function parseDocumentFromText(text: string): EditorDocument {
  const result = parseEditorDocumentJson(text);
  if (!result.ok) {
    throw new McpServerSafeError("invalid-editor-document", "Invalid EditorDocument JSON", {
      reason: result.error,
    });
  }
  return result.value;
}

function normalizeDocumentValue(value: unknown): EditorDocument {
  try {
    return parseDocumentFromText(JSON.stringify(value));
  } catch (error) {
    if (error instanceof McpServerSafeError) throw error;
    throw new McpServerSafeError("invalid-editor-document", "Candidate document is not JSON-safe");
  }
}

function loadFileDocument(
  documentPath: string,
  options: CreateDocumentStoreOptions,
): LoadedDocument {
  const resolved = resolveDocumentPath(documentPath, options.allowedRoots);
  const readablePath = resolved.realPath ?? resolved.absolutePath;
  assertJsonDocumentPath(readablePath);

  const stat = statSync(readablePath);
  if (stat.size > options.maxDocumentBytes) {
    throw new McpServerSafeError("document-too-large", "Document file exceeds maxDocumentBytes", {
      documentPath: readablePath,
      maxDocumentBytes: options.maxDocumentBytes,
    });
  }

  let text: string;
  try {
    text = readFileSync(readablePath, "utf8");
  } catch {
    throw new McpServerSafeError("document-read-failed", "Unable to read document file", {
      documentPath: readablePath,
    });
  }

  const document = parseDocumentFromText(text);
  return {
    document,
    source: { type: "file", documentPath: readablePath, bytes: stat.size },
    hash: createDocumentHash(document),
  };
}

function loadInlineDocument(document: unknown): LoadedDocument {
  const normalized = normalizeDocumentValue(document);
  return {
    document: normalized,
    source: { type: "inline" },
    hash: createDocumentHash(normalized),
  };
}

function atomicWriteJson(targetPath: string, document: EditorDocument): void {
  const directory = path.dirname(targetPath);
  const tempPath = path.join(
    directory,
    `.${path.basename(targetPath)}.${process.pid}.${Date.now()}.tmp`,
  );
  try {
    writeFileSync(tempPath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
    renameSync(tempPath, targetPath);
  } catch (error) {
    if (existsSync(tempPath)) {
      try {
        unlinkSync(tempPath);
      } catch {
        // Best effort cleanup only.
      }
    }
    throw error;
  }
}

export function createDocumentStore(options: CreateDocumentStoreOptions): DocumentStore {
  const sessions = new Map<string, LoadedDocument>();

  const load = (target: DocumentTarget): LoadedDocument => {
    const explicitTarget = readExplicitDocumentTarget(target);
    if (explicitTarget.documentPath) return loadFileDocument(explicitTarget.documentPath, options);

    const session = sessions.get(explicitTarget.sessionId ?? "");
    if (!session) {
      throw new McpServerSafeError(
        "document-session-not-found",
        "Document session does not exist",
        {
          sessionId: explicitTarget.sessionId ?? "",
        },
      );
    }
    return session;
  };

  const createSession = (document: unknown): LoadedDocument => {
    const loaded = loadInlineDocument(document);
    const sessionId = `session-${randomUUID()}`;
    const session: LoadedDocument = {
      ...loaded,
      source: { type: "session", sessionId },
    };
    sessions.set(sessionId, session);
    return session;
  };

  const loadCandidate = (input: DocumentCandidateInput): LoadedDocument => {
    const candidateSources = [
      input.candidateDocument !== undefined,
      typeof input.candidateDocumentPath === "string" &&
        input.candidateDocumentPath.trim().length > 0,
      typeof input.candidateSessionId === "string" && input.candidateSessionId.trim().length > 0,
    ].filter(Boolean).length;

    if (candidateSources !== 1) {
      throw new McpServerSafeError(
        "invalid-candidate-target",
        "Exactly one candidate document, path or session is required",
      );
    }

    if (input.candidateDocument !== undefined) return loadInlineDocument(input.candidateDocument);
    if (input.candidateDocumentPath) return loadFileDocument(input.candidateDocumentPath, options);

    const session = sessions.get(input.candidateSessionId ?? "");
    if (!session) {
      throw new McpServerSafeError(
        "document-session-not-found",
        "Candidate session does not exist",
        {
          sessionId: input.candidateSessionId ?? "",
        },
      );
    }
    return session;
  };

  const write = (input: WriteDocumentInput): WriteDocumentResult => {
    if (!options.allowWrite) {
      throw new McpServerSafeError(
        "write-disabled",
        "Document writes are disabled by server config",
      );
    }

    const current = load({ documentPath: input.documentPath });
    if (current.hash !== input.baselineHash) {
      throw new McpServerSafeError("baseline-mismatch", "Document baseline hash does not match", {
        expected: input.baselineHash,
        current: current.hash,
      });
    }

    const candidate = loadCandidate(input.candidate);
    const targetPath = input.outputPath ?? input.documentPath;
    const resolvedOutput = resolveDocumentPath(targetPath, options.allowedRoots, {
      allowMissing: true,
    });
    assertJsonDocumentPath(resolvedOutput.absolutePath);
    atomicWriteJson(resolvedOutput.absolutePath, candidate.document);

    return {
      writtenPath: resolvedOutput.absolutePath,
      previousHash: current.hash,
      newHash: candidate.hash,
      document: candidate.document,
    };
  };

  return {
    load,
    createSession,
    loadCandidate,
    write,
  };
}
