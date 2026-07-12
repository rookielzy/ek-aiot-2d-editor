import { readdir, readFile } from "node:fs/promises";
import { extname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

type PackageManifest = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
};

type BrowserSourceFile = {
  file: string;
  source: string;
};

type ImportReference = {
  file: string;
  specifier: string;
};

const agentRuntimePackage = "@ek-aiot/2d-editor-agent-runtime";
const browserSourceExtensions = new Set([".ts", ".tsx"]);
const forbiddenProviderPackageImports = [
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
const forbiddenProviderPackagePrefixes = ["@ai-sdk/", "@langchain/", "@modelcontextprotocol/"];
const browserProviderEnvReferencePattern =
  /\bVITE_(?:DEEPSEEK|OPENAI|ANTHROPIC|AI|MCP|AGENT)[A-Z0-9_]*\b/g;
const importReferencePatterns = [
  /\bimport\s+(?:type\s+)?[^;"']*?\s+from\s+["']([^"']+)["']/g,
  /\bimport\s+["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\bexport\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|{[^;"']*?})\s+from\s+["']([^"']+)["']/g,
];

async function readManifest(): Promise<PackageManifest> {
  const raw = await readFile(join(process.cwd(), "package.json"), "utf8");
  return JSON.parse(raw) as PackageManifest;
}

function toPosixPath(filePath: string): string {
  return filePath.split("\\").join("/");
}

function isProductionBrowserSourceFile(filePath: string): boolean {
  const normalized = toPosixPath(filePath);

  return (
    !normalized.includes("/__tests__/") &&
    !/\.(?:test|spec)\.[^.]+$/.test(normalized) &&
    !normalized.endsWith(".d.ts") &&
    browserSourceExtensions.has(extname(normalized))
  );
}

async function collectProductionBrowserSourcePaths(root: string): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true });
  const nestedFiles = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = join(root, entry.name);
      if (entry.isDirectory()) return collectProductionBrowserSourcePaths(entryPath);
      return isProductionBrowserSourceFile(entryPath) ? [entryPath] : [];
    }),
  );

  return nestedFiles.flat().sort();
}

