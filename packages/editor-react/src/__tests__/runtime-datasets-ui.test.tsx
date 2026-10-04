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
  type EditorMode as EditorModeType,
  type EditorLayout as EditorLayoutType,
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

async function mountDatasetShell() {
  const controller = createEditorController();
  let mode: EditorModeType = EditorMode.EDIT;
  let layout: EditorLayoutType = EditorLayout.FULL;
  let disposed = false;
  const { container, root } = await render(
    <ReactEditorShell controller={controller} mode={mode} layout={layout} />,
  );
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
  const button = (name: string) =>
    [...(dialog() ?? container).querySelectorAll<HTMLButtonElement>("button")].find(
      (element) => (element.getAttribute("aria-label") ?? element.textContent?.trim()) === name,
    )!;
  const field = (name: string) => {
    const named = dialog().querySelector<HTMLInputElement>(`[aria-label="${name}"]`);
    const labeled = [...dialog().querySelectorAll("label")]
      .find(
        (element) =>
          element.textContent?.trim() === name ||
          element.firstElementChild?.textContent?.trim() === name,
      )
      ?.querySelector<HTMLInputElement>("input, select, textarea");
    if (!named && !labeled) throw new Error(`Missing field ${name}`);
    return (named ?? labeled)!;
  };
  const input = async (name: string, value: string, terminal = "blur") => {
    const element = field(name);
    await act(async () => {
      element.focus();
      setNativeValue(element, value);
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      if (terminal === "blur") element.blur();
      else if (terminal !== "draft")
        element.dispatchEvent(
          new KeyboardEvent("keydown", { key: terminal, bubbles: true, cancelable: true }),
        );
    });
    return element;
  };
  const rerender = async () => {
    await act(async () => {
      root.render(<ReactEditorShell controller={controller} mode={mode} layout={layout} />);
    });
  };
  return {
    controller,
    dialog,
    button,
    field,
    input,
    click: (name: string) => click(button(name)),
    undo: async () => {
      await act(async () => {
        controller.actions.undo();
      });
    },
    redo: async () => {
      await act(async () => {
        controller.actions.redo();
      });
    },
    setMode: async (value: EditorModeType) => {
      mode = value;
      await rerender();
    },
    setLayout: async (value: EditorLayoutType) => {
      layout = value;
      await rerender();
    },
    dispose: async () => {
      if (disposed) return;
      disposed = true;
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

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

    const control = (name: string) =>
      [...drawer.querySelectorAll("label")]
        .find((label) => label.firstElementChild?.textContent?.trim() === name)
        ?.querySelector("input, select, textarea");
    const nameInput = control("名称");
    if (!(nameInput instanceof HTMLInputElement)) throw new Error("Missing name input");
    await act(async () => {
      nameInput.focus();
    });
    await changeInput(nameInput, "Runtime API");
    await blur(nameInput);
    expect(controller.exportDocument().runtimeDatasets?.[0]?.name).toBe("Runtime API");

    const urlInput = control("URL");
    if (!(urlInput instanceof HTMLInputElement)) throw new Error("Missing URL input");
    await act(async () => {
      urlInput.focus();
    });
    await changeInput(urlInput, "https://api.test/values/${site}");
    await blur(urlInput);

    const mappingSelect = control("模式");
    if (!(mappingSelect instanceof HTMLSelectElement)) throw new Error("Missing mapping select");
    await act(async () => {
      mappingSelect.focus();
    });
    await changeInput(mappingSelect, "object");
    await blur(mappingSelect);

    const variableInput = control("site");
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

describe("ReactEditorShell 数据源配置契约", () => {
  it("所有请求和映射字段进入真实文档，复制、排序和删除保持明确选择", async () => {
    const ui = await mountDatasetShell();
    try {
      await ui.click("数据源");
      expect(ui.dialog().textContent).toContain("暂无数据源");
      await ui.click("新增数据源");
      await ui.input("名称", "North", "Enter");
      await ui.input("URL", "https://api.test/north");
      await ui.input("keys 参数名", "points");
      await ui.input("轮询间隔（ms）", "7000");
      await ui.input("超时（ms）", "4500");
      await ui.input("JSON Body", '{"site":"north"}', "Enter");
      await ui.click("新增 Query");
      await ui.input("Query Key 1", "site");
      await ui.input("Query Value 1", "north");
      await ui.click("新增 Header");
      await ui.input("Headers Key 1", "Accept");
      await ui.input("Headers Value 1", "application/json");
      await ui.input("模式", "array");
      await ui.input("数组路径", "data.rows");
      await ui.input("键字段", "point");
      await ui.input("值字段", "reading");
      expect(ui.controller.exportDocument().runtimeDatasets?.[0]).toMatchObject({
        name: "North",
        request: {
          method: "POST",
          url: "https://api.test/north",
          requiredKeysParamName: "points",
          intervalMs: 7000,
          timeoutMs: 4500,
          bodyJson: '{"site":"north"}',
          query: [{ key: "site", value: "north", enabled: true }],
          headers: [{ key: "Accept", value: "application/json", enabled: true }],
        },
        mapping: {
          mode: "array",
          arrayPath: "data.rows",
          keyField: "point",
          valueField: "reading",
        },
      });
      await ui.input("模式", "object");
      await ui.input("对象路径", "data.values");
      expect(ui.controller.exportDocument().runtimeDatasets?.[0]?.mapping).toEqual({
        mode: "object",
        objectPath: "data.values",
      });
      await ui.input("方法", "GET");
      expect(ui.controller.exportDocument().runtimeDatasets?.[0]?.request.method).toBe("GET");
      expect(ui.controller.exportDocument().runtimeDatasets?.[0]?.request.bodyJson).toBeUndefined();
      await ui.click("复制");
      expect(ui.field("名称").value).toBe("North Copy");
      expect(ui.button("下移").disabled).toBe(true);
      await ui.click("上移");
      expect(ui.controller.exportDocument().runtimeDatasets?.map((item) => item.name)).toEqual([
        "North Copy",
        "North",
      ]);
      expect(ui.button("North Copy").getAttribute("aria-pressed")).toBe("true");
      await ui.click("删除");
      expect(ui.field("名称").value).toBe("North");
      await ui.click("删除");
      expect(ui.dialog().textContent).toContain("暂无数据源");
      await ui.undo();
      await act(async () => {});
      expect(ui.field("名称").value).toBe("North");
    } finally {
      await ui.dispose();
    }
  });

  it("输入取消、非法值、启停及撤销重做不产生迟到的字段提交", async () => {
    const ui = await mountDatasetShell();
    try {
      await ui.click("数据源");
      await ui.click("新增数据源");
      await ui.input("名称", "Canonical");
      await ui.input("名称", "Canceled", "Escape");
      ui.field("名称").blur();
      await act(async () => {});
      expect(ui.field("名称").value).toBe("Canonical");
      await ui.input("名称", "   ");
      expect(ui.field("名称").value).toBe("Canonical");
      await ui.input("轮询间隔（ms）", "");
      expect(ui.field("轮询间隔（ms）").value).toBe("5000");
      const before = ui.controller.exportDocument();
      const late = await ui.input("名称", "Canceled by toggle", "draft");
      const toggle = ui.field("Canonical 启用");
      await act(async () => {
        toggle.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        late.blur();
        toggle.click();
      });
      await act(async () => {});
      expect(ui.controller.exportDocument().runtimeDatasets?.[0]).toMatchObject({
        name: "Canonical",
        enabled: false,
      });
      await ui.undo();
      await act(async () => {});
      expect(ui.controller.exportDocument()).toEqual(before);
      await ui.redo();
      await act(async () => {});
      const undoLate = await ui.input("名称", "Undo-canceled", "draft");
      await ui.undo();
      await act(async () => {});
      undoLate.blur();
      expect(ui.controller.exportDocument()).toEqual(before);
      const permissionLate = await ui.input("URL", "https://never.test", "draft");
      await ui.setMode(EditorMode.PREVIEW);
      await act(async () => {});
      permissionLate.blur();
      expect(ui.dialog()).toBeNull();
      expect(ui.controller.exportDocument()).toEqual(before);
      await ui.setMode(EditorMode.EDIT);
      await ui.setLayout(EditorLayout.CANVAS_ONLY);
      await act(async () => {});
      await ui.click("数据源");
      expect(ui.dialog()).not.toBeNull();
      await ui.setMode(EditorMode.DISPLAY);
      expect(ui.dialog()).toBeNull();
      expect(ui.controller.exportDocument()).toEqual(before);
    } finally {
      await ui.dispose();
    }
  });
  it("切换目标、关闭、替换文档和卸载后，旧控件的 blur 不修改文档", async () => {
    const ui = await mountDatasetShell();
    try {
      await ui.click("数据源");
      await ui.click("新增数据源");
      await ui.input("名称", "One");
      await ui.click("新增数据源");
      await ui.input("名称", "Two");
      const switched = await ui.input("名称", "Discarded", "draft");
      await ui.click("One");
      switched.blur();
      await act(async () => {});
      expect(ui.field("名称").value).toBe("One");
      const before = ui.controller.exportDocument();
      const closed = await ui.input("URL", "https://discarded.test", "draft");
      await act(async () => {
        ui.button("关闭").dispatchEvent(new Event("pointerdown", { bubbles: true }));
        closed.blur();
      });
      await ui.click("关闭");
      expect(ui.controller.exportDocument()).toEqual(before);
      await ui.click("数据源");
      const replaced = await ui.input("名称", "Replace-canceled", "draft");
      await act(async () => {
        ui.controller.resetDocument(before, { lifecycleType: "reset", reason: "test" });
      });
      await act(async () => {});
      replaced.blur();
      expect(ui.controller.exportDocument()).toEqual(before);
      const detached = await ui.input("名称", "Unmount-canceled", "draft");
      await ui.dispose();
      detached.blur();
      expect(ui.controller.exportDocument()).toEqual(before);
    } finally {
      await ui.dispose();
    }
  });
});

describe("公开壳层数据源测试会话", () => {
  it("等待中重测、清除、切换和关闭使旧响应失效", async () => {
    const pending: Array<(response: Response) => void> = [];
    const fetchMock = vi.fn<typeof fetch>(() => new Promise((resolve) => pending.push(resolve)));
    vi.stubGlobal("fetch", fetchMock);
    const ui = await mountDatasetShell();
    const respond = async (index: number, text: string, status = 200) => {
      await act(async () => {
        pending[index]!(new Response(text, { status }));
      });
    };
    try {
      await ui.click("数据源");
      await ui.click("新增数据源");
      await ui.input("名称", "One");
      await ui.input("URL", "https://api.test/one");
      await ui.input("模式", "object");
      await ui.input("对象路径", "values");
      await ui.click("测试当前");
      expect(ui.dialog().textContent).toContain("请求中");
      expect(ui.button("测试当前").disabled).toBe(false);
      await ui.click("测试当前");
      await respond(1, '{"values":{"fresh":2}}');
      await respond(0, '{"values":{"stale":1}}');
      expect(ui.dialog().textContent).toContain('"fresh": 2');
      expect(ui.dialog().textContent).not.toContain('"stale"');
      await ui.click("测试当前");
      await ui.click("清空结果");
      await respond(2, '{"values":{"cleared":3}}');
      expect(ui.dialog().textContent).not.toContain('"cleared"');
      await ui.click("测试当前");
      await ui.click("复制");
      await respond(3, '{"values":{"switched":4}}');
      await ui.click("One");
      expect(ui.dialog().textContent).not.toContain('"switched"');
      await ui.click("测试当前");
      await ui.click("关闭");
      await respond(4, '{"values":{"closed":5}}');
      await ui.click("数据源");
      expect(ui.dialog().textContent).not.toContain('"closed"');
      await ui.click("测试当前");
      await ui.click("删除");
      await respond(5, '{"values":{"removed":6}}');
      expect(ui.dialog().textContent).not.toContain('"removed"');
      await ui.click("测试当前");
      await ui.dispose();
      await respond(6, '{"values":{"unmounted":7}}');
      expect(document.querySelector('[role="dialog"]')).toBeNull();
    } finally {
      await ui.dispose();
      vi.unstubAllGlobals();
    }
  });
});

describe("公开壳层测试诊断", () => {
  it("已提交模板通过请求和映射路径，变量留在会话且错误不显示成功", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('{"values":{"temperature":24}}'));
    vi.stubGlobal("fetch", fetchMock);
    const ui = await mountDatasetShell();
    try {
      await ui.click("数据源");
      await ui.click("新增数据源");
      await ui.input("URL", "https://api.test/${site}");
      await ui.input("模式", "object");
      await ui.input("对象路径", "values");
      await ui.click("测试当前");
      expect(fetchMock).not.toHaveBeenCalled();
      expect(ui.dialog().textContent).toContain("request");
      const canonical = ui.controller.exportDocument();
      await ui.input("site", "north");
      expect(ui.controller.exportDocument()).toEqual(canonical);
      await ui.click("测试当前");
      await act(async () => {});
      expect(String(fetchMock.mock.calls[0]![0])).toBe("https://api.test/north");
      expect(ui.dialog().textContent).toContain('"temperature": 24');
      expect(ui.dialog().textContent).toContain('{"values":{"temperature":24}}');
      expect(ui.dialog().textContent).toContain("https://api.test/north");
      fetchMock.mockResolvedValueOnce(new Response("unavailable", { status: 503 }));
      await ui.click("测试当前");
      await act(async () => {});
      expect(ui.dialog().textContent).toContain("http 503");
      expect(ui.dialog().textContent).toContain("unavailable");
      expect(ui.dialog().textContent).not.toContain('"temperature": 24');
      fetchMock.mockResolvedValueOnce(new Response("not json"));
      await ui.click("测试当前");
      await act(async () => {});
      expect(ui.dialog().textContent).toContain("mapping");
      fetchMock.mockRejectedValueOnce(new Error("connection failed"));
      await ui.click("测试当前");
      await act(async () => {});
      expect(ui.dialog().textContent).toContain("network");
      expect(ui.dialog().textContent).toContain("connection failed");
    } finally {
      await ui.dispose();
      vi.unstubAllGlobals();
    }
  });

  it("提交新配置后旧请求作废，超时后晚到成功也作废", async () => {
    let resolveResponse: ((response: Response) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(
        () =>
          new Promise((resolve) => {
            resolveResponse = resolve;
          }),
      ),
    );
    const ui = await mountDatasetShell();
    try {
      await ui.click("数据源");
      await ui.click("新增数据源");
      await ui.input("URL", "https://api.test/one");
      await ui.input("模式", "object");
      await ui.input("对象路径", "values");
      await ui.click("测试当前");
      await ui.input("URL", "https://api.test/two");
      await act(async () => resolveResponse!(new Response('{"values":{"obsolete":9}}')));
      expect(ui.dialog().textContent).not.toContain('"obsolete"');
      await ui.input("超时（ms）", "100");
      await ui.click("测试当前");
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 150));
      });
      expect(ui.dialog().textContent).toContain("Request timed out after 100ms");
      await act(async () => resolveResponse!(new Response('{"values":{"obsolete":9}}')));
      expect(ui.dialog().textContent).toContain("Request timed out after 100ms");
      expect(ui.dialog().textContent).not.toContain('"obsolete"');
    } finally {
      await ui.dispose();
      vi.unstubAllGlobals();
    }
  });
});

