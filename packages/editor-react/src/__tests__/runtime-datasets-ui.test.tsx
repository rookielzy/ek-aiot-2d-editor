import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createStage: vi.fn(),
  };
});

import {
  EditorLayout,
  EditorMode,
  EditorSchemaVersion,
  RuntimeHttpDatasetMethod,
  createDefaultCanvasConfig,
  createStage,
  type EditorDocument,
  type RuntimeHttpDataset,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import { ReactEditorShell } from "../ReactEditorShell";
import { createEditorController } from "../controller/editorController";

function createMockStageHandle(): StageHandle {
  return {
    stage: {} as StageHandle["stage"],
    setMode: vi.fn(),
    setTool: vi.fn(),
    setSize: vi.fn(),
    setCanvasConfig: vi.fn(),
    setSnappingConfig: vi.fn(),
    setNodes: vi.fn(),
    setTopologicalConnections: vi.fn(),
    setSelection: vi.fn(),
    setConnectionPortContext: vi.fn(),
    setConnectionPortClarification: vi.fn(),
    setConnectionPortEditTarget: vi.fn(),
    setAgentHighlights: vi.fn(),
    clearAgentHighlights: vi.fn(),
    setBindingValues: vi.fn(),
    setUiTheme: vi.fn(),
    setUiMessages: vi.fn(),
    refreshMaterialDependentNodes: vi.fn(),
    clientToWorldPoint: vi.fn(() => ({ x: 0, y: 0 })),
    zoomBy: vi.fn(),
    resetView: vi.fn(),
    fitToWorld: vi.fn(),
    exportPng: vi.fn(async () => new Blob()),
    cancelActivePreview: vi.fn(),
    destroy: vi.fn(),
  };
}

function createRuntimeDataset(params: Partial<RuntimeHttpDataset> = {}): RuntimeHttpDataset {
  return {
    id: "dataset-1",
    name: "Runtime API",
    enabled: true,
    request: {
      method: RuntimeHttpDatasetMethod.GET,
      url: "https://api.test/live",
      query: [],
      headers: [],
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: { mode: "object", objectPath: "values" },
    ...params,
  };
}

function createDoc(runtimeDatasets: RuntimeHttpDataset[] = []): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: createDefaultCanvasConfig(),
    nodes: [],
    runtimeDatasets,
  };
}

async function render(ui: React.ReactNode): Promise<{ container: HTMLDivElement; root: Root }> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(ui);
  });
  return { container, root };
}

function setNativeValue(input: HTMLInputElement | HTMLSelectElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(input.constructor.prototype, "value");
  descriptor?.set?.call(input, value);
}

async function changeInput(
  input: HTMLInputElement | HTMLSelectElement,
  value: string,
): Promise<void> {
  await act(async () => {
    setNativeValue(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function blur(element: HTMLElement): Promise<void> {
  await act(async () => {
    element.blur();
  });
}

async function click(element: Element | null): Promise<void> {
  if (!(element instanceof HTMLElement)) throw new Error("Missing element");
  await act(async () => {
    element.click();
  });
}

async function waitForTimers(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => globalThis.setTimeout(resolve, 20));
  });
}

beforeEach(() => {
  document.body.innerHTML = "";
  vi.mocked(createStage).mockReset();
  vi.mocked(createStage).mockReturnValue(createMockStageHandle());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("React HTTP data sources UI", () => {
  it("每个 document revision 只生成一份 connector canonical input", async () => {
    const controller = createEditorController();
    const exportDocument = vi.spyOn(controller, "exportDocument");
    const { root } = await render(<ReactEditorShell controller={controller} />);

    expect(exportDocument).toHaveBeenCalledTimes(1);

    await act(async () => {
      controller.setBindingValues({ runtime: 1 });
      controller.actions.setActiveTool("select");
    });
    expect(exportDocument).toHaveBeenCalledTimes(1);

    await act(async () => {
      controller.actions.setCanvasBackgroundColor("#abcdef");
    });
    expect(exportDocument).toHaveBeenCalledTimes(2);

    await act(async () => root.unmount());
  });

  it("通过工具栏打开抽屉，新增并编辑 HTTP 数据源后可测试映射结果", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ values: { "A:run": 1 } }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const controller = createEditorController();
    const { container, root } = await render(<ReactEditorShell controller={controller} />);

    const dataSourcesTrigger = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "数据源",
    );
    if (!(dataSourcesTrigger instanceof HTMLButtonElement)) {
      throw new Error("Missing data sources trigger");
    }
    await act(async () => dataSourcesTrigger.focus());
    await click(dataSourcesTrigger);
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("HTTP 数据源");

    await click(
      [...document.querySelectorAll("button")].find(
        (button) => button.textContent === "新增数据源",
      ) ?? null,
    );
    expect(controller.exportDocument().runtimeDatasets).toHaveLength(1);

    const drawer = document.querySelector('[role="dialog"]');
    if (!(drawer instanceof HTMLElement)) throw new Error("Missing drawer");

    const nameInput = drawer.querySelector(".ek-editor-react__dataset-name-field input");
    if (!(nameInput instanceof HTMLInputElement)) throw new Error("Missing name input");
    await act(async () => {
      nameInput.focus();
    });
    await changeInput(nameInput, "Runtime API");
    await blur(nameInput);
    expect(controller.exportDocument().runtimeDatasets?.[0]?.name).toBe("Runtime API");

    const urlInput = drawer.querySelector(".ek-editor-react__dataset-request-grid input");
    if (!(urlInput instanceof HTMLInputElement)) throw new Error("Missing URL input");
    await act(async () => {
      urlInput.focus();
    });
    await changeInput(urlInput, "https://api.test/values/${site}");
    await blur(urlInput);

    const mappingSelect = drawer.querySelectorAll("select")[1];
    if (!(mappingSelect instanceof HTMLSelectElement)) throw new Error("Missing mapping select");
    await act(async () => {
      mappingSelect.focus();
    });
    await changeInput(mappingSelect, "object");
    await blur(mappingSelect);

    const variableInput = drawer.querySelector(".ek-editor-react__dataset-variable-grid input");
    if (!(variableInput instanceof HTMLInputElement)) throw new Error("Missing variable input");
    await changeInput(variableInput, "north");

    await click(
      [...drawer.querySelectorAll("button")].find((button) => button.textContent === "测试当前") ??
        null,
    );
    await waitForTimers();

    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("https://api.test/values/north");
    expect(drawer.textContent).toContain('"A:run": 1');

    await click(
      [...drawer.querySelectorAll("button")].find((button) => button.textContent === "关闭") ??
        null,
    );
    await waitForTimers();
    expect(document.activeElement).toBe(dataSourcesTrigger);

    await act(async () => root.unmount());
  });

  it("display 模式会轮询启用的 HTTP 数据源并合并到 binding values", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ values: { "A:run": true } }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const controller = createEditorController({
      initialDocument: createDoc([createRuntimeDataset()]),
    });
    const { root } = await render(
      <ReactEditorShell
        controller={controller}
        mode={EditorMode.DISPLAY}
        layout={EditorLayout.FULL}
        bindingValues={{ existing: "host" }}
      />,
    );

    await waitForTimers();

    expect(controller.getSnapshot().bindingValues).toMatchObject({
      existing: "host",
      "A:run": true,
    });

    await act(async () => root.unmount());
  });
});
