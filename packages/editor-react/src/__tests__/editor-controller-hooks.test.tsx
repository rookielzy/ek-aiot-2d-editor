import { StrictMode, act } from "react";
import { createRoot } from "react-dom/client";
import { EditorTool } from "@ek-aiot/2d-editor-core";
import { describe, expect, it, vi } from "vitest";

import { createEditorController } from "../controller/editorController";
import { EditorControllerProvider } from "../controller/editorControllerContext";
import { useEditorController, useEditorSnapshot } from "../hooks/useEditorController";

describe("editor-react controller hooks", () => {
  it("Provider identity 变化时 unsubscribe/resubscribe，并只响应当前 controller", async () => {
    const firstController = createEditorController();
    const secondController = createEditorController();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const renders: Array<{ controller: unknown; revision: number }> = [];

    function Probe() {
      const snapshot = useEditorSnapshot();
      const controller = useEditorController();
      renders.push({ controller, revision: snapshot.revision });
      return <div data-revision={snapshot.revision} />;
    }

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={firstController}>
          <Probe />
        </EditorControllerProvider>,
      );
    });
    expect(renders.at(-1)).toEqual({ controller: firstController, revision: 0 });

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={secondController}>
          <Probe />
        </EditorControllerProvider>,
      );
    });
    expect(renders.at(-1)).toEqual({ controller: secondController, revision: 0 });

    const afterSwap = renders.length;
    await act(async () => {
      firstController.actions.setActiveTool(EditorTool.DRAW_PIPE);
    });
    expect(renders).toHaveLength(afterSwap);

    await act(async () => {
      secondController.actions.setActiveTool(EditorTool.DRAW_PIPE);
    });
    expect(renders.at(-1)).toEqual({ controller: secondController, revision: 1 });

    await act(async () => root.unmount());
  });

  it("Strict Mode setup/cleanup/remount 后只有一个 active external-store subscription", async () => {
    const controller = createEditorController();
    const originalSubscribe = controller.subscribe;
    let activeSubscriptions = 0;
    let maximumActiveSubscriptions = 0;
    controller.subscribe = (listener) => {
      activeSubscriptions += 1;
      maximumActiveSubscriptions = Math.max(maximumActiveSubscriptions, activeSubscriptions);
      const unsubscribe = originalSubscribe(listener);
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        activeSubscriptions -= 1;
        unsubscribe();
      };
    };

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    let lastRevision = -1;

    function Probe() {
      lastRevision = useEditorSnapshot().revision;
      return null;
    }

    await act(async () => {
      root.render(
        <StrictMode>
          <EditorControllerProvider controller={controller}>
            <Probe />
          </EditorControllerProvider>
        </StrictMode>,
      );
    });
    expect(activeSubscriptions).toBe(1);
    expect(maximumActiveSubscriptions).toBe(1);

    await act(async () => {
      controller.actions.setActiveTool(EditorTool.DRAW_PIPE);
    });
    expect(lastRevision).toBe(1);

    await act(async () => root.unmount());
    expect(activeSubscriptions).toBe(0);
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
