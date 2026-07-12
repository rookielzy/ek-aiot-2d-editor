import { describe, expect, expectTypeOf, it } from "vitest";

import * as editor from "../index";
import type {
  AgentCanvasTarget as CoreAgentCanvasTarget,
  AgentContextBudgetPolicy as CoreAgentContextBudgetPolicy,
  AgentContextRedactionPolicy as CoreAgentContextRedactionPolicy,
  AgentDeviceInfoValidationPolicy as CoreAgentDeviceInfoValidationPolicy,
  AgentRuntimeClient as CoreAgentRuntimeClient,
  AgentSafeSummaryBudgetPolicy as CoreAgentSafeSummaryBudgetPolicy,
} from "@ek-aiot/2d-editor-core";
import type {
  AgentCanvasTarget,
  AgentContextBudgetPolicy,
  AgentContextRedactionPolicy,
  AgentDeviceInfoValidationPolicy,
  AgentRuntimeClient,
  AgentSafeSummaryBudgetPolicy,
} from "../index";

describe("editor public api compatibility", () => {
  it("保留既有壳层与 runtime/types 导出", () => {
    expect(editor.EditorShell).toBeDefined();
    expect(editor.DEFAULT_EDITOR_STORE_ID).toBeDefined();
    expect(editor.createEditorStore).toBeTypeOf("function");
    expect(editor.useEditorStore).toBeTypeOf("function");

    const useStore = editor.createEditorStore("compat-test-store");
    expect(useStore).toBeTypeOf("function");

    expect(editor.EditorLayout).toBeDefined();
    expect(editor.EditorMode).toBeDefined();
    expect(editor.EditorLocale).toBeDefined();
    expect(editor.EditorThemeMode).toBeDefined();
    expect(editor.MaterialMergeStrategy).toBeDefined();
    expect(editor.CanvasSizeMode).toBeDefined();
    expect(editor.EditorSchemaVersion).toBeDefined();
    expect(editor.MaterialCategory).toBeDefined();
    expect(editor.RuntimeHttpDatasetMethod).toBeDefined();
    expect(editor.RuntimeHttpDatasetMappingMode).toBeDefined();

    expect(editor.BINDING_VALUES_PROTOCOL_V1).toBe(1);
    expect(editor.parseBindingValuesServerMessageV1).toBeTypeOf("function");
    expect(editor.reduceBindingValuesByServerMessageV1).toBeTypeOf("function");
    expect(editor.stringifyBindingValuesClientMessageV1).toBeTypeOf("function");
    expect(editor.createHttpPollingBindingValuesConnector).toBeTypeOf("function");
    expect(editor.createWebSocketBindingValuesConnector).toBeTypeOf("function");
    expect(editor.collectRequiredBindingKeys).toBeTypeOf("function");
    expect(editor.buildRuntimeDatasetFetchRequest).toBeTypeOf("function");
    expect(editor.mapRuntimeDatasetResponse).toBeTypeOf("function");
    expect(editor.findRuntimeDatasetKeyConflicts).toBeTypeOf("function");
    expect(editor.mergeRuntimeDatasetBindingValues).toBeTypeOf("function");
    expect(editor.createRuntimeHttpDatasetConnector).toBeTypeOf("function");
  });

  it("不再公开旧智能体 runtime 类型契约", async () => {
    const indexText = await import("../index.ts?raw").then((module) => module.default as string);
    const removedPrefix = "Editor" + "Agent";

    expect(indexText).not.toContain(removedPrefix);
    expect(indexText).not.toContain("./types/agent");
    expect(Object.prototype.hasOwnProperty.call(editor, `${removedPrefix}Runtime`)).toBe(false);
  });

  it("公开 provider-neutral Agent core 类型，不公开 runtime/provider adapter", async () => {
    const indexText = await import("../index.ts?raw").then((module) => module.default as string);

    expectTypeOf<AgentRuntimeClient>().toEqualTypeOf<CoreAgentRuntimeClient>();
    expectTypeOf<AgentCanvasTarget>().toEqualTypeOf<CoreAgentCanvasTarget>();
    expectTypeOf<AgentContextRedactionPolicy>().toEqualTypeOf<CoreAgentContextRedactionPolicy>();
    expectTypeOf<AgentContextBudgetPolicy>().toEqualTypeOf<CoreAgentContextBudgetPolicy>();
    expectTypeOf<AgentSafeSummaryBudgetPolicy>().toEqualTypeOf<CoreAgentSafeSummaryBudgetPolicy>();
    expectTypeOf<AgentDeviceInfoValidationPolicy>().toEqualTypeOf<CoreAgentDeviceInfoValidationPolicy>();

    expect(indexText).toContain("AgentRuntimeClient");
    expect(indexText).toContain("AgentCanvasTarget");
    expect(indexText).not.toContain("AgentDrawer");
    expect(indexText).not.toContain("useAgentReview");
    expect(indexText).not.toContain("@ek-aiot/2d-editor-agent-runtime");
    expect(indexText).not.toContain("DeepSeek");
    expect(indexText).not.toContain("OpenAI");
    expect(indexText).not.toContain("rawPrompt");
    expect(indexText).not.toContain("rawProviderResponse");
    expect(indexText).not.toContain("reasoning");
  });
});
