import { mkdirSync, readFileSync, symlinkSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { createDocumentStore } from "../store/documentStore";
import { saveEditorCandidateDocument } from "../tools/writeTools";
import {
  createTempRoot,
  readFixtureDocument,
  validFixturePath,
  writeTempDocument,
} from "./testHelpers";

describe("optional write guard", () => {
  it("does not mutate files when writes are disabled", async () => {
    const root = createTempRoot();
    const documentPath = writeTempDocument(root);
    const store = createDocumentStore({
      allowedRoots: [root],
      maxDocumentBytes: 2 * 1024 * 1024,
      allowWrite: false,
    });
    const current = store.load({ documentPath });

    await expect(
      saveEditorCandidateDocument(
        { documentStore: store, allowWrite: false },
        {
          documentPath,
          baselineHash: current.hash,
          candidateDocument: readFixtureDocument(),
        },
      ),
    ).rejects.toThrow(/disabled/);
  });

  it("writes a valid candidate atomically when baseline matches", async () => {
    const root = createTempRoot();
    const documentPath = writeTempDocument(root);
    const store = createDocumentStore({
      allowedRoots: [root],
      maxDocumentBytes: 2 * 1024 * 1024,
      allowWrite: true,
    });
    const current = store.load({ documentPath });
    const candidate = readFixtureDocument() as { nodes: { name: string }[] };
    candidate.nodes[0].name = "Written Boiler";

    const result = await saveEditorCandidateDocument(
      { documentStore: store, allowWrite: true },
      {
        documentPath,
        baselineHash: current.hash,
        candidateDocument: candidate,
      },
    );

    expect(JSON.stringify(result)).toContain("Written Boiler");
    expect(readFileSync(documentPath, "utf8")).toContain("Written Boiler");
  });

  it("rejects baseline mismatch and outside-root output paths", async () => {
    const root = createTempRoot();
    const documentPath = writeTempDocument(root);
    const store = createDocumentStore({
      allowedRoots: [root],
      maxDocumentBytes: 2 * 1024 * 1024,
      allowWrite: true,
    });

    await expect(
      saveEditorCandidateDocument(
        { documentStore: store, allowWrite: true },
        {
          documentPath,
          baselineHash: "sha256:wrong",
          candidateDocument: readFixtureDocument(),
        },
      ),
    ).rejects.toThrow(/baseline hash/);

    const current = store.load({ documentPath });
    await expect(
      saveEditorCandidateDocument(
        { documentStore: store, allowWrite: true },
        {
          documentPath,
          baselineHash: current.hash,
          outputPath: path.join(path.dirname(validFixturePath), "outside.json"),
          candidateDocument: readFixtureDocument(),
        },
      ),
    ).rejects.toThrow(/outside allowed roots/);
  });

  it("rejects missing output paths through symlinked parent directories outside allowed roots", async () => {
    const root = createTempRoot();
    const outsideRoot = createTempRoot();
    const documentPath = writeTempDocument(root);
    const symlinkParent = path.join(root, "linked-outside");
    mkdirSync(path.join(outsideRoot, "target"));
    symlinkSync(path.join(outsideRoot, "target"), symlinkParent, "dir");
    const store = createDocumentStore({
      allowedRoots: [root],
      maxDocumentBytes: 2 * 1024 * 1024,
      allowWrite: true,
    });
    const current = store.load({ documentPath });

    await expect(
      saveEditorCandidateDocument(
        { documentStore: store, allowWrite: true },
        {
          documentPath,
          baselineHash: current.hash,
          outputPath: path.join(symlinkParent, "candidate.json"),
          candidateDocument: readFixtureDocument(),
        },
      ),
    ).rejects.toThrow(/outside allowed roots/);
  });
});
