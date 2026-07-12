import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type PackageManifest = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
};

async function readManifest(): Promise<PackageManifest> {
  const raw = await readFile(join(process.cwd(), "package.json"), "utf8");
  return JSON.parse(raw) as PackageManifest;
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
    const [viteConfig, vitestConfig, appTsconfig, nodeTsconfig, appSource, readme] =
      await Promise.all([
        readFile(join(process.cwd(), "vite.config.ts"), "utf8"),
        readFile(join(process.cwd(), "vitest.config.ts"), "utf8"),
        readFile(join(process.cwd(), "tsconfig.app.json"), "utf8"),
        readFile(join(process.cwd(), "tsconfig.node.json"), "utf8"),
        readFile(join(process.cwd(), "src/App.tsx"), "utf8"),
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
    expect(appSource).toContain('from "@ek-aiot/2d-editor-agent-runtime/client"');
    expect(appSource).not.toMatch(/deepseek|providers\/|server\//i);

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
