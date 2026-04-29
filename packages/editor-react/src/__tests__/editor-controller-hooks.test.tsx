import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import { createEditorController } from "../controller/editorController";
import { EditorControllerProvider } from "../controller/editorControllerContext";
import { useEditorController, useEditorSnapshot } from "../hooks/useEditorController";

describe("editor-react controller hooks", () => {
  it("Provider + hooks 可以读取初始 snapshot，并在 controller notify 后触发 re-render", async () => {
    const controller = createEditorController();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    let renderCount = 0;
    let lastRevision = -1;
    let lastController: unknown = null;

    function Probe() {
      const snapshot = useEditorSnapshot();
      const ctxController = useEditorController();

      renderCount += 1;
      lastRevision = snapshot.revision;
      lastController = ctxController;

      return <div data-revision={snapshot.revision} />;
    }

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <Probe />
        </EditorControllerProvider>,
      );
    });

    expect(lastRevision).toBe(0);
    expect(lastController).toBe(controller);

    const before = renderCount;
    await act(async () => {
      controller.actions.clearSelection();
    });

    expect(renderCount).toBeGreaterThan(before);
    expect(lastRevision).toBe(1);

    // provider rerender with same controller should not reset controller state
    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <Probe />
        </EditorControllerProvider>,
      );
    });
    expect(lastRevision).toBe(1);

    const rendersAfterUnmount = renderCount;
    await act(async () => {
      root.unmount();
    });

    await act(async () => {
      controller.actions.clearSelection();
    });
    expect(renderCount).toBe(rendersAfterUnmount);
  });

  it("hook 在 Provider 外调用会抛出清晰错误", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    function Broken() {
      useEditorController();
      return null;
    }

    await expect(
      act(async () => {
        root.render(<Broken />);
      }),
    ).rejects.toThrow(/useEditorController/);

    consoleError.mockRestore();
  });
});
