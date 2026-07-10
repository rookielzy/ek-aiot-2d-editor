import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

type PackageJson = {
  private?: boolean;
  type?: string;
  main?: string;
  module?: string;
  types?: string;
  exports?: Record<string, { types: string; import: string }>;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

const packageRoot = fileURLToPath(new URL("../../", import.meta.url));
const expectedExports = {
  "./client": {
    types: "./dist/client/index.d.ts",
    import: "./dist/client/index.js",
  },
  "./protocol": {
    types: "./dist/protocol.d.ts",
    import: "./dist/protocol.js",
  },
  "./server/node": {
    types: "./dist/server/node.d.ts",
    import: "./dist/server/node.js",
  },
  "./server/vite": {
    types: "./dist/server/vite.d.ts",
    import: "./dist/server/vite.js",
  },
  "./providers/deepseek": {
    types: "./dist/providers/deepseek.d.ts",
    import: "./dist/providers/deepseek.js",
  },
};

function readPackageJson(filePath: string): PackageJson {
  return JSON.parse(readFileSync(filePath, "utf8")) as PackageJson;
}

function declaredDependencies(packageJson: PackageJson): string[] {
  return [
    ...Object.keys(packageJson.dependencies ?? {}),
    ...Object.keys(packageJson.peerDependencies ?? {}),
    ...Object.keys(packageJson.devDependencies ?? {}),
  ];
}

describe("agent runtime package export boundary", () => {
  it("is private ESM with only explicit subpath exports and no root fallback", () => {
    const packageJson = readPackageJson(path.join(packageRoot, "package.json"));

    expect(packageJson.private).toBe(true);
    expect(packageJson.type).toBe("module");
    expect(packageJson).not.toHaveProperty("main");
    expect(packageJson).not.toHaveProperty("module");
    expect(packageJson).not.toHaveProperty("types");
    expect(packageJson.exports).toEqual(expectedExports);
    expect(Object.hasOwn(packageJson.exports ?? {}, ".")).toBe(false);
    expect(existsSync(path.join(packageRoot, "src/index.ts"))).toBe(false);
  });

  it("declares matching source entries for every exported subpath", () => {
    const viteConfig = readFileSync(path.join(packageRoot, "vite.config.ts"), "utf8");
    const sourceEntries = [
      "src/client/index.ts",
      "src/protocol.ts",
      "src/server/node.ts",
      "src/server/vite.ts",
      "src/providers/deepseek.ts",
    ];

    for (const sourceEntry of sourceEntries) {
      expect(existsSync(path.join(packageRoot, sourceEntry))).toBe(true);
      expect(viteConfig).toContain(`./${sourceEntry}`);
    }
  });

  it("keeps runtime/provider and AI dependencies out of released editor packages", () => {
    const releasedPackages = [
      path.resolve(packageRoot, "../editor-core/package.json"),
      path.resolve(packageRoot, "../editor/package.json"),
      path.resolve(packageRoot, "../editor-react/package.json"),
    ];
    const forbiddenDependencies = [
      "@ek-aiot/2d-editor-agent-runtime",
      "@modelcontextprotocol/sdk",
      "ai",
      "openai",
      "deepseek",
      "@ai-sdk/openai",
      "@langchain/core",
      "@langchain/langgraph",
    ];

    for (const packagePath of releasedPackages) {
      const dependencies = declaredDependencies(readPackageJson(packagePath));
      expect(dependencies.filter((name) => forbiddenDependencies.includes(name))).toEqual([]);
    }
  });

  it("allows the runtime dependency only in playground hosts that import the browser client", () => {
    const playgrounds = [
      {
        manifest: path.resolve(packageRoot, "../../apps/playground/package.json"),
        app: path.resolve(packageRoot, "../../apps/playground/src/App.vue"),
      },
      {
        manifest: path.resolve(packageRoot, "../../apps/react-playground/package.json"),
        app: path.resolve(packageRoot, "../../apps/react-playground/src/App.tsx"),
      },
    ];

    for (const playground of playgrounds) {
      const packageJson = readPackageJson(playground.manifest);
      expect(packageJson.dependencies?.["@ek-aiot/2d-editor-agent-runtime"]).toBe("workspace:*");

      const appSource = readFileSync(playground.app, "utf8");
      expect(appSource).toContain('from "@ek-aiot/2d-editor-agent-runtime/client"');
      expect(appSource).not.toMatch(/agent-runtime\/(?:server|providers)/);
    }
  });
});
