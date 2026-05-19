import { readdirSync, readFileSync, statSync } from "node:fs";

import { describe, expect, it } from "vitest";

import * as api from "../index";
import packageJsonText from "../../package.json?raw";
import readmeText from "../../README.md?raw";
import viteConfigText from "../../vite.config.ts?raw";

type PackageJsonShape = {
  name?: string;
  type?: string;
  files?: string[];
  exports?: Record<string, unknown>;
  publishConfig?: { access?: string };
  scripts?: Record<string, string>;
  main?: string;
  module?: string;
  types?: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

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
    if (fullPath.endsWith(".ts")) files.push(fullPath);
  }
  return files;
}

describe("editor-agent package boundary", () => {
  it("声明 framework-free ESM package metadata 和脚本", () => {
    const packageJson = JSON.parse(packageJsonText) as PackageJsonShape;

    expect(packageJson.name).toBe("@ek-aiot/2d-editor-agent");
    expect(packageJson.type).toBe("module");
    expect(packageJson.files).toEqual(["dist"]);
    expect(packageJson.main).toBe("./dist/index.js");
    expect(packageJson.module).toBe("./dist/index.js");
    expect(packageJson.types).toBe("./dist/index.d.ts");
    expect(packageJson.publishConfig?.access).toBe("public");
    expect(packageJson.scripts?.build).toContain("vite build");
    expect(packageJson.scripts?.typecheck).toContain("tsconfig.json");
    expect(packageJson.scripts?.test).toContain("vitest run");
  });

  it("只依赖 core，不声明 UI、模型或 transport SDK", () => {
    const packageJson = JSON.parse(packageJsonText) as PackageJsonShape;
    const forbidden = [
      "vue",
      "react",
      "react-dom",
      "pinia",
      "konva",
      "ai",
      "@ai-sdk/vue",
      "@ai-sdk/react",
      "@ai-sdk/openai",
      "@ai-sdk/anthropic",
      "@modelcontextprotocol/sdk",
      "openai",
      "@anthropic-ai/sdk",
    ];

    expect(packageJson.dependencies?.["@ek-aiot/2d-editor-core"]).toBe("workspace:*");
    for (const name of forbidden) {
      expect(packageJson.dependencies?.[name]).toBeUndefined();
      expect(packageJson.peerDependencies?.[name]).toBeUndefined();
    }
  });

  it("Vite externalize core 和 Node builtins，且不包含 UI/model runtime", () => {
    expect(viteConfigText).toContain("@ek-aiot/2d-editor-core");
    expect(viteConfigText).toContain("builtinModules");
    expect(viteConfigText).not.toContain("vue");
    expect(viteConfigText).not.toContain("react");
    expect(viteConfigText).not.toContain("pinia");
    expect(viteConfigText).not.toContain("@ai-sdk");
    expect(viteConfigText).not.toContain("@modelcontextprotocol");
  });

  it("source imports 保持 core-only package boundary", () => {
    const files = collectSourceFiles(`${process.cwd()}/src`);
    const forbiddenImportPattern =
      /from\s+["'](?:vue|react|react-dom|pinia|konva|ai|@ai-sdk\/[^"']+|@modelcontextprotocol\/sdk)["']/;
    const offenders = files.filter((file) =>
      forbiddenImportPattern.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("公开 API 只暴露稳定入口", () => {
    const record = api as Record<string, unknown>;

    expect(record.buildEditorAgentContext).toBeTypeOf("function");
    expect(record.validateEditorDocumentForAgent).toBeTypeOf("function");
    expect(record.diffEditorDocuments).toBeTypeOf("function");
    expect(record.createEditorAgentTools).toBeTypeOf("function");

    expect(record.summarizeNode).toBeUndefined();
    expect(record.sanitizeEditorDocumentForAgent).toBeUndefined();
    expect(record.createReadTools).toBeUndefined();
  });

  it("README 记录模型/UI 中立、无 live mutation 和隐私边界", () => {
    expect(readmeText).toContain("Model-neutral");
    expect(readmeText).toContain("UI-neutral");
    expect(readmeText).toContain("does not mutate live editor state");
    expect(readmeText).toContain("runtime-only values out of context and tool output");
  });
});
