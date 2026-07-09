import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

type PackageJsonShape = {
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

const packageRoot = process.cwd();
const forbiddenImportPattern =
  /(?:from\s+|import\s*\(\s*|import\s+)["'](?:vue|pinia|react|react-dom|ai|langchain|@langchain\/[^"']+|@ai-sdk\/[^"']+|@modelcontextprotocol\/sdk|openai|@anthropic-ai\/sdk|@google\/(?:generative-ai|genai)|deepseek|@ek-aiot\/2d-editor(?:-react|-agent|-agent-runtime)?)[^"']*["']/;

function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = path.join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      if (entry === "__tests__") continue;
      files.push(...collectSourceFiles(fullPath));
      continue;
    }
    if (fullPath.endsWith(".ts")) files.push(fullPath);
  }
  return files;
}

describe("core runtime dependency boundary", () => {
  const removedAgentPackage = "@ek-aiot/2d-editor-" + "agent";
  const agentRuntimePackage = "@ek-aiot/2d-editor-" + "agent-runtime";

  it("does not declare UI, AI, MCP or provider dependencies", () => {
    const packageJson = JSON.parse(
      readFileSync(path.join(packageRoot, "package.json"), "utf8"),
    ) as PackageJsonShape;
    const forbidden = [
      removedAgentPackage,
      agentRuntimePackage,
      "@ek-aiot/2d-editor",
      "@ek-aiot/2d-editor-react",
      "vue",
      "pinia",
      "react",
      "react-dom",
      "ai",
      "langchain",
      "@langchain/core",
      "@langchain/langgraph",
      "@langchain/openai",
      "@ai-sdk/google",
      "@ai-sdk/openai",
      "@ai-sdk/anthropic",
      "@modelcontextprotocol/sdk",
      "openai",
      "@anthropic-ai/sdk",
      "@google/generative-ai",
      "@google/genai",
      "deepseek",
    ];

    for (const name of forbidden) {
      expect(packageJson.dependencies?.[name]).toBeUndefined();
      expect(packageJson.peerDependencies?.[name]).toBeUndefined();
      expect(packageJson.devDependencies?.[name]).toBeUndefined();
    }
    expect(packageJson.peerDependencies?.konva).toBeDefined();
  });

  it("source imports remain UI-free and model-runtime-free", () => {
    const sourceFiles = collectSourceFiles(path.join(packageRoot, "src"));
    const offenders = sourceFiles.filter((filePath) =>
      forbiddenImportPattern.test(readFileSync(filePath, "utf8")),
    );

    expect(offenders).toEqual([]);
  });

  it("forbidden import matcher catches static, side-effect, and dynamic imports", () => {
    expect(forbiddenImportPattern.test('import { ref } from "vue";')).toBe(true);
    expect(forbiddenImportPattern.test('import "vue";')).toBe(true);
    expect(forbiddenImportPattern.test('const sdk = await import("openai");')).toBe(true);
    expect(
      forbiddenImportPattern.test('import type { EditorDocument } from "../types/schema";'),
    ).toBe(false);
  });
});
