import { describe, expect, it } from "vitest";

import rootReadme from "../../../../README.md?raw";
import mcpReadme from "../../../../apps/editor-mcp-server/README.md?raw";
import playgroundReadme from "../../../../apps/playground/README.md?raw";
import agentDoc from "../../../../docs/agent-integration.md?raw";
import releaseGuardrails from "../../../../docs/agent-release-guardrails.md?raw";
import dataProtocol from "../../../../docs/data-protocol.md?raw";
import docsReadme from "../../../../docs/README.md?raw";
import agentExamplesReadme from "../../../../docs/examples/agent/README.md?raw";
import mcpExample from "../../../../docs/examples/agent/mcp-validation-client.ts?raw";
import reactExample from "../../../../docs/examples/agent/react-host-runtime.tsx?raw";
import snippetsExample from "../../../../docs/examples/agent/snippets.typecheck.tsx?raw";
import vueExample from "../../../../docs/examples/agent/vue-host-runtime.ts?raw";
import editorAgentReadme from "../../../../packages/editor-agent/README.md?raw";
import editorCoreReadme from "../../../../packages/editor-core/README.md?raw";
import editorReactReadme from "../../../../packages/editor-react/README.md?raw";
import editorReadme from "../../README.md?raw";

const docsToScan: Record<string, string> = {
  "README.md": rootReadme,
  "docs/README.md": docsReadme,
  "docs/agent-integration.md": agentDoc,
  "docs/agent-release-guardrails.md": releaseGuardrails,
  "docs/data-protocol.md": dataProtocol,
  "docs/examples/agent/README.md": agentExamplesReadme,
  "docs/examples/agent/snippets.typecheck.tsx": snippetsExample,
  "docs/examples/agent/vue-host-runtime.ts": vueExample,
  "docs/examples/agent/react-host-runtime.tsx": reactExample,
  "docs/examples/agent/mcp-validation-client.ts": mcpExample,
  "packages/editor/README.md": editorReadme,
  "packages/editor-react/README.md": editorReactReadme,
  "packages/editor-core/README.md": editorCoreReadme,
  "packages/editor-agent/README.md": editorAgentReadme,
  "apps/playground/README.md": playgroundReadme,
  "apps/editor-mcp-server/README.md": mcpReadme,
};

describe("Agent docs smoke and safety boundary", () => {
  it("wires canonical Agent docs, examples and release guardrails into navigation", () => {
    expect(rootReadme).toContain("docs/agent-integration.md");
    expect(rootReadme).toContain("docs/agent-release-guardrails.md");
    expect(rootReadme).toContain("packages/editor-agent");
    expect(rootReadme).toContain("apps/editor-mcp-server");

    expect(docsReadme).toContain("./agent-integration.md");
    expect(docsReadme).toContain("./agent-release-guardrails.md");
    expect(docsReadme).toContain("./examples/agent/README.md");
  });

  it("documents the three integration modes, approval boundary and MCP safety posture", () => {
    expect(agentDoc).toContain("no Agent");
    expect(agentDoc).toContain("host-injected in-app Agent");
    expect(agentDoc).toContain("external MCP server");
    expect(agentDoc).toContain("candidate proposal");
    expect(agentDoc).toContain("preview/display 可以运行 audit");
    expect(agentDoc).toContain("write 默认禁用");
    expect(agentDoc).toContain("stdout 只承载 MCP protocol messages");
    expect(agentDoc).toContain("Action parity");
  });

  it("documents playground-private streaming and the optional Vue runtime stream contract", () => {
    expect(agentDoc).toContain("playground-private `/api/agent/stream`");
    expect(agentDoc).toContain("Vue `EditorAgentRuntime.stream`");
    expect(agentDoc).toContain("React shell 仍保持 Promise-based");
    expect(agentDoc).toContain("`/api/agent` JSON endpoint 继续保留");
    expect(playgroundReadme).toContain("playground-private `/api/agent/stream`");
    expect(playgroundReadme).toContain("`EditorAgentRuntime.stream`");
    expect(playgroundReadme).toContain("approval response 继续走非流式 JSON helper");
  });

  it("states privacy boundaries for runtime values, provider secrets and audit logs", () => {
    const combined = [agentDoc, dataProtocol, playgroundReadme, editorReadme].join("\n");

    expect(combined).toMatch(/`?bindingValues`? live values/);
    expect(combined).toContain("runtime dataset variable values");
    expect(combined).toContain("provider secrets");
    expect(combined).toContain("audit log");
    expect(combined).toContain("stream event");
    expect(combined).toContain("runtime dataset variable names");
  });

  it("keeps docs and examples free of local paths, editor URI schemes and obvious secret examples", () => {
    const unsafePatterns = [
      /(?:^|[\s`"'])\/(?:home|Users|mnt|tmp|var)\//m,
      /[A-Za-z]:\\/,
      /\b(?:file|vscode|cursor):\/\//i,
      /\bsk-[A-Za-z0-9_-]{6,}\b/,
      /OPENAI_API_KEY=sk-/,
      /demo-token|runtime-token|next-token/i,
      /Bearer secret/i,
    ];

    const violations: string[] = [];
    for (const [relativePath, text] of Object.entries(docsToScan)) {
      for (const pattern of unsafePatterns) {
        if (pattern.test(text)) violations.push(`${relativePath}: ${pattern}`);
      }
    }

    expect(violations).toEqual([]);
  });
});
