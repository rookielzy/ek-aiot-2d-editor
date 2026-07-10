import {
  EditorLayout,
  EditorMode,
  type AgentCanvasTarget,
  type AgentRuntimeClient,
  type BindingValues,
  type EditorDocument,
} from "@ek-aiot/2d-editor-core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

type ShellChangeMeta = {
  kind: "applyDocument" | "action";
  source: "host" | "user" | "internal";
  action?: string;
};

type CapturedShellProps = {
  initialDocument?: EditorDocument;
  mode?: string;
  layout?: string;
  hotkeys?: boolean;
  bindingValues?: BindingValues;
  materials?: Array<{ type: string }>;
  materialMergeStrategy?: string;
  agentRuntime?: AgentRuntimeClient | null;
  agentTarget?: AgentCanvasTarget;
  onDocumentChange?: (doc: EditorDocument, meta: ShellChangeMeta) => void;
};

const capturedShellProps: CapturedShellProps[] = [];

const mocked = vi.hoisted(() => {
  const runtime = {
    propose: vi.fn(async () => ({
      agentRuntimeProtocolVersion: 1,
      canvasIntentIrVersion: 1,
      timeline: [],
      candidateIntents: [],
      unresolved: [],
      errors: [],
    })),
  };

  return {
    createAgentRuntimeClient: vi.fn(() => runtime),
    runtime,
  };
});

vi.mock("@ek-aiot/2d-editor-agent-runtime/client", () => ({
  createAgentRuntimeClient: mocked.createAgentRuntimeClient,
}));

vi.mock("@ek-aiot/2d-editor-react", () => ({
  MaterialMergeStrategy: {
    APPEND: "append",
    REPLACE: "replace",
  },
  ReactEditorShell: (props: CapturedShellProps) => {
    capturedShellProps.push(props);
    return (
      <div
        data-testid="mock-react-shell"
        data-mode={props.mode}
        data-layout={props.layout ?? "auto"}
        data-hotkeys={String(props.hotkeys)}
      />
    );
  },
}));

import { App } from "../App";
import { createSampleDocument } from "../sampleDocument";

function lastShellProps(): CapturedShellProps {
  const props = capturedShellProps.at(-1);
  if (!props) throw new Error("ReactEditorShell was not rendered");
  return props;
}

async function renderApp(): Promise<{ container: HTMLDivElement; root: Root }> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(<App />);
  });

  return { container, root };
}

function getByTestId(container: HTMLElement, testId: string): HTMLElement {
  const element = container.querySelector(`[data-testid="${testId}"]`);
  if (!(element instanceof HTMLElement)) throw new Error(`Missing ${testId}`);
  return element;
}

function setNativeValue(element: HTMLInputElement | HTMLSelectElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(element.constructor.prototype, "value");
  descriptor?.set?.call(element, value);
}

