import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

type PackageJsonShape = {
  private?: boolean;
  type?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

const appRoot = process.cwd();
const repoRoot = path.resolve(appRoot, "../..");

function readJson(filePath: string): PackageJsonShape {
  return JSON.parse(readFileSync(filePath, "utf8")) as PackageJsonShape;
}

function collectFiles(dir: string, predicate: (filePath: string) => boolean): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = path.join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      if (entry === "node_modules" || entry === "dist") continue;
      files.push(...collectFiles(fullPath, predicate));
    } else if (predicate(fullPath)) {
      files.push(fullPath);
    }
  }
  return files;
}

describe("MCP app package boundary", () => {
  it("declares a private ESM app with build, typecheck, test and dev scripts", () => {
    const packageJson = readJson(path.join(appRoot, "package.json"));

    expect(packageJson.private).toBe(true);
    expect(packageJson.type).toBe("module");
    expect(packageJson.scripts?.build).toContain("vite build");
    expect(packageJson.scripts?.typecheck).toContain("tsconfig.json");
    expect(packageJson.scripts?.test).toContain("vitest run");
    expect(packageJson.scripts?.dev).toContain("tsx src/index.ts");
  });

  it("keeps MCP SDK dependency local to the MCP app", () => {
    const packageJson = readJson(path.join(appRoot, "package.json"));
    expect(packageJson.dependencies?.["@modelcontextprotocol/sdk"]).toBeDefined();
    expect(packageJson.dependencies?.zod).toBeDefined();
    expect(packageJson.dependencies?.["@ek-aiot/2d-editor-agent"]).toBe("workspace:*");
    expect(packageJson.dependencies?.ai).toBeUndefined();
    expect(packageJson.dependencies?.["@ai-sdk/openai"]).toBeUndefined();
    expect(packageJson.dependencies?.["@ai-sdk/anthropic"]).toBeUndefined();
    expect(packageJson.dependencies?.openai).toBeUndefined();
    expect(packageJson.dependencies?.["@anthropic-ai/sdk"]).toBeUndefined();

    const publishedPackages = [
      "packages/editor-core/package.json",
      "packages/editor-agent/package.json",
      "packages/editor/package.json",
      "packages/editor-react/package.json",
    ];
    for (const relativePath of publishedPackages) {
      const metadata = readJson(path.join(repoRoot, relativePath));
      expect(metadata.dependencies?.["@modelcontextprotocol/sdk"]).toBeUndefined();
      expect(metadata.peerDependencies?.["@modelcontextprotocol/sdk"]).toBeUndefined();
    }
  });

  it("does not import UI frameworks, model runtimes or provider SDKs in app source", () => {
    const sourceFiles = collectFiles(path.join(appRoot, "src"), (filePath) =>
      filePath.endsWith(".ts"),
    );
    const forbiddenPattern =
      /from\s+["'](?:vue|react|react-dom|pinia|konva|ai|@ai-sdk\/[^"']+|openai|@anthropic-ai\/sdk)["']/;
    const offenders = sourceFiles.filter((filePath) =>
      forbiddenPattern.test(readFileSync(filePath, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("limits MCP SDK imports to server, transport, adapter and tests", () => {
    const sourceFiles = collectFiles(path.join(appRoot, "src"), (filePath) =>
      filePath.endsWith(".ts"),
    );
    const offenders = sourceFiles.filter((filePath) => {
      const text = readFileSync(filePath, "utf8");
      if (!text.includes("@modelcontextprotocol/sdk")) return false;
      return !/src\/(?:server\.ts|transports\/|tools\/editorToolsAdapter\.ts|__tests__\/)/.test(
        filePath.replaceAll("\\", "/"),
      );
    });
    expect(offenders).toEqual([]);
  });

  it("documents MCP safety boundaries without provider secrets", () => {
    const readme = readFileSync(path.join(appRoot, "README.md"), "utf8");
    const vueDocs = readFileSync(path.join(repoRoot, "docs/integration.md"), "utf8");
    const reactDocs = readFileSync(path.join(repoRoot, "docs/integration-react.md"), "utf8");
    const combined = `${readme}\n${vueDocs}\n${reactDocs}`;

    expect(combined).toContain("does not need provider API keys");
    expect(combined).toContain("stdout is protocol-only");
    expect(combined).toContain("Write is disabled by default");
    expect(combined).toContain("baseline");
    expect(combined).toContain("allowed roots");
    expect(combined).not.toContain("sk-");
    expect(combined).not.toContain("Bearer secret");
    expect(combined).not.toContain('"bindingValues":');
  });
});
