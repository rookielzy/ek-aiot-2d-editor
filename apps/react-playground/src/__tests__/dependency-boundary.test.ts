import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type PackageManifest = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

async function readManifest(): Promise<PackageManifest> {
  const raw = await readFile(join(process.cwd(), "package.json"), "utf8");
  return JSON.parse(raw) as PackageManifest;
}

describe("react playground dependency boundary", () => {
  it("depends on React/core/react-shell packages without Vue shell dependencies", async () => {
    const manifest = await readManifest();
    const allDependencies = {
      ...manifest.dependencies,
      ...manifest.devDependencies,
    };

    expect(allDependencies["@ek-aiot/2d-editor-react"]).toBe("workspace:*");
    expect(allDependencies["@ek-aiot/2d-editor-agent"]).toBe("workspace:*");
    expect(allDependencies["@ek-aiot/2d-editor-core"]).toBe("workspace:*");
    expect(allDependencies.react).toBeDefined();
    expect(allDependencies["react-dom"]).toBeDefined();

    expect(allDependencies.vue).toBeUndefined();
    expect(allDependencies.pinia).toBeUndefined();
    expect(allDependencies["@ek-aiot/2d-editor"]).toBeUndefined();
  });

  it("aliases the React package CSS subpath to source CSS", async () => {
    const config = await readFile(join(process.cwd(), "vite.config.ts"), "utf8");

    expect(config).toContain('"@ek-aiot/2d-editor-react/style.css"');
    expect(config).toContain('"@ek-aiot/2d-editor-agent"');
    expect(config).toContain("../../packages/editor-agent/src/index.ts");
    expect(config).toContain("../../packages/editor-react/style.css");
    expect(config).toContain("../../packages/editor-react/src/index.ts");
    expect(config).toContain("../../packages/editor-core/src/index.ts");
    expect(config).toContain('dedupe: ["react", "react-dom"]');
  });
});
