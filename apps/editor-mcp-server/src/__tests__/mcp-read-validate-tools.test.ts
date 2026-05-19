import { describe, expect, it } from "vitest";

import {
  collectRequiredBindingKeys,
  listEditorNodes,
  readEditorContext,
  readEditorDocument,
} from "../tools/readTools";
import { validateEditorDocument } from "../tools/validateTools";
import { createFixtureStore, invalidFixturePath, validFixturePath } from "./testHelpers";

function resultRecord(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}

describe("read and validate MCP tools", () => {
  it("returns context summary, node inventory and document hash", async () => {
    const store = createFixtureStore();

    const context = resultRecord(
      await readEditorContext({ documentStore: store }, { documentPath: validFixturePath }),
    );
    const result = resultRecord(context.result);
    const contextSummary = resultRecord(result.context);
    const document = resultRecord(context.document);

    expect(document.hash).toMatch(/^sha256:/);
    expect(result.ok).toBe(true);
    expect(resultRecord(contextSummary.document).nodeCount).toBe(2);
  });

  it("lists nodes without returning the full document payload", async () => {
    const store = createFixtureStore();

    const response = await listEditorNodes(
      { documentStore: store },
      { documentPath: validFixturePath },
    );
    const text = JSON.stringify(response);

    expect(text).toContain("node-boiler");
    expect(text).not.toContain('"runtimeDatasets"');
  });

  it("collects required binding keys through Unit 1/core helpers", async () => {
    const store = createFixtureStore();

    const response = resultRecord(
      await collectRequiredBindingKeys(
        { documentStore: store },
        { documentPath: validFixturePath },
      ),
    );
    const result = resultRecord(response.result);

    expect(result.ok).toBe(true);
    expect(result.keys).toEqual(["dev-1:temp", "dev-1:alarm", "dev-2:flow", "dev-2:speed"]);
  });

  it("requires explicit includeDocument for full document reads", async () => {
    const store = createFixtureStore();

    const disabled = resultRecord(
      await readEditorDocument({ documentStore: store }, { documentPath: validFixturePath }),
    );
    const enabled = resultRecord(
      await readEditorDocument(
        { documentStore: store },
        { documentPath: validFixturePath, includeDocument: true },
      ),
    );

    expect(resultRecord(disabled.result).ok).toBe(false);
    expect(JSON.stringify(enabled)).toContain('"nodes"');
    expect(JSON.stringify(enabled)).not.toContain("bindingValues");
  });

  it("returns deterministic validation issues and severity counts", async () => {
    const store = createFixtureStore();

    const response = resultRecord(
      await validateEditorDocument({ documentStore: store }, { documentPath: invalidFixturePath }),
    );
    const result = resultRecord(response.result);
    const validation = resultRecord(result.validation);
    const counts = resultRecord(validation.counts);

    expect(result.ok).toBe(true);
    expect(counts.error).toBeGreaterThan(0);
    expect(JSON.stringify(validation)).toContain("blank-data-binding-property");
  });
});
