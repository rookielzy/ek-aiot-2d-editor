import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(process.cwd(), "../..");

function readRepoFile(relativePath: string): string {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

describe("React Agent docs boundary", () => {
  it("documents host-injected React Agent runtime without provider or MCP ownership", () => {
    const readme = readRepoFile("packages/editor-react/README.md");
    const integration = readRepoFile("docs/integration-react.md");
    const example = readRepoFile("docs/examples/agent/react-host-runtime.tsx");
    const combined = `${readme}\n${integration}\n${example}`;

    expect(combined).toContain("agentRuntime");
    expect(combined).toContain("ReactEditorAgentRuntime");
    expect(combined).toContain("controller");
    expect(combined).toContain("AI SDK");
    expect(combined).toContain("MCP SDK");
    expect(combined).toContain("provider");
    expect(combined).toContain("runtimeDatasetVariableNames");
    expect(combined).not.toContain('@ek-aiot/2d-editor"');
    expect(combined).not.toContain('from "vue"');
    expect(combined).not.toContain('from "pinia"');
  });

  it("keeps React proposal apply documented as approval-gated", () => {
    const integration = readRepoFile("docs/integration-react.md");

    expect(integration).toContain("candidate proposal");
    expect(integration).toContain("确认 apply 走 controller");
    expect(integration).toContain("preview` / `display` 可以 audit");
  });
});