it("仅启用数据源加入合并预览并保留 key 冲突诊断", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{"values":{"shared":1,"onlyOne":true}}'))
      .mockResolvedValueOnce(new Response('{"values":{"shared":2,"onlyCopy":true}}')),
  );
  const ui = await mountDatasetShell();
  const preview = () =>
    [...ui.dialog().querySelectorAll("div")].find((element) => element.textContent === "合并预览")
      ?.nextElementSibling?.textContent;
  try {
    await ui.click("数据源");
    await ui.click("新增数据源");
    await ui.input("名称", "One");
    await ui.input("URL", "https://api.test/one");
    await ui.input("模式", "object");
    await ui.input("对象路径", "values");
    await ui.click("测试当前");
    await act(async () => {});
    await ui.click("复制");
    await ui.click("测试当前");
    await act(async () => {});
    expect(JSON.parse(preview()!)).toEqual({ shared: 2, onlyOne: true, onlyCopy: true });
    expect(ui.dialog().textContent).toContain("One / One Copy");
    await act(async () => ui.field("One Copy 启用").click());
    expect(JSON.parse(preview()!)).toEqual({ shared: 1, onlyOne: true });
    expect(ui.dialog().textContent).toContain("无冲突");
  } finally {
    await ui.dispose();
    vi.unstubAllGlobals();
  }
});
