import { describe, expect, it } from "vitest";

import * as api from "../index";

describe("editor-react public api", () => {
  it("只暴露 Unit1 scaffold 的最小公共入口", () => {
    expect(api.ReactEditorShell).toBeTypeOf("function");

    const forbidden = [
      "EditorShell",
      "createEditorStore",
      "useEditorStore",
      "DEFAULT_EDITOR_STORE_ID",
    ];
    const record = api as Record<string, unknown>;
    for (const key of forbidden) {
      expect(record[key]).toBeUndefined();
    }
  });
});
