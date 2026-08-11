import { describe, expect, it } from "vitest";

import packageJsonText from "../../package.json?raw";
import viteConfigText from "../../vite.config.ts?raw";

describe("editor bundle externalization", () => {
  it("声明编辑器运行时依赖并在打包层 external", () => {
    const packageJson = JSON.parse(packageJsonText) as {
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };

    expect(packageJson.dependencies?.["@ek-aiot/2d-editor-core"]).toBeDefined();
    expect(packageJson.dependencies?.dompurify).toBeDefined();
    expect(packageJson.dependencies?.["markdown-it"]).toBeDefined();
    expect(packageJson.peerDependencies?.vue).toBeDefined();
    expect(packageJson.peerDependencies?.pinia).toBeDefined();
    expect(packageJson.peerDependencies?.konva).toBeDefined();

    expect(viteConfigText).toContain("@ek-aiot/2d-editor-core");
    expect(viteConfigText).toContain("dompurify");
    expect(viteConfigText).toContain("markdown-it");
    expect(viteConfigText).toContain("vue");
    expect(viteConfigText).toContain("pinia");
    expect(viteConfigText).toContain("konva");
  });
});
