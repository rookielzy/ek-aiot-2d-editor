import { describe, expect, it } from "vitest";

import packageJsonText from "../../package.json?raw";
import viteConfigText from "../../vite.config.ts?raw";

describe("editor bundle externalization", () => {
  const removedAgentPackage = "@ek-aiot/2d-editor-" + "agent";
  const agentRuntimePackage = "@ek-aiot/2d-editor-" + "agent-runtime";

  it("声明 core 运行时依赖并在打包层 external", () => {
    const packageJson = JSON.parse(packageJsonText) as {
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };

    expect(packageJson.dependencies?.["@ek-aiot/2d-editor-core"]).toBeDefined();
    expect(packageJson.peerDependencies?.vue).toBeDefined();
    expect(packageJson.peerDependencies?.pinia).toBeDefined();
    expect(packageJson.peerDependencies?.konva).toBeDefined();

    expect(viteConfigText).toContain("@ek-aiot/2d-editor-core");
    expect(viteConfigText).toContain("vue");
    expect(viteConfigText).toContain("pinia");
    expect(viteConfigText).toContain("konva");
  });

  it("不声明 AI SDK、MCP SDK 或 provider SDK 依赖", () => {
    const packageJson = JSON.parse(packageJsonText) as {
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const forbidden = [
      "ai",
      "@ai-sdk/openai",
      "@ai-sdk/anthropic",
      "@langchain/core",
      "@langchain/langgraph",
      "@modelcontextprotocol/sdk",
      "openai",
      "@anthropic-ai/sdk",
      "deepseek",
      removedAgentPackage,
      agentRuntimePackage,
    ];

    for (const name of forbidden) {
      expect(packageJson.dependencies?.[name]).toBeUndefined();
      expect(packageJson.peerDependencies?.[name]).toBeUndefined();
      expect(packageJson.devDependencies?.[name]).toBeUndefined();
    }
  });
});
