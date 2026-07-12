import { describe, expect, it } from "vitest";

import packageJsonText from "../../package.json?raw";
import viteConfigText from "../../vite.config.ts?raw";

type ImportReference = {
  file: string;
  specifier: string;
};

const productionSourceExtensions = new Set([".ts", ".vue"]);
const removedAgentPackage = "@ek-aiot/2d-editor-" + "agent";
const agentRuntimePackage = "@ek-aiot/2d-editor-" + "agent-runtime";
const forbiddenPackageImports = [
  "ai",
  "@ai-sdk/openai",
  "@ai-sdk/anthropic",
  "@ai-sdk/provider",
  "@ai-sdk/provider-utils",
  "@langchain/core",
  "@langchain/langgraph",
  "@modelcontextprotocol/sdk",
  "openai",
  "@anthropic-ai/sdk",
  "deepseek",
];
const forbiddenPackagePrefixes = ["@ai-sdk/", "@langchain/", "@modelcontextprotocol/"];
const importReferencePatterns = [
  /\bimport\s+(?:type\s+)?[^;"']*?\s+from\s+["']([^"']+)["']/g,
  /\bimport\s+["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\bexport\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|{[^;"']*?})\s+from\s+["']([^"']+)["']/g,
];
const productionSourceModules = import.meta.glob<string>("../**/*.{ts,vue}", {
  eager: true,
  import: "default",
  query: "?raw",
});

function toPosixPath(filePath: string): string {
  return filePath.split("\\").join("/");
}

function isProductionSourceFile(filePath: string): boolean {
  const normalized = toPosixPath(filePath);

  return (
    !normalized.includes("/__tests__/") &&
    !/\.(?:test|spec)\.[^.]+$/.test(normalized) &&
    !normalized.endsWith(".d.ts") &&
    Array.from(productionSourceExtensions).some((extension) => normalized.endsWith(extension))
  );
}

function extractImportReferences(file: string, source: string): ImportReference[] {
  const references: ImportReference[] = [];

  for (const pattern of importReferencePatterns) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) {
      references.push({ file, specifier: match[1] ?? "" });
    }
  }

  return references;
}

function normalizeGlobFile(filePath: string): string {
  return toPosixPath(filePath).replace(/^\.\.\//, "");
}

function collectImportReferences(): ImportReference[] {
  return Object.entries(productionSourceModules)
    .filter(([file]) => isProductionSourceFile(file))
    .flatMap(([file, source]) => extractImportReferences(normalizeGlobFile(file), source));
}

function matchesPackageImport(specifier: string, packageName: string): boolean {
  return specifier === packageName || specifier.startsWith(`${packageName}/`);
}

function describeForbiddenEditorImport(specifier: string): string | null {
  if (matchesPackageImport(specifier, agentRuntimePackage)) {
    return "editor source must not import agent runtime";
  }
  if (matchesPackageImport(specifier, removedAgentPackage)) {
    return "editor source must not import removed agent package";
  }

  const forbiddenPackage = forbiddenPackageImports.find((packageName) =>
    matchesPackageImport(specifier, packageName),
  );
  if (forbiddenPackage) return `editor source must not import ${forbiddenPackage}`;

  const forbiddenPrefix = forbiddenPackagePrefixes.find((prefix) => specifier.startsWith(prefix));
  if (forbiddenPrefix) return `editor source must not import ${forbiddenPrefix} packages`;

  if (/(^|\/)(?:server|providers)(?:\/|$)/i.test(specifier)) {
    return "editor source must not import server/provider subpaths";
  }

  return null;
}

describe("editor bundle externalization", () => {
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

  it("生产源码不穿透 agent/server/provider 依赖边界", () => {
    const imports = collectImportReferences();
    const violations = imports.flatMap(({ file, specifier }) => {
      const reason = describeForbiddenEditorImport(specifier);
      return reason ? [`${file}: ${specifier} (${reason})`] : [];
    });

    expect(violations).toEqual([]);
  });
});
