import {
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createEmptyDataSources,
} from "@ek-aiot/2d-editor-core";
import { StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createEditorController } from "../controller/editorController";
import { EditorControllerProvider } from "../controller/editorControllerContext";
import { useControlDraftSession } from "../hooks/useControlDraftSession";

const roots: Root[] = [];

afterEach(async () => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root) await act(async () => root.unmount());
  }
});

function ColorProbe({ controller }: { controller: ReturnType<typeof createEditorController> }) {
  const snapshot = controller.getSnapshot();
  const draft = useControlDraftSession({
    targetKey: "canvas",
    fieldKey: "backgroundColor",
    enabled: true,
    canonicalValue: snapshot.document.canvas.backgroundColor,
    createProjection: (color: string) => ({ kind: "canvas-background", color }),
    commit: (color: string) => controller.actions.setCanvasBackgroundColor(color),
  });

  return (
    <input
      aria-label="background"
      type="color"
      ref={draft.colorInputRef}
      value={draft.value}
      onChange={() => {}}
    />
  );
}

function SwappableColorProbe({
  controller,
}: {
  controller: ReturnType<typeof createEditorController>;
}) {
  return (
    <EditorControllerProvider controller={controller}>
      <ColorProbe controller={controller} />
    </EditorControllerProvider>
  );
}

async function renderProbe() {
  const controller = createEditorController({
    initialDocument: {
      schemaVersion: EditorSchemaVersion,
      topologicalConnections: [],
      canvas: createDefaultCanvasConfig(),
      nodes: [],
      dataSources: createEmptyDataSources(),
    },
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(
      <StrictMode>
        <EditorControllerProvider controller={controller}>
          <ColorProbe controller={controller} />
        </EditorControllerProvider>
      </StrictMode>,
    );
  });
  const input = container.querySelector('input[type="color"]');
  if (!(input instanceof HTMLInputElement)) throw new Error("Missing color input");
  return { controller, input, root };
}

function setNativeValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
}

describe("useControlDraftSession color lifecycle", () => {
  it("focus and blur without native input do not start or commit a session", async () => {
    const { controller, input } = await renderProbe();
    const action = vi.spyOn(controller.actions, "setCanvasBackgroundColor");

    await act(async () => {
      input.dispatchEvent(new FocusEvent("focus"));
      input.dispatchEvent(new FocusEvent("blur"));
    });

    expect(action).not.toHaveBeenCalled();
    expect(controller.getSnapshot().stageProjectionRevision).toBe(0);
  });

  it("native input only previews and change wins the first terminal", async () => {
    const { controller, input } = await renderProbe();
    const action = vi.spyOn(controller.actions, "setCanvasBackgroundColor");
    const event = vi.fn();
    controller.subscribeDocumentChanges(event);

    await act(async () => {
      input.dispatchEvent(new FocusEvent("focus"));
      setNativeValue(input, "#abcdef");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(controller.exportDocument().canvas.backgroundColor).toBe("#ffffff");
    expect(controller.getSnapshot().stageProjection.canvas.backgroundColor).toBe("#abcdef");
    expect(event).not.toHaveBeenCalled();

    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.dispatchEvent(new FocusEvent("blur"));
      input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter" }));
    });
    expect(action).toHaveBeenCalledTimes(1);
    expect(event).toHaveBeenCalledTimes(1);
    expect(controller.exportDocument().canvas.backgroundColor).toBe("#abcdef");
  });

  it("Escape and pointer cancellation restore canonical and ignore late terminals", async () => {
    const { controller, input } = await renderProbe();
    const action = vi.spyOn(controller.actions, "setCanvasBackgroundColor");

    await act(async () => {
      input.dispatchEvent(new FocusEvent("focus"));
      setNativeValue(input, "#abcdef");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape" }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.dispatchEvent(new FocusEvent("blur"));
    });
    expect(action).not.toHaveBeenCalled();
    expect(controller.getSnapshot().stageProjection.canvas.backgroundColor).toBe("#ffffff");
    expect(input.value).toBe("#ffffff");

    await act(async () => {
      input.dispatchEvent(new FocusEvent("focus"));
      setNativeValue(input, "#123456");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("pointercancel"));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.dispatchEvent(new Event("pointerup", { bubbles: true }));
    });
    expect(action).not.toHaveBeenCalled();
    expect(controller.exportDocument().canvas.backgroundColor).toBe("#ffffff");
  });

  it("provider unmount removes native listeners and cancels the active projection", async () => {
    const { controller, input, root } = await renderProbe();
    const action = vi.spyOn(controller.actions, "setCanvasBackgroundColor");
    await act(async () => {
      input.dispatchEvent(new FocusEvent("focus"));
      setNativeValue(input, "#abcdef");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(controller.getSnapshot().stageProjection.canvas.backgroundColor).toBe("#abcdef");

    await act(async () => root.unmount());
    roots.splice(roots.indexOf(root), 1);
    input.dispatchEvent(new Event("change", { bubbles: true }));

    expect(action).not.toHaveBeenCalled();
    expect(controller.getSnapshot().stageProjection.canvas.backgroundColor).toBe("#ffffff");
  });

  it("controller swap cancels the old token and rebinds native listeners to the new controller", async () => {
    const firstController = createEditorController();
    const secondController = createEditorController();
    const firstAction = vi.spyOn(firstController.actions, "setCanvasBackgroundColor");
    const secondAction = vi.spyOn(secondController.actions, "setCanvasBackgroundColor");
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    roots.push(root);

    await act(async () => {
      root.render(<SwappableColorProbe controller={firstController} />);
    });
    const firstInput = container.querySelector('input[type="color"]');
    if (!(firstInput instanceof HTMLInputElement)) throw new Error("Missing first color input");
    await act(async () => {
      firstInput.dispatchEvent(new FocusEvent("focus"));
      setNativeValue(firstInput, "#abcdef");
      firstInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    await act(async () => {
      root.render(<SwappableColorProbe controller={secondController} />);
    });
    expect(firstController.getSnapshot().stageProjection.canvas.backgroundColor).toBe("#ffffff");
    firstInput.dispatchEvent(new Event("change", { bubbles: true }));

    const secondInput = container.querySelector('input[type="color"]');
    if (!(secondInput instanceof HTMLInputElement)) throw new Error("Missing second color input");
    await act(async () => {
      secondInput.dispatchEvent(new FocusEvent("focus"));
      setNativeValue(secondInput, "#123456");
      secondInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(secondController.getSnapshot().stageProjection.canvas.backgroundColor).toBe("#123456");
    await act(async () => {
      secondInput.dispatchEvent(new Event("change", { bubbles: true }));
    });

    expect(firstAction).not.toHaveBeenCalled();
    expect(secondAction).toHaveBeenCalledTimes(1);
    expect(secondController.exportDocument().canvas.backgroundColor).toBe("#123456");
  });
});
