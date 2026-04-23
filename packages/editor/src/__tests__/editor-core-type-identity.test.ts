import type {
  BindingValues as CoreBindingValues,
  CreateStageOptions as CoreCreateStageOptions,
  EditorDocument as CoreEditorDocument,
  NodeInstance as CoreNodeInstance,
  StageHandle as CoreStageHandle,
} from "@ek-aiot/2d-editor-core";
import { describe, expectTypeOf, it } from "vitest";

import type {
  CreateStageOptions as EditorCreateStageOptions,
  StageHandle as EditorStageHandle,
} from "../canvas/createStage";
import type { BindingValues as EditorBindingValues } from "../types/runtime";
import type {
  EditorDocument as EditorDocumentType,
  NodeInstance as EditorNodeInstance,
} from "../types/schema";

describe("editor/core type identity", () => {
  it("关键类型在 editor 与 core 之间保持同构可赋值", () => {
    expectTypeOf<EditorBindingValues>().toEqualTypeOf<CoreBindingValues>();
    expectTypeOf<EditorNodeInstance>().toEqualTypeOf<CoreNodeInstance>();
    expectTypeOf<EditorDocumentType>().toEqualTypeOf<CoreEditorDocument>();
    expectTypeOf<EditorCreateStageOptions>().toEqualTypeOf<CoreCreateStageOptions>();
    expectTypeOf<EditorStageHandle>().toEqualTypeOf<CoreStageHandle>();
  });
});
