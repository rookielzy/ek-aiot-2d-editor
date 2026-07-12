import { readdirSync, readFileSync, statSync } from "node:fs";

import { describe, expect, expectTypeOf, it } from "vitest";

import * as api from "../index";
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
  ReactEditorShellProps,
} from "../index";

function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = `${dir}/${entry}`;
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      if (entry === "__tests__") continue;
      files.push(...collectSourceFiles(fullPath));
      continue;
    }
    if (fullPath.endsWith(".ts") || fullPath.endsWith(".tsx")) files.push(fullPath);
  }
  return files;
}

describe("editor-react public api", () => {
  it("暴露 React shell/toolbar/hotkeys/controller 入口，并保持 Vue/Pinia-free", () => {
    const record = api as Record<string, unknown>;

    expect(record.ReactEditorShell).toBeTypeOf("function");
    expect(record.EditorToolbar).toBeTypeOf("function");
    expect(record.CanvasHost).toBeTypeOf("function");
    expect(record.createEditorController).toBeTypeOf("function");
    expect(record.ApplyDocumentHistoryPolicy).toBeTypeOf("object");
    expect(record.EditorControllerProvider).toBeTypeOf("function");
    expect(record.useEditorController).toBeTypeOf("function");
    expect(record.useEditorSnapshot).toBeTypeOf("function");
    expect(record.useEditorHotkeys).toBeTypeOf("function");
    expect(record.createRuntimeHttpDatasetConnector).toBeTypeOf("function");
    expect(record.RuntimeHttpDatasetMethod).toBeTypeOf("object");
    expect(record.RuntimeHttpDatasetMappingMode).toBeTypeOf("object");
    expect(record.setMaterialDragPayload).toBeTypeOf("function");
    expect(record.getMaterialDragPayload).toBeTypeOf("function");
    expect(record.MATERIAL_DND_MIME_TYPE).toBeTypeOf("string");
    expect(record.createBuiltinMaterials).toBeTypeOf("function");
    expect(record.resolveReactEditorMaterials).toBeTypeOf("function");
    expect(record.MaterialMergeStrategy).toBeTypeOf("object");

    const forbidden = [
      "EditorShell",
      "createEditorStore",
      "useEditorStore",
      "DEFAULT_EDITOR_STORE_ID",
      "EditorControllerContext",
      "useGeometryDraft",
      "useRuntimeRuleDraft",
      "EditorAgentRuntime",
      "EditorAgentProposal",
      "AgentDrawer",
      "useAgentReview",
      "AgentRuntimeHandler",
      "AgentRuntimeEndpointConfig",
    ];
    for (const key of forbidden) {
      expect(record[key]).toBeUndefined();
    }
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
    expect(indexText).not.toContain("Anthropic");
    expect(indexText).not.toContain("Gemini");
    expect(indexText).not.toContain("rawPrompt");
    expect(indexText).not.toContain("rawProviderResponse");
    expect(indexText).not.toContain("reasoning");
  });

  it("React message overrides 继续接受旧 Agent key", () => {
    type MessagesOverride = NonNullable<ReactEditorShellProps["messages"]>;

    expectTypeOf<MessagesOverride>().toMatchTypeOf<{
      agent?: {
        subtitle?: string;
        promptLabel?: string;
        audit?: string;
        propose?: string;
        approve?: string;
        denied?: string;
        severityWarning?: string;
        statusError?: string;
        categoryRuntimeDataset?: string;
      };
    }>();
  });

  it("React package source 不导入 Vue、Pinia 或 Vue 壳层包", () => {
    const srcDir = `${process.cwd()}/src`;
    const files = collectSourceFiles(srcDir);
    const forbiddenPackages = [
      "vue",
      "pinia",
      "@ek-aiot/2d-editor",
      "@ek-aiot/2d-editor-agent-runtime",
      "ai",
      "@ai-sdk/openai",
      "@ai-sdk/anthropic",
      "@ai-sdk/google",
      "@modelcontextprotocol/sdk",
      "openai",
      "@anthropic-ai/sdk",
      "@google/generative-ai",
      "@langchain/core",
      "langchain",
    ];
    const importPattern =
      /\bimport\s+(?:type\s+)?(?:[^"'()]*?\s+from\s+)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

    const offenders = files.filter((file) => {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(importPattern)) {
        const specifier = match[1] ?? match[2];
        if (!specifier) continue;
        if (
          forbiddenPackages.some(
            (packageName) => specifier === packageName || specifier.startsWith(`${packageName}/`),
          )
        ) {
          return true;
        }
      }
      return false;
    });

    expect(offenders).toEqual([]);
  });
});
