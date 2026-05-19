import { existsSync, realpathSync, statSync } from "node:fs";
import path from "node:path";

import { McpServerSafeError } from "../redaction";

export interface DocumentTarget {
  documentPath?: string;
  sessionId?: string;
}

export interface ResolvedDocumentPath {
  absolutePath: string;
  realPath?: string;
}

export function readExplicitDocumentTarget(
  input: DocumentTarget,
): Required<DocumentTarget> | DocumentTarget {
  const hasPath = typeof input.documentPath === "string" && input.documentPath.trim().length > 0;
  const hasSession = typeof input.sessionId === "string" && input.sessionId.trim().length > 0;

  if (hasPath === hasSession) {
    throw new McpServerSafeError(
      "invalid-document-target",
      "Exactly one of documentPath or sessionId is required",
    );
  }

  return hasPath
    ? { documentPath: input.documentPath?.trim() }
    : { sessionId: input.sessionId?.trim() };
}

export function isPathWithinRoot(candidate: string, root: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export function assertPathAllowed(candidate: string, allowedRoots: readonly string[]): void {
  if (allowedRoots.some((root) => isPathWithinRoot(candidate, root))) return;
  throw new McpServerSafeError("document-access-denied", "Document path is outside allowed roots", {
    documentPath: candidate,
  });
}

export function resolveDocumentPath(
  documentPath: string,
  allowedRoots: readonly string[],
  options: { allowMissing?: boolean } = {},
): ResolvedDocumentPath {
  const trimmed = documentPath.trim();
  if (trimmed.length === 0) {
    throw new McpServerSafeError("invalid-document-target", "documentPath cannot be empty");
  }

  const baseRoot = allowedRoots[0] ?? process.cwd();
  const absolutePath = path.isAbsolute(trimmed)
    ? path.resolve(trimmed)
    : path.resolve(baseRoot, trimmed);
  assertPathAllowed(absolutePath, allowedRoots);

  if (!existsSync(absolutePath)) {
    if (options.allowMissing) {
      const parentPath = path.dirname(absolutePath);
      if (!existsSync(parentPath)) {
        throw new McpServerSafeError("document-not-found", "Document parent path does not exist", {
          documentPath: absolutePath,
        });
      }
      const parentStat = statSync(parentPath);
      if (!parentStat.isDirectory()) {
        throw new McpServerSafeError(
          "invalid-document-target",
          "Document parent path must be a directory",
          {
            documentPath: absolutePath,
          },
        );
      }
      const realParentPath = realpathSync(parentPath);
      assertPathAllowed(realParentPath, allowedRoots);
      const realOutputPath = path.join(realParentPath, path.basename(absolutePath));
      assertPathAllowed(realOutputPath, allowedRoots);
      return { absolutePath: realOutputPath };
    }
    throw new McpServerSafeError("document-not-found", "Document path does not exist", {
      documentPath: absolutePath,
    });
  }

  const stat = statSync(absolutePath);
  if (stat.isDirectory()) {
    throw new McpServerSafeError("invalid-document-target", "Document path must be a JSON file", {
      documentPath: absolutePath,
    });
  }

  const realPath = realpathSync(absolutePath);
  assertPathAllowed(realPath, allowedRoots);
  return { absolutePath, realPath };
}

export function assertJsonDocumentPath(documentPath: string): void {
  if (path.extname(documentPath).toLowerCase() !== ".json") {
    throw new McpServerSafeError(
      "invalid-document-target",
      "Document path must use .json extension",
      {
        documentPath,
      },
    );
  }
}
