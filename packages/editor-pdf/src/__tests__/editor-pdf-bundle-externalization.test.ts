import { describe, expect, it } from "vitest";

import packageJsonText from "../../package.json?raw";
import viteConfigText from "../../vite.config.ts?raw";
import editorCorePackageJsonText from "../../../editor-core/package.json?raw";
import editorPackageJsonText from "../../../editor/package.json?raw";
import editorReactPackageJsonText from "../../../editor-react/package.json?raw";

interface PackageJsonShape {
  name?: string;
  version?: string;
  type?: string;
  files?: string[];
  exports?: Record<string, { import?: string; types?: string } | string>;
  publishConfig?: { access?: string };
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

function parsePackageJson(raw: string): PackageJsonShape {
  return JSON.parse(raw) as PackageJsonShape;
}

describe("editor-pdf bundle externalization", () => {
  it("声明 pdfjs-dist 与 editor-core 依赖并在打包层 external，保持仅 ESM 与 workspace 同步版本", () => {
    const packageJson = parsePackageJson(packageJsonText);
    const corePackageJson = parsePackageJson(editorCorePackageJsonText);

    expect(packageJson.name).toBe("@ek-aiot/2d-editor-pdf");
    expect(packageJson.type).toBe("module");
    expect(packageJson.version).toBe(corePackageJson.version);
    expect(packageJson.files).toEqual(["dist"]);
    expect(packageJson.publishConfig?.access).toBe("public");
    expect(packageJson.exports?.["."]).toEqual({
      types: "./dist/index.d.ts",
      import: "./dist/index.js",
    });

    expect(packageJson.dependencies?.["pdfjs-dist"]).toBeDefined();
    expect(packageJson.dependencies?.["@ek-aiot/2d-editor-core"]).toBeDefined();

    expect(viteConfigText).toContain('formats: ["es"]');
    expect(viteConfigText).toContain("pdfjs-dist");
    expect(viteConfigText).toContain("@ek-aiot/2d-editor-core");
    expect(viteConfigText).toContain("builtinModules");
  });

  it("保持 editor-core、editor、editor-react 均不依赖 pdfjs-dist", () => {
    const nonPdfPackages = [
      parsePackageJson(editorCorePackageJsonText),
      parsePackageJson(editorPackageJsonText),
      parsePackageJson(editorReactPackageJsonText),
    ];

    for (const pkg of nonPdfPackages) {
      expect(pkg.dependencies?.["pdfjs-dist"]).toBeUndefined();
      expect(pkg.peerDependencies?.["pdfjs-dist"]).toBeUndefined();
      expect(pkg.devDependencies?.["pdfjs-dist"]).toBeUndefined();
    }
  });
});