async function changeControl(container: HTMLElement, testId: string, value: string): Promise<void> {
  const element = getByTestId(container, testId);
  if (!(element instanceof HTMLInputElement || element instanceof HTMLSelectElement)) {
    throw new Error(`${testId} is not a form control`);
  }

  await act(async () => {
    setNativeValue(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function clickControl(container: HTMLElement, testId: string): Promise<void> {
  const element = getByTestId(container, testId);
  await act(async () => {
    element.click();
  });
}

async function openControlsDrawer(container: HTMLElement): Promise<void> {
  await clickControl(container, "open-controls-drawer");
}

beforeEach(() => {
  capturedShellProps.length = 0;
  mocked.createAgentRuntimeClient.mockClear();
  mocked.runtime.propose.mockClear();
});

describe("react playground App host wiring", () => {
  it("mounts one ReactEditorShell with sample data and default edit/full controls", async () => {
    const { container, root } = await renderApp();
    const props = lastShellProps();

    expect(getByTestId(container, "open-controls-drawer").textContent).toContain("Playground 控制");
    await openControlsDrawer(container);

    expect(container.querySelectorAll('[data-testid="mock-react-shell"]')).toHaveLength(1);
    expect(props.initialDocument?.nodes.length).toBe(createSampleDocument().nodes.length);
    expect(props.mode).toBe(EditorMode.EDIT);
    expect(props.layout).toBeUndefined();
    expect(props.hotkeys).toBe(true);
    expect(props.materialMergeStrategy).toBe("append");
    expect(props.materials?.map((material) => material.type)).toEqual([
      "react_pump",
      "react_sensor",
    ]);
    expect(props.bindingValues?.["AHU-1:temp_in"]).toBe(22.4);
    expect(mocked.createAgentRuntimeClient).toHaveBeenCalledWith({
      endpoint: "/api/agent/propose",
    });
    expect(props.agentRuntime).toBe(mocked.runtime);
    expect(props.agentTarget).toEqual({
      kind: "rect",
      rect: { x: 0, y: 0, width: 1024, height: 768 },
    });
    await expect(
      props.agentRuntime?.propose({
        agentRuntimeProtocolVersion: 1,
        canvasIntentIrVersion: 1,
        userPrompt: "Create a pump station.",
        context: {},
      } as Parameters<AgentRuntimeClient["propose"]>[0]),
    ).resolves.toMatchObject({
      agentRuntimeProtocolVersion: 1,
      canvasIntentIrVersion: 1,
      errors: [],
    });
    expect(mocked.runtime.propose).toHaveBeenCalledTimes(1);
    expect(getByTestId(container, "resolved-layout").textContent).toContain(EditorLayout.FULL);

    await act(async () => root.unmount());
  });

  it("passes display mode to the shell and updates the resolved layout indicator", async () => {
    const { container, root } = await renderApp();
    await openControlsDrawer(container);

    await changeControl(container, "mode-control", EditorMode.DISPLAY);

    expect(lastShellProps().mode).toBe(EditorMode.DISPLAY);
    expect(lastShellProps().layout).toBeUndefined();
    expect(getByTestId(container, "resolved-layout").textContent).toContain(
      EditorLayout.CANVAS_ONLY,
    );

    await act(async () => root.unmount());
  });

  it("toggles bindingValues between populated values and an empty object", async () => {
    const { container, root } = await renderApp();
    await openControlsDrawer(container);

    await clickControl(container, "binding-toggle");

    expect(lastShellProps().bindingValues).toEqual({});

    await clickControl(container, "binding-toggle");

    expect(lastShellProps().bindingValues?.["LOOP-1:flow"]).toBe(true);

    await act(async () => root.unmount());
  });

  it("passes selected host materials and merge strategy to the shell", async () => {
    const { container, root } = await renderApp();
    await openControlsDrawer(container);

    await changeControl(container, "material-preset", "host-sensors");
    await changeControl(container, "material-strategy", "replace");

    expect(lastShellProps().materials?.map((material) => material.type)).toEqual(["react_sensor"]);
    expect(lastShellProps().materialMergeStrategy).toBe("replace");

    await act(async () => root.unmount());
  });

  it("disables hotkeys without unmounting the shell", async () => {
    const { container, root } = await renderApp();
    const initialRenderCount = capturedShellProps.length;
    await openControlsDrawer(container);

    await clickControl(container, "hotkeys-toggle");

    expect(lastShellProps().hotkeys).toBe(false);
    expect(capturedShellProps.length).toBeGreaterThan(initialRenderCount);
    expect(container.querySelectorAll('[data-testid="mock-react-shell"]')).toHaveLength(1);

    await act(async () => root.unmount());
  });

  it("resets document status to the known sample scenario without a page reload", async () => {
    const { container, root } = await renderApp();
    await openControlsDrawer(container);
    const changedDoc = createSampleDocument();
    changedDoc.nodes.push({
      ...changedDoc.nodes[0]!,
      id: "extra-node",
      name: "Extra Node",
    });

    await act(async () => {
      lastShellProps().onDocumentChange?.(changedDoc, {
        kind: "action",
        source: "internal",
        action: "addNodeFromMaterial",
      });
    });

    expect(getByTestId(container, "document-status").textContent).toContain("nodes: 5");

    await clickControl(container, "reset-sample");

    expect(lastShellProps().initialDocument?.nodes.length).toBe(
      createSampleDocument().nodes.length,
    );
    expect(getByTestId(container, "document-status").textContent).toContain("nodes: 4");
    expect(getByTestId(container, "document-status").textContent).toContain("source: reset");

    await act(async () => root.unmount());
  });
});
