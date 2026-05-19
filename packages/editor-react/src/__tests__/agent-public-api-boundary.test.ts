import { readdirSync, readFileSync, statSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import packageJsonText from "../../package.json?raw";
import viteConfigText from "../../vite.config.ts?raw";
import type {
  ReactEditorAgentRequest,
  ReactEditorAgentRuntime,
  ReactEditorShellProps,
} from "../index";

function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = `${dir}/${entry}`;
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      if (entry === "__tests__") continue;
      files.push(...collectSourceFiles(fullPath));
      continue;
    }
    if (fullPath.endsWith(".ts") || fullPath.endsWith(".tsx")) files.push(fullPath);
  }
  return files;
}

describe("React Agent public API and dependency boundary", () => {
  it("暴露类型化 agentRuntime prop 和 runtime contract", async () => {
    const run: ReactEditorAgentRuntime["run"] = vi.fn(async (request: ReactEditorAgentRequest) => ({
      kind: "audit" as const,
      audit: { id: request.kind, issues: [] },
    }));
    const runtime: ReactEditorAgentRuntime = { run };
    const props: ReactEditorShellProps = { agentRuntime: runtime };

    expect(props.agentRuntime).toBe(runtime);
    expect(runtime.run).toBeTypeOf("function");
  });

  it("React package 只新增 model-free agent 依赖并 externalize", () => {
    const packageJson = JSON.parse(packageJsonText) as {
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };

    expect(packageJson.dependencies?.["@ek-aiot/2d-editor-agent"]).toBe("workspace:*");
    expect(packageJson.dependencies?.ai).toBeUndefined();
    expect(packageJson.dependencies?.["@ai-sdk/openai"]).toBeUndefined();
    expect(packageJson.dependencies?.["@ai-sdk/anthropic"]).toBeUndefined();
    expect(packageJson.dependencies?.["@modelcontextprotocol/sdk"]).toBeUndefined();
    expect(packageJson.dependencies?.openai).toBeUndefined();
    expect(packageJson.dependencies?.["@anthropic-ai/sdk"]).toBeUndefined();
    expect(packageJson.peerDependencies?.vue).toBeUndefined();
    expect(packageJson.peerDependencies?.pinia).toBeUndefined();
    expect(viteConfigText).toContain("@ek-aiot/2d-editor-agent");
    expect(viteConfigText).not.toContain("@ai-sdk");
  });

  it("React source 不导入 AI SDK/provider/MCP/Vue/Pinia/playground runtime", () => {
    const srcDir = `${process.cwd()}/src`;
    const files = collectSourceFiles(srcDir);
    const forbiddenPatterns = [
      /from\s+["']ai["']/,
      /from\s+["']@ai-sdk\//,
      /from\s+["'](?:vue|pinia|@ek-aiot\/2d-editor)["']/,
      /from\s+["'].*mcp/i,
      /from\s+["'].*playground/i,
    ];

    const offenders = files.filter((file) => {
      const text = readFileSync(file, "utf8");
      return forbiddenPatterns.some((pattern) => pattern.test(text));
    });

    expect(offenders).toEqual([]);
  });
});