async function collectProductionBrowserSources(root: string): Promise<BrowserSourceFile[]> {
  const filePaths = await collectProductionBrowserSourcePaths(root);

  return Promise.all(
    filePaths.map(async (filePath) => ({
      file: toPosixPath(relative(root, filePath)),
      source: await readFile(filePath, "utf8"),
    })),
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

function collectImportReferences(sources: BrowserSourceFile[]): ImportReference[] {
  return sources.flatMap(({ file, source }) => extractImportReferences(file, source));
}

function matchesPackageImport(specifier: string, packageName: string): boolean {
  return specifier === packageName || specifier.startsWith(`${packageName}/`);
}

function describeForbiddenBrowserImport(specifier: string): string | null {
  if (matchesPackageImport(specifier, agentRuntimePackage)) {
    return specifier === `${agentRuntimePackage}/client`
      ? null
      : "browser source may only import agent runtime through /client";
  }

  const forbiddenPackage = forbiddenProviderPackageImports.find((packageName) =>
    matchesPackageImport(specifier, packageName),
  );
  if (forbiddenPackage) return `browser source must not import ${forbiddenPackage}`;

  const forbiddenPrefix = forbiddenProviderPackagePrefixes.find((prefix) =>
    specifier.startsWith(prefix),
  );
  if (forbiddenPrefix) return `browser source must not import ${forbiddenPrefix} packages`;

  if (/(^|\/)(?:server|providers)(?:\/|$)/i.test(specifier)) {
    return "browser source must not import server/provider subpaths";
  }

  return null;
}

function collectBrowserBoundaryViolations(sources: BrowserSourceFile[]): string[] {
  const importViolations = collectImportReferences(sources).flatMap(({ file, specifier }) => {
    const reason = describeForbiddenBrowserImport(specifier);
    return reason ? [`${file}: ${specifier} (${reason})`] : [];
  });
  const envViolations = sources.flatMap(({ file, source }) =>
    Array.from(new Set(source.match(browserProviderEnvReferencePattern) ?? [])).map(
      (name) => `${file}: ${name} (browser source must not reference provider Vite env vars)`,
    ),
  );

  return [...importViolations, ...envViolations];
}

describe("react playground dependency boundary", () => {
  it("depends on React/core/react-shell/runtime packages without Vue shell dependencies", async () => {
    const manifest = await readManifest();
    const allDependencies = {
      ...manifest.dependencies,
      ...manifest.devDependencies,
    };

    expect(allDependencies["@ek-aiot/2d-editor-react"]).toBe("workspace:*");
    expect(allDependencies["@ek-aiot/2d-editor-core"]).toBe("workspace:*");
    expect(allDependencies["@ek-aiot/2d-editor-agent-runtime"]).toBe("workspace:*");
    expect(manifest.scripts?.predev).toContain("@ek-aiot/2d-editor-agent-runtime...");
    expect(manifest.scripts?.predev).toContain("build");
    expect(allDependencies.react).toBeDefined();
    expect(allDependencies["react-dom"]).toBeDefined();

    expect(allDependencies.vue).toBeUndefined();
    expect(allDependencies.pinia).toBeUndefined();
    expect(allDependencies["@ek-aiot/2d-editor"]).toBeUndefined();
  });

  it("keeps runtime server loading in the Vite dev hook and aliases only the browser client", async () => {
    const [viteConfig, vitestConfig, appTsconfig, nodeTsconfig, browserSources, readme] =
      await Promise.all([
        readFile(join(process.cwd(), "vite.config.ts"), "utf8"),
        readFile(join(process.cwd(), "vitest.config.ts"), "utf8"),
        readFile(join(process.cwd(), "tsconfig.app.json"), "utf8"),
        readFile(join(process.cwd(), "tsconfig.node.json"), "utf8"),
        collectProductionBrowserSources(join(process.cwd(), "src")),
        readFile(join(process.cwd(), "README.md"), "utf8"),
      ]);

    expect(viteConfig).toContain('"@ek-aiot/2d-editor-react/style.css"');
    expect(viteConfig).toContain("../../packages/editor-react/style.css");
    expect(viteConfig).toContain("../../packages/editor-react/src/index.ts");
    expect(viteConfig).toContain("../../packages/editor-core/src/index.ts");
    expect(viteConfig).toContain('dedupe: ["react", "react-dom"]');
    expect(viteConfig).toContain('loadEnv(mode, process.cwd(), "")');
    expect(viteConfig).toContain("async configureServer");
    expect(viteConfig).toContain('import("@ek-aiot/2d-editor-agent-runtime/server/node")');
    expect(viteConfig).toContain('import("@ek-aiot/2d-editor-agent-runtime/server/vite")');
    expect(viteConfig).toContain('import("@ek-aiot/2d-editor-agent-runtime/providers/deepseek")');
    expect(viteConfig).toContain("localDemo");
    expect(viteConfig).toContain("allowUnauthenticatedDev: true");
    expect(viteConfig).toContain("trustedHosts");
    expect(viteConfig).not.toContain("VITE_DEEPSEEK_API_KEY");
    expect(viteConfig).not.toMatch(/^\s*define\s*:/m);

    expect(vitestConfig).not.toContain("mergeConfig");
    expect(vitestConfig).not.toContain('from "./vite.config"');
    expect(vitestConfig).toContain('"@ek-aiot/2d-editor-agent-runtime/client"');
    expect(appTsconfig).toContain('"@ek-aiot/2d-editor-agent-runtime/client"');
    expect(appTsconfig).not.toMatch(/agent-runtime\/server|agent-runtime\/providers/);
    expect(nodeTsconfig).toContain('"@ek-aiot/2d-editor-agent-runtime/server/node"');
    expect(nodeTsconfig).toContain('"@ek-aiot/2d-editor-agent-runtime/server/vite"');
    expect(collectImportReferences(browserSources).map(({ specifier }) => specifier)).toContain(
      `${agentRuntimePackage}/client`,
    );
    expect(collectBrowserBoundaryViolations(browserSources)).toEqual([]);

    for (const name of [
      "DEEPSEEK_API_KEY",
      "EK_AGENT_MODEL",
      "EK_AGENT_BASE_URL",
      "EK_AGENT_ENABLE_THINKING",
    ]) {
      expect(readme).toContain(name);
    }
    expect(readme).toContain("agent_not_configured");
    expect(readme).toContain("agentRuntime");
    expect(readme).toContain("agentTarget");
    expect(readme).not.toMatch(
      /OPENAI_API_KEY|OPENAI_BASE_URL|PLAYGROUND_AGENT_|reasoning_delta|deepseek-reasoner/,
    );
  });
});
