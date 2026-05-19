import { act } from "react";
import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createStage: vi.fn(),
  };
});

import {
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createStage,
  type EditorDocument,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import { ReactEditorShell } from "../ReactEditorShell";
import { createEditorController } from "../controller/editorController";
import type { ReactEditorAgentRuntime } from "../types/agent";

function createMockStageHandle(): StageHandle {
  return {
    stage: {} as StageHandle["stage"],
    setMode: vi.fn(),
    setTool: vi.fn(),
    setSize: vi.fn(),
    setCanvasConfig: vi.fn(),
    setSnappingConfig: vi.fn(),
    setNodes: vi.fn(),
    setSelection: vi.fn(),
    setBindingValues: vi.fn(),
    setUiTheme: vi.fn(),
    setUiMessages: vi.fn(),
    refreshMaterialDependentNodes: vi.fn(),
    clientToWorldPoint: vi.fn(() => ({ x: 0, y: 0 })),
    zoomBy: vi.fn(),
    resetView: vi.fn(),
    fitToWorld: vi.fn(),
    exportPng: vi.fn(async () => new Blob()),
    destroy: vi.fn(),
  };
}

function createNode(): NodeInstance {
  return {
    id: "node-1",
    type: "rect",
    name: "冷却塔",
    visual: {
      x: 0,
      y: 0,
      width: 120,
      height: 80,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 2,
    },
    businessData: {
      deviceInfo: { isBound: true, deviceId: "A", deviceName: "冷却塔" },
      dataBindings: [
        {
          id: "binding-1",
          propertyId: "run",
          propertyName: "运行",
          relativeVisual: {
            x: 0,
            y: 0,
            fontSize: 12,
            fill: "#0f172a",
            fontFamily: "sans-serif",
            align: "left",
            visible: true,
          },
          format: { unit: "", precision: 0 },
        },
      ],
    },
  };
}

function createDoc(nodes: NodeInstance[] = [createNode()]): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes,
  };
}

async function render(ui: ReactNode): Promise<{ container: HTMLDivElement; root: Root }> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(ui);
  });
  return { container, root };
}

async function click(element: Element | null): Promise<void> {
  if (!(element instanceof HTMLElement)) throw new Error("Missing clickable element");
  await act(async () => {
    element.click();
  });
}

function buttonByText(container: ParentNode, text: string): HTMLButtonElement {
  const button = [...container.querySelectorAll("button")].find(
    (item) => item.textContent === text,
  );
  if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing button: ${text}`);
  return button;
}

beforeEach(() => {
  vi.mocked(createStage).mockReset();
  vi.mocked(createStage).mockReturnValue(createMockStageHandle());
});

describe("ReactEditorShell Agent integration", () => {
  it("未提供 agentRuntime 时不渲染 Agent 入口，提供后可打开面板并运行 audit", async () => {
    const runtime: ReactEditorAgentRuntime = {
      run: vi.fn(async () => ({
        kind: "audit" as const,
        audit: {
          id: "audit-1",
          status: "warning" as const,
          issues: [
            {
              id: "issue-1",
              code: "blank",
              severity: "warning" as const,
              category: "binding" as const,
              message: "节点缺少绑定",
              affected: [{ kind: "node" as const, id: "node-1" }],
            },
          ],
        },
      })),
    };

    const controller = createEditorController({ initialDocument: createDoc() });
    const { container, root } = await render(<ReactEditorShell controller={controller} />);
    expect(container.textContent).not.toContain("Agent");

    await act(async () => {
      root.render(<ReactEditorShell controller={controller} agentRuntime={runtime} />);
    });
    await click(buttonByText(container, "Agent"));
    expect(container.textContent).toContain("Agent 助手");

    await click(buttonByText(container, "运行质检"));
    expect(runtime.run).toHaveBeenCalledWith(expect.objectContaining({ kind: "audit" }));
    expect(container.textContent).toContain("冷却塔");

    await act(async () => root.unmount());
  });

  it("display mode 仍显示 Agent 入口，但隐藏编辑工具且禁用 proposal", async () => {
    const runtime: ReactEditorAgentRuntime = {
      run: vi.fn(async () => ({ kind: "audit" as const, audit: { issues: [] } })),
    };
    const { container, root } = await render(
      <ReactEditorShell mode={EditorMode.DISPLAY} agentRuntime={runtime} />,
    );

    expect(container.textContent).toContain("Agent");
    expect(container.textContent).not.toContain("选择");
    await click(buttonByText(container, "Agent"));
    expect(container.textContent).toContain("当前模式只读");

    await act(async () => root.unmount());
  });

  it("shell integration 不把 binding values 或 runtime variable values 传给 runtime", async () => {
    const requests: unknown[] = [];
    const runtime: ReactEditorAgentRuntime = {
      run: vi.fn(async (request) => {
        requests.push(request);
        return { kind: "audit" as const, audit: { issues: [] } };
      }),
    };
    const controller = createEditorController({ initialDocument: createDoc() });
    const { container, root } = await render(
      <ReactEditorShell
        controller={controller}
        agentRuntime={runtime}
        bindingValues={{ "A:run": "secret-live-value" }}
        runtimeDatasetVariables={{ token: "north-secret-token" }}
      />,
    );

    await click(buttonByText(container, "Agent"));
    await click(buttonByText(container, "运行质检"));

    const serialized = JSON.stringify(requests[0]);
    expect(serialized).toContain("A:run");
    expect(serialized).toContain("token");
    expect(serialized).not.toContain("secret-live-value");
    expect(serialized).not.toContain("north-secret-token");

    await act(async () => root.unmount());
  });

  it("agentRuntime prop 变化不会重建或重置外部 controller，且与数据源抽屉独立", async () => {
    const runtimeA: ReactEditorAgentRuntime = {
      run: vi.fn(async () => ({ kind: "audit" as const, audit: { issues: [] } })),
    };
    const runtimeB: ReactEditorAgentRuntime = {
      run: vi.fn(async () => ({ kind: "audit" as const, audit: { issues: [] } })),
    };
    const controller = createEditorController({ initialDocument: createDoc([]) });
    controller.actions.setCanvasBackgroundColor("#eeeeee");
    const { container, root } = await render(
      <ReactEditorShell controller={controller} agentRuntime={runtimeA} />,
    );

    await click(buttonByText(container, "Agent"));
    await click(buttonByText(container, "数据源"));
    expect(container.textContent).toContain("Agent 助手");
    expect(container.textContent).toContain("HTTP 数据源");

    await act(async () => {
      root.render(<ReactEditorShell controller={controller} agentRuntime={runtimeB} />);
    });

    expect(controller.exportDocument().canvas.backgroundColor).toBe("#eeeeee");
    expect(container.textContent).toContain("Agent");

    await act(async () => root.unmount());
  });

  it("支持 host messages override", async () => {
    const runtime: ReactEditorAgentRuntime = {
      run: vi.fn(async () => ({ kind: "audit" as const, audit: { issues: [] } })),
    };
    const { container, root } = await render(
      <ReactEditorShell
        agentRuntime={runtime}
        messages={{ toolbar: { agent: "智能助手" }, agent: { title: "智能面板" } }}
      />,
    );

    await click(buttonByText(container, "智能助手"));
    expect(container.textContent).toContain("智能面板");

    await act(async () => root.unmount());
  });
});
