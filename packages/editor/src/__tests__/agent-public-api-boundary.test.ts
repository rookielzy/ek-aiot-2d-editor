import { describe, expect, it } from "vitest";

import packageJsonText from "../../package.json?raw";
import viteConfigText from "../../vite.config.ts?raw";

const sourceFiles = import.meta.glob("../**/*.{ts,vue}", {
  eager: true,
  import: "default",
  query: "?raw",
}) as Record<string, string>;

const FORBIDDEN_DEPENDENCIES = [
  "ai",
  "@ai-sdk/openai",
  "@ai-sdk/anthropic",
  "@modelcontextprotocol/sdk",
  "openai",
  "anthropic",
];

function readPackageJson(): {
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
} {
  return JSON.parse(packageJsonText) as {
    dependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
}

describe("editor agent public api boundary", () => {
  it("只声明模型无关 agent 契约依赖，并在打包层 external", () => {
    const packageJson = readPackageJson();

    expect(packageJson.dependencies?.["@ek-aiot/2d-editor-agent"]).toBe("workspace:*");
    expect(viteConfigText).toContain("@ek-aiot/2d-editor-agent");

    for (const forbidden of FORBIDDEN_DEPENDENCIES) {
      expect(packageJson.dependencies?.[forbidden]).toBeUndefined();
      expect(packageJson.peerDependencies?.[forbidden]).toBeUndefined();
    }
  });

  it("源码不导入 AI SDK、MCP SDK 或 provider SDK", () => {
    const importPattern = /from\s+["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)/g;
    const violations: string[] = [];

    for (const [path, text] of Object.entries(sourceFiles)) {
      for (const match of text.matchAll(importPattern)) {
        const id = match[1] ?? match[2] ?? "";
        if (
          id === "ai" ||
          id.startsWith("@ai-sdk/") ||
          id.startsWith("@modelcontextprotocol/") ||
          id === "openai" ||
          id.startsWith("openai/") ||
          id === "anthropic" ||
          id.startsWith("anthropic/")
        ) {
          violations.push(`${path}: ${id}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
