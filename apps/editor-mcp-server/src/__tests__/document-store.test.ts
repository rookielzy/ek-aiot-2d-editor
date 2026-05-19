import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { createDocumentStore } from "../store/documentStore";
import {
  createTempRoot,
  readFixtureDocument,
  validFixturePath,
  writeTempDocument,
} from "./testHelpers";

describe("DocumentStore", () => {
  it("loads and hashes a valid file-backed document", () => {
    const store = createDocumentStore({
      allowedRoots: [path.dirname(validFixturePath)],
      maxDocumentBytes: 2 * 1024 * 1024,
      allowWrite: false,
    });

    const loaded = store.load({ documentPath: validFixturePath });

    expect(loaded.source.type).toBe("file");
    expect(loaded.hash).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(loaded.document.nodes).toHaveLength(2);
  });

  it("loads explicit in-memory sessions and candidate document values", () => {
    const store = createDocumentStore({
      allowedRoots: [path.dirname(validFixturePath)],
      maxDocumentBytes: 2 * 1024 * 1024,
      allowWrite: false,
    });
    const session = store.createSession(readFixtureDocument());

    expect(session.source.type).toBe("session");
    expect(
      store.load({ sessionId: session.source.type === "session" ? session.source.sessionId : "" })
        .hash,
    ).toBe(session.hash);
    expect(store.loadCandidate({ candidateDocument: readFixtureDocument() }).hash).toBe(
      session.hash,
    );
  });

  it("rejects missing, outside-root, directory and oversized targets", () => {
    const root = createTempRoot();
    const store = createDocumentStore({
      allowedRoots: [root],
      maxDocumentBytes: 16,
      allowWrite: false,
    });
    const documentPath = writeTempDocument(root);
    const childDir = path.join(root, "child");
    mkdirSync(childDir);

    expect(() => store.load({ documentPath: path.join(root, "missing.json") })).toThrow(
      /Document path does not exist/,
    );
    expect(() => store.load({ documentPath: validFixturePath })).toThrow(/outside allowed roots/);
    expect(() => store.load({ documentPath: childDir })).toThrow(/must be a JSON file/);
    expect(() => store.load({ documentPath })).toThrow(/exceeds maxDocumentBytes/);
  });

  it("returns parse errors without dumping malformed payload values", () => {
    const root = createTempRoot();
    const malformedPath = path.join(root, "malformed.json");
    writeFileSync(malformedPath, '{"token":"abc123secret456","nodes":', "utf8");
    const store = createDocumentStore({
      allowedRoots: [root],
      maxDocumentBytes: 2 * 1024 * 1024,
      allowWrite: false,
    });

    try {
      store.load({ documentPath: malformedPath });
      throw new Error("Expected load to fail");
    } catch (error) {
      const message = JSON.stringify(error);
      expect(message).not.toContain("abc123secret456");
    }
  });

  it("writes atomically only when enabled and baseline matches", () => {
    const root = createTempRoot();
    const documentPath = writeTempDocument(root);
    const store = createDocumentStore({
      allowedRoots: [root],
      maxDocumentBytes: 2 * 1024 * 1024,
      allowWrite: true,
    });
    const current = store.load({ documentPath });
    const candidate = structuredClone(current.document);
    candidate.nodes[0].name = "Updated Boiler";

    const written = store.write({
      documentPath,
      baselineHash: current.hash,
      candidate: { candidateDocument: candidate },
    });

    expect(written.previousHash).toBe(current.hash);
    expect(written.newHash).not.toBe(current.hash);
    expect(readFileSync(documentPath, "utf8")).toContain("Updated Boiler");
  });
});
