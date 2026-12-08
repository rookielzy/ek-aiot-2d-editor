// @vitest-environment node
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { parse } from "postcss";
import { createServer } from "vite";
import { expect, it } from "vitest";

it("compiles shared shell layout declarations through the playground Vite pipeline", async () => {
  await promisify(execFile)(process.execPath, [
    resolve("../../packages/editor-react/scripts/build-style.mjs"),
    resolve("../../packages/editor-react"),
    ".ek-editor-react",
  ]);
  const cacheDir = await mkdtemp(join(tmpdir(), "react-shell-style-"));
  const server = await createServer({
    cacheDir,
    server: { middlewareMode: true, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: "custom",
  });

  try {
    const result = await server.transformRequest("/src/style.css?direct");
    expect(result).not.toBeNull();
    const css = parse(result!.code);
    const declarations = (selector: string) => {
      const values: Record<string, string> = {};
      css.walkRules((rule) => {
        if (rule.parent?.type !== "root") return;
        if (!rule.selectors.includes(selector)) return;
        rule.walkDecls((declaration) => {
          values[declaration.prop] = declaration.value;
        });
      });
      return values;
    };

    expect(declarations(".ek-editor-react.ek-shell")).toMatchObject({
      container: "ek-shell / inline-size",
    });
    expect(declarations(".ek-editor-react .ek-shell-frame")).toMatchObject({
      display: "flex",
      "flex-direction": "column",
    });
    expect(declarations(".ek-editor-react .ek-shell-workarea")).toMatchObject({
      display: "flex",
      flex: "1",
    });
    expect(declarations(".ek-editor-react .ek-shell-rail")).toMatchObject({
      display: "flex",
      "flex-direction": "column",
    });
    expect(declarations(".ek-editor-react .ek-shell-panel")).toMatchObject({
      display: "flex",
      position: "absolute",
    });
    expect(declarations(".ek-editor-react .ek-shell-canvas")).toMatchObject({
      position: "relative",
      flex: "1",
    });
    expect(
      declarations(
        ".ek-editor-react .ek-shell-panel-body > .ek-ui-tabs-content:has(.ek-agent-workspace)",
      ),
    ).toEqual({});
    expect(
      declarations(
        ".ek-editor-react .ek-shell-panel-body > .ek-ui-tabs-content:not([hidden]):has(.ek-agent-workspace)",
      ),
    ).toMatchObject({
      display: "flex",
      "flex-direction": "column",
      overflow: "hidden",
    });
    css.walkAtRules("apply", () => {
      throw new Error("Uncompiled Tailwind @apply reached the browser");
    });
  } finally {
    await server.close();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
