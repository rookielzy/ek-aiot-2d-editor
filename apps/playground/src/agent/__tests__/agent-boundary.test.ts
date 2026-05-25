import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseConfigFileTextToJson } from "typescript";
import { describe, expect, it } from "vitest";

const playgroundRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const packageJsonPath = join(playgroundRoot, "package.json");
const workspaceRoot = join(playgroundRoot, "../..");
const tsconfigAppPath = join(playgroundRoot, "tsconfig.app.json");
const tsconfigNodePath = join(playgroundRoot, "tsconfig.node.json");

const browserSafeEntries = ["src/App.vue", "src/main.ts", "src/agent/types.ts", "src/agent/client"];

const aiRuntimeImportPattern =
  /(?:from\s+["'](?:ai|@ai-sdk\/[^"']+|@openai\/[^"']+)["']|import\s+["'](?:ai|@ai-sdk\/[^"']+|@openai\/[^"']+)["'])/;
const serverImportPattern =
  /(?:from\s+["'][^"']*agent\/server(?:\/[^"']*)?["']|from\s+["'](?:\.\.\/server|\.\/server)(?:\/[^"']*)?["'])/;
const packageJsonsWithoutAiRuntime = [
  "package.json",
  "packages/editor/package.json",
  "packages/editor-core/package.json",
  "packages/editor-agent/package.json",
  "packages/editor-react/package.json",
];

function readJson(path: string): unknown {
  const source = readFileSync(path, "utf8");
  try {
    return JSON.parse(source);
  } catch {
    // tsconfig files are JSONC; use TypeScript's parser so path globs containing /* stay intact.
  }

  const parsed = parseConfigFileTextToJson(path, source);
  if (parsed.error) throw new Error(parsed.error.messageText.toString());
  return parsed.config;
}

function collectFiles(path: string): string[] {
  if (!existsSync(path)) return [];
  if (statSync(path).isFile()) return /\.(ts|tsx|vue)$/.test(path) ? [path] : [];

  const entries = readdirSync(path, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const nextPath = join(path, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(nextPath));
    } else if (/\.(ts|tsx|vue)$/.test(entry.name)) {
      files.push(nextPath);
    }
  }

  return files;
}

function readBrowserSafeFiles(): { path: string; source: string }[] {
  return browserSafeEntries
    .flatMap((entry) => collectFiles(join(playgroundRoot, entry)))
    .map((path) => ({ path, source: readFileSync(path, "utf8") }));
}

describe("playground agent browser/server boundary", () => {
  it("keeps AI SDK dependencies scoped to playground", () => {
    const packageJson = readJson(packageJsonPath) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    expect(packageJson.dependencies?.["@ek-aiot/2d-editor-agent"]).toBe("workspace:*");
    expect(packageJson.dependencies?.ai).toMatch(/^\^6\./);
    expect(packageJson.dependencies?.["@ai-sdk/openai"]).toMatch(/^\^3\./);
    expect(packageJson.dependencies?.zod).toMatch(/^\^4\./);

    const leakedPackages = packageJsonsWithoutAiRuntime.flatMap((path) => {
      const packageJson = readJson(join(workspaceRoot, path)) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const dependencies = {
        ...(packageJson.dependencies ?? {}),
        ...(packageJson.devDependencies ?? {}),
      };
      return ["ai", "@ai-sdk/openai"].some((name) => dependencies[name]) ? [path] : [];
    });

    expect(leakedPackages).toEqual([]);
  });

  it("typechecks server files through node tsconfig and excludes them from browser tsconfig", () => {
    const tsconfigApp = readJson(tsconfigAppPath) as { exclude?: string[] };
    const tsconfigNode = readJson(tsconfigNodePath) as { include?: string[] };

    expect(tsconfigNode.include).toContain("src/agent/server/**/*.ts");
    expect(tsconfigApp.exclude).toContain("src/agent/server/**/*.ts");
  });

  it("does not import AI runtime or server modules from browser-safe files", () => {
    const browserSafeFiles = readBrowserSafeFiles();
    expect(browserSafeFiles.map(({ path }) => relative(playgroundRoot, path))).toContain(
      "src/agent/client/agentClient.ts",
    );

    const violations = browserSafeFiles.flatMap(({ path, source }) => {
      const messages: string[] = [];
      if (aiRuntimeImportPattern.test(source)) {
        messages.push(`${relative(playgroundRoot, path)} imports an AI runtime package`);
      }
      if (serverImportPattern.test(source)) {
        messages.push(`${relative(playgroundRoot, path)} imports an agent server module`);
      }
      return messages;
    });

    expect(violations).toEqual([]);
  });
});
