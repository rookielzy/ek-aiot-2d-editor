import {
  EditorSchemaVersion,
  RuntimeHttpDatasetMethod,
  collectRequiredBindingKeys,
  createDefaultCanvasConfig,
  type EditorDocument,
  type RuntimeHttpDataset,
} from "@ek-aiot/2d-editor-core";
import { act, useMemo } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DataSourcesDrawer } from "../components/datasets/DataSourcesDrawer";
import { createEditorController } from "../controller/editorController";
import { EditorControllerProvider } from "../controller/editorControllerContext";
import { useEditorSnapshot } from "../hooks/useEditorController";
import { DEFAULT_REACT_EDITOR_MESSAGES } from "../i18n/messages";

const roots: Root[] = [];

function DrawerHarness({ controller }: { controller: ReturnType<typeof createEditorController> }) {
  const snapshot = useEditorSnapshot();
  const detachedDocument = useMemo(
    () => controller.exportDocument(),
    [controller, snapshot.documentRevision],
  );
  const datasets = detachedDocument.runtimeDatasets ?? [];
  const requiredKeys = useMemo(
    () => collectRequiredBindingKeys(detachedDocument),
    [detachedDocument],
  );
  return (
    <DataSourcesDrawer
      open
      editable
      datasets={datasets}
      datasetsRevision={snapshot.documentRevision}
      requiredKeys={requiredKeys}
      variables={{}}
      messages={DEFAULT_REACT_EDITOR_MESSAGES}
      onSetVariable={() => {}}
      onClose={() => {}}
      onRestoreFocus={() => {}}
      theme="light"
      cssVars={{}}
    />
  );
}

function dataset(id: string, name: string): RuntimeHttpDataset {
  return {
    id,
    name,
    enabled: true,
    request: {
      method: RuntimeHttpDatasetMethod.POST,
      url: `https://api.test/${id}`,
      query: [{ id: `${id}-query`, key: "alpha", value: "old", enabled: true }],
      headers: [],
      bodyJson: "{}",
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: { mode: "object", objectPath: "values" },
  };
}

function documentWithDatasets(datasets: RuntimeHttpDataset[]): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: createDefaultCanvasConfig(),
    nodes: [],
    runtimeDatasets: datasets,
  };
}

async function renderDrawer(datasets = [dataset("one", "One"), dataset("two", "Two")]) {
  const controller = createEditorController({
    initialDocument: documentWithDatasets(datasets),
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(
      <EditorControllerProvider controller={controller}>
        <DrawerHarness controller={controller} />
      </EditorControllerProvider>,
    );
  });
  return { container: document.querySelector<HTMLElement>('[role="dialog"]')!, controller, root };
}

function setNativeValue(input: HTMLInputElement | HTMLSelectElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(input.constructor.prototype, "value")?.set;
  setter?.call(input, value);
}

async function inputText(input: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    input.focus();
    setNativeValue(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function click(element: Element | null): Promise<void> {
  if (!(element instanceof HTMLElement)) throw new Error("Missing element");
  await act(async () => element.click());
}

function button(container: Element, text: string): HTMLButtonElement {
  const result = [...container.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === text,
  );
  if (!(result instanceof HTMLButtonElement)) throw new Error(`Missing button: ${text}`);
  return result;
}

function labeledInput(container: Element, text: string): HTMLInputElement {
  const label = [...container.querySelectorAll("label")].find((candidate) =>
    candidate.textContent?.includes(text),
  );
  const input = label?.querySelector("input");
  if (!(input instanceof HTMLInputElement)) throw new Error(`Missing input: ${text}`);
  return input;
}

function nameInput(container: Element): HTMLInputElement {
  const input = container.querySelector(".ek-editor-react__dataset-name-field input");
  if (!(input instanceof HTMLInputElement)) throw new Error("Missing dataset name input");
  return input;
}

afterEach(async () => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root) await act(async () => root.unmount());
  }
  document.body.innerHTML = "";
});

