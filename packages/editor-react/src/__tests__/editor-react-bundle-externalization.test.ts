import { describe, expect, it } from "vitest";

import packageJsonText from "../../package.json?raw";
import viteConfigText from "../../vite.config.ts?raw";
import buildStyleScriptText from "../../scripts/build-style.mjs?raw";

type PackageJsonShape = {
  name?: string;
  type?: string;
  files?: string[];
  exports?: Record<string, unknown>;
  publishConfig?: { access?: string };
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

describe("editor-react bundle externalization", () => {
  const removedAgentPackage = "@ek-aiot/2d-editor-" + "agent";

  it("声明 core 依赖 + React/Konva peers，并保持 Vue/Pinia-free", () => {
    const packageJson = JSON.parse(packageJsonText) as PackageJsonShape;

    expect(packageJson.name).toBe("@ek-aiot/2d-editor-react");
    expect(packageJson.type).toBe("module");
    expect(packageJson.files).toEqual(["dist"]);
    expect(packageJson.publishConfig?.access).toBe("public");

    expect(packageJson.dependencies?.["@ek-aiot/2d-editor-core"]).toBeDefined();

    expect(packageJson.peerDependencies?.react).toBeDefined();
    expect(packageJson.peerDependencies?.["react-dom"]).toBeDefined();
    expect(packageJson.peerDependencies?.konva).toBeDefined();

    expect(packageJson.peerDependencies?.vue).toBeUndefined();
    expect(packageJson.peerDependencies?.pinia).toBeUndefined();
    expect(packageJson.dependencies?.["@ek-aiot/2d-editor"]).toBeUndefined();
    expect(packageJson.dependencies?.[removedAgentPackage]).toBeUndefined();
    expect(packageJson.dependencies?.ai).toBeUndefined();
    expect(packageJson.dependencies?.["@modelcontextprotocol/sdk"]).toBeUndefined();
    expect(packageJson.dependencies?.["@ai-sdk/openai"]).toBeUndefined();
    expect(packageJson.dependencies?.["@ai-sdk/anthropic"]).toBeUndefined();
    expect(packageJson.dependencies?.openai).toBeUndefined();
    expect(packageJson.dependencies?.["@anthropic-ai/sdk"]).toBeUndefined();
  });

  it("Vite external 覆盖 React/ReactDOM/Konva/core + Node builtins，且不包含 Vue/Pinia", () => {
    expect(viteConfigText).toContain("react");
    expect(viteConfigText).toContain("react-dom");
    expect(viteConfigText).toContain("konva");
    expect(viteConfigText).toContain("@ek-aiot/2d-editor-core");

    expect(viteConfigText).toContain("builtinModules");

    expect(viteConfigText).not.toContain("vue");
    expect(viteConfigText).not.toContain("pinia");
    expect(viteConfigText).not.toContain(removedAgentPackage);
  });

  it("style.css export 有明确的 dist 产物策略", () => {
    const packageJson = JSON.parse(packageJsonText) as PackageJsonShape;
    expect(packageJson.exports?.["./style.css"]).toBe("./dist/style.css");
    expect(packageJson.scripts?.["build:style"]).toContain("build-style.mjs");
    expect(packageJson.scripts?.build).toContain("build:style");

    expect(buildStyleScriptText).toContain("style.css");
    expect(buildStyleScriptText).toContain("dist");
  });
});
