import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { createEditorChangeProposal, diffEditorDocuments } from "../tools/proposalTools";
import { createFixtureStore, readFixtureDocument, validFixturePath } from "./testHelpers";

function record(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}

describe("proposal MCP tools", () => {
  it("diffs current and candidate documents without mutating the source file", async () => {
    const store = createFixtureStore();
    const before = readFileSync(validFixturePath, "utf8");
    const candidate = readFixtureDocument() as { nodes: { name: string }[] };
    candidate.nodes[0].name = "Updated Boiler";

    const response = record(
      await diffEditorDocuments(
        { documentStore: store },
        { documentPath: validFixturePath, candidateDocument: candidate },
      ),
    );
    const result = record(response.result);
    const diff = record(result.diff);
    const summary = record(diff.summary);

    expect(result.ok).toBe(true);
    expect(summary.total).toBeGreaterThan(0);
    expect(readFileSync(validFixturePath, "utf8")).toBe(before);
  });

  it("creates proposals from candidate object, path and session inputs", async () => {
    const store = createFixtureStore();
    const candidate = readFixtureDocument() as { nodes: { name: string }[] };
    candidate.nodes[0].name = "Session Candidate";
    const session = store.createSession(candidate);
    const sessionId = session.source.type === "session" ? session.source.sessionId : "";

    const fromObject = record(
      await createEditorChangeProposal(
        { documentStore: store },
        {
          documentPath: validFixturePath,
          candidateDocument: candidate,
          title: "Rename node",
          storeCandidateSession: true,
        },
      ),
    );
    const fromPath = record(
      await createEditorChangeProposal(
        { documentStore: store },
        { documentPath: validFixturePath, candidateDocumentPath: validFixturePath },
      ),
    );
    const fromSession = record(
      await createEditorChangeProposal(
        { documentStore: store },
        { documentPath: validFixturePath, candidateSessionId: sessionId },
      ),
    );

    expect(fromObject.proposalId).toMatch(/^proposal-/);
    expect(record(fromObject.candidateSession).source).toMatchObject({ type: "session" });
    expect(fromPath.status).toBe("no-change");
    expect(fromSession.status).toBe("pending-review");
  });

  it("rejects malformed candidates without creating a proposal", async () => {
    const store = createFixtureStore();

    await expect(
      createEditorChangeProposal(
        { documentStore: store },
        {
          documentPath: validFixturePath,
          candidateDocument: { schemaVersion: 1, nodes: [] },
        },
      ),
    ).rejects.toThrow(/Invalid EditorDocument JSON/);
  });
});