describe("runtime dataset draft lifecycle", () => {
  it("字段 terminal 只提交自身，离散操作、切换、undo 和 unmount 会取消 dirty draft", async () => {
    const { container, controller, root } = await renderDrawer();
    const patchDataset = vi.spyOn(controller.actions, "patchRuntimeHttpDataset");

    await inputText(nameInput(container), "Dirty name");
    const includeKeys = labeledInput(container, "携带画布所需 keys");
    await click(includeKeys);
    expect(patchDataset).toHaveBeenCalledTimes(1);
    expect(controller.exportDocument().runtimeDatasets?.[0]).toMatchObject({
      name: "One",
      request: { includeRequiredKeys: false },
    });

    const url = labeledInput(container, "URL");
    await inputText(url, "https://api.test/changed");
    await act(async () => {
      url.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      url.blur();
    });
    expect(patchDataset).toHaveBeenCalledTimes(2);
    expect(controller.exportDocument().runtimeDatasets?.[0]?.request.url).toBe(
      "https://api.test/changed",
    );

    await inputText(nameInput(container), "Canceled");
    await act(async () => {
      nameInput(container).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      nameInput(container).blur();
    });
    expect(patchDataset).toHaveBeenCalledTimes(2);
    expect(nameInput(container).value).toBe("One");

    await inputText(nameInput(container), "Switch-canceled");
    const secondItem = [...container.querySelectorAll(".ek-editor-react__dataset-item")].find(
      (item) => item.textContent?.includes("Two"),
    );
    await click(secondItem ?? null);
    expect(patchDataset).toHaveBeenCalledTimes(2);
    expect(nameInput(container).value).toBe("Two");

    await click(
      [...container.querySelectorAll(".ek-editor-react__dataset-item")].find((item) =>
        item.textContent?.includes("One"),
      ) ?? null,
    );
    await inputText(nameInput(container), "Undo-canceled");
    await act(async () => {
      controller.actions.undo();
    });
    await act(async () => nameInput(container).blur());
    expect(patchDataset).toHaveBeenCalledTimes(2);
    expect(controller.exportDocument().runtimeDatasets?.[0]?.name).toBe("One");

    const detachedInput = nameInput(container);
    await inputText(detachedInput, "Unmount-canceled");
    await act(async () => root.unmount());
    roots.splice(roots.indexOf(root), 1);
    detachedInput.blur();
    expect(patchDataset).toHaveBeenCalledTimes(2);
  });

  it("entry 字段独立提交，enabled 与 CRUD 每次只产生一个 dataset command", async () => {
    const { container, controller } = await renderDrawer([dataset("one", "One")]);
    const patchDataset = vi.spyOn(controller.actions, "patchRuntimeHttpDataset");
    const row = container.querySelector(".ek-editor-react__dataset-entry-row");
    if (!(row instanceof HTMLElement)) throw new Error("Missing query entry row");
    const inputs = row.querySelectorAll("input");
    const enabled = inputs[0];
    const key = inputs[1];
    const value = inputs[2];
    if (
      !(enabled instanceof HTMLInputElement) ||
      !(key instanceof HTMLInputElement) ||
      !(value instanceof HTMLInputElement)
    ) {
      throw new Error("Missing entry inputs");
    }

    await inputText(key, "dirty-key");
    await click(enabled);
    expect(patchDataset).toHaveBeenCalledTimes(1);
    expect(controller.exportDocument().runtimeDatasets?.[0]?.request.query[0]).toMatchObject({
      key: "alpha",
      enabled: false,
    });

    await inputText(value, "next");
    await act(async () => {
      value.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      value.blur();
    });
    expect(patchDataset).toHaveBeenCalledTimes(2);
    expect(controller.exportDocument().runtimeDatasets?.[0]?.request.query[0]?.value).toBe("next");

    await click(button(container, "新增 Query"));
    expect(patchDataset).toHaveBeenCalledTimes(3);
    expect(controller.exportDocument().runtimeDatasets?.[0]?.request.query).toHaveLength(2);
    expect(controller.exportDocument().runtimeDatasets?.[0]?.request.query[1]?.key).toBe("key");

    const removeButtons = [...container.querySelectorAll("button")].filter(
      (candidate) => candidate.textContent === "删",
    );
    await click(removeButtons.at(-1) ?? null);
    expect(patchDataset).toHaveBeenCalledTimes(4);
    expect(controller.exportDocument().runtimeDatasets?.[0]?.request.query).toHaveLength(1);
  });

  it("JSON body Enter 只提交一次，非法数字 terminal 恢复 canonical", async () => {
    const { container, controller } = await renderDrawer([dataset("one", "One")]);
    const patchDataset = vi.spyOn(controller.actions, "patchRuntimeHttpDataset");
    const body = container.querySelector("textarea");
    if (!(body instanceof HTMLTextAreaElement)) throw new Error("Missing JSON body input");

    await act(async () => {
      body.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setter?.call(body, '{"site":"north"}');
      body.dispatchEvent(new Event("input", { bubbles: true }));
      body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      body.blur();
    });
    expect(patchDataset).toHaveBeenCalledTimes(1);
    expect(controller.exportDocument().runtimeDatasets?.[0]?.request.bodyJson).toBe(
      '{"site":"north"}',
    );

    const interval = labeledInput(container, "轮询间隔（ms）");
    await inputText(interval, "");
    await act(async () => {
      interval.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      interval.blur();
    });
    expect(patchDataset).toHaveBeenCalledTimes(1);
    expect(interval.value).toBe("5000");
  });

  it("add/duplicate 只在 changed output 后选择新 dataset，remove 使用相邻 fallback", async () => {
    const { container, controller } = await renderDrawer();
    const add = vi.spyOn(controller.actions, "addRuntimeHttpDataset");
    add.mockReturnValueOnce({ status: "no-op" });

    await click(button(container, "新增数据源"));
    expect(controller.exportDocument().runtimeDatasets).toHaveLength(2);
    expect(nameInput(container).value).toBe("One");

    await click(button(container, "新增数据源"));
    const afterAdd = controller.exportDocument().runtimeDatasets ?? [];
    expect(afterAdd).toHaveLength(3);
    expect(nameInput(container).value).toBe(afterAdd[2]?.name);

    await click(button(container, "复制"));
    const afterDuplicate = controller.exportDocument().runtimeDatasets ?? [];
    expect(afterDuplicate).toHaveLength(4);
    expect(nameInput(container).value).toBe(afterDuplicate[3]?.name);

    await click(button(container, "删除"));
    const afterRemove = controller.exportDocument().runtimeDatasets ?? [];
    expect(afterRemove).toHaveLength(3);
    expect(nameInput(container).value).toBe(afterRemove[2]?.name);
  });
});
