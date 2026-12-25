import {
  checkMotionPublish,
  createSetMotionEventsCommand,
  EditorMode,
  parseEditorDocumentJson,
} from "@ek-aiot/2d-editor-core";
import { createBuiltinMaterials, createEditorController } from "@ek-aiot/2d-editor-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BASIC_MOTION_ITEMS,
  basicMotionWallFrames,
  createBasicMotionWallDocument,
  createWallMotionViewer,
  formatBasicMotionSummary,
} from "../../../shared/basicMotionWall";
import { mountBasicMotionWallControls } from "../../../shared/basicMotionWallControls";
import {
  createBasicWallStage,
  createCanonicalEditedBasicWallJson,
  readBasicWallStageState,
} from "../../../shared/basicMotionWallTestUtils";
import { getDemoCase } from "../../../shared/demoCatalog";
import type { DemoShellProps } from "../../../shared/demoControls";
import { createCanvasContextStub, toNodeBindingValues } from "../../../shared/demoStageTestUtils";

function manualFrames() {
  let nextId = 1;
  const pending = new Map<number, FrameRequestCallback>();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextId++;
    pending.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    pending.delete(id);
  });
  return {
    pending,
    frame(ms: number) {
      const batch = [...pending.values()];
      pending.clear();
      for (const callback of batch) callback(ms);
    },
  };
}

describe("react playground basic motion wall parity (#77)", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return createCanvasContextStub(this);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    history.replaceState(null, "", "/");
  });

  it("edits B01/B09/B11 to match canonical cross-shell JSON, reopens, and continues editing B08/B10 in React controller (Q72)", () => {
    const { frame } = manualFrames();
    const initialDocument = createBasicMotionWallDocument();
    const materials = createBuiltinMaterials();
    expect(checkMotionPublish(initialDocument, { materials }).canPublish).toBe(true);

    const controller = createEditorController({ initialDocument });
    const b01Rule = initialDocument.nodes.find((n) => n.id === "b01")!.motion!.rotation!;
    const b09Rule = initialDocument.nodes.find((n) => n.id === "b09")!.motion!.emphasis!;
    const b11Events = initialDocument.nodes.find((n) => n.id === "b11")!.motion!.events!;
    if (b09Rule.kind !== "shake") throw new Error("Expected shake rule on #b09");

    expect(controller.actions.setRotationRule("b01", { ...b01Rule, rpm: 30 }).status).toBe(
      "changed",
    );
    expect(controller.actions.setEmphasis("b09", { ...b09Rule, amplitude: 5 }).status).toBe(
      "changed",
    );
    expect(
      controller.actions.execute(
        createSetMotionEventsCommand(
          "b11",
          b11Events.map((ev) => (ev.id === "b11-sweep" ? { ...ev, angle: 60, width: 32 } : ev)),
        ),
      ).status,
    ).toBe("changed");

    const editedJson = JSON.stringify(controller.exportDocument());
    expect(editedJson).toBe(createCanonicalEditedBasicWallJson());

    // Undo / redo integrity.
    controller.actions.undo();
    controller.actions.undo();
    controller.actions.undo();
    expect(controller.exportDocument()).toEqual(initialDocument);
    controller.actions.redo();
    controller.actions.redo();
    controller.actions.redo();
    expect(JSON.stringify(controller.exportDocument())).toBe(editedJson);

    // Import exported JSON into a fresh React controller (simulating reopening from Vue) and continue editing B08 & B10.
    const parsed = parseEditorDocumentJson(editedJson);
    if (!parsed.ok) throw new Error(parsed.error);
    const reopened = createEditorController({ initialDocument: parsed.value });
    expect(reopened.exportDocument()).toEqual(controller.exportDocument());

    const b08Rule = reopened.exportDocument().nodes.find((n) => n.id === "b08")!.motion!
      .mechanical!;
    const b10Rule = reopened.exportDocument().nodes.find((n) => n.id === "b10")!.motion!.trace!;
    if (b08Rule.kind !== "swing") throw new Error("Expected swing rule on #b08");

    expect(reopened.actions.setMechanical("b08", { ...b08Rule, amplitude: 45 }).status).toBe(
      "changed",
    );
    expect(reopened.actions.setTrace("b10", { ...b10Rule, length: 50 }).status).toBe("changed");
    expect(reopened.exportDocument().nodes.find((n) => n.id === "b08")!.motion!.mechanical).toEqual(
      { ...b08Rule, amplitude: 45 },
    );
    expect(reopened.exportDocument().nodes.find((n) => n.id === "b10")!.motion!.trace).toEqual({
      ...b10Rule,
      length: 50,
    });

    // Verify reopened + further-edited document plays with updated rpm=30, shake amplitude=5, and swing amplitude=45.
    const { handle, container } = createBasicWallStage(
      materials,
      reopened.exportDocument(),
      "zh-CN",
    );
    try {
      handle.setMode(EditorMode.PREVIEW);
      const active = basicMotionWallFrames.active.values;
      handle.setBindingValues(active, toNodeBindingValues(active));

      // Solo B09 plays with updated amplitude 5 and resets to 0 on reduced motion.
      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "solo",
          selectedId: "b09",
          playing: true,
          preference: "full",
        }),
      );
      frame(0);
      frame(250);
      expect(readBasicWallStageState(handle).b09ShakeX).toBeCloseTo(5);
      handle.setMotionViewer({ mode: "reduced", previewSource: "live" });
      expect(readBasicWallStageState(handle).b09ShakeX).toBe(0);

      // Play All: B01 advances at 30 rpm (45° per 250 ms), B08 swings to 45°, strong intrusive B06/B07/B09 do not stack.
      handle.setMotionViewer(
        createWallMotionViewer({
          scope: "all",
          selectedId: "b01",
          playing: true,
          preference: "full",
        }),
      );
      frame(300);
      frame(550);
      const state = readBasicWallStageState(handle);
      expect(state.b01Rotation).toBeCloseTo(45);
      expect(state.b08SwingAngle).toBeCloseTo(45);
      expect(state.b06ShadowBlur).toBe(0);
      expect(state.b09ShakeX).toBe(0);
    } finally {
      handle.destroy();
      container.remove();
    }
  });

  it("mounts English keyboard-accessible wall controls and verifies sweep clear & entrance skip on en-US stage (Q52, Scenario J)", () => {
    const basicsCase = getDemoCase("basics");
    expect(basicsCase?.id).toBe("basics");

    history.replaceState(null, "", "/?demo=basics&lang=en");
    const doc = basicsCase!.createDocument();
    const { handle, container: stageContainer } = createBasicWallStage(
      createBuiltinMaterials(),
      doc,
      "en-US",
    );
    const root = document.createElement("div");
    document.body.append(root);
    const updates: DemoShellProps[] = [];
    const selected: string[] = [];

    const dispose = mountBasicMotionWallControls(
      root,
      doc,
      (props) => {
        updates.push(props);
        handle.setMode(props.mode);
        handle.setBindingValues(props.bindingValues, toNodeBindingValues(props.bindingValues));
        if (props.mode !== EditorMode.EDIT) {
          handle.setMotionViewer(props.motionViewer);
        }
      },
      {
        getStage: () => handle,
        onSelectNode: (id) => selected.push(id),
      },
    );

    try {
      expect(updates.at(-1)?.locale).toBe("en-US");
      expect(formatBasicMotionSummary(basicMotionWallFrames.active.values, "en-US")).toBe(
        "B05 level 75 · B08 running",
      );
      expect(document.querySelector('[data-field="target"]')?.textContent).toBe(
        BASIC_MOTION_ITEMS[0]!.target.en,
      );

      // Keyboard navigate to B09 (End -> b12, then 3x ArrowLeft -> b09) and verify English intrusive safety copy.
      const listbox = document.querySelector<HTMLElement>('[role="listbox"]')!;
      listbox.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
      listbox.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
      listbox.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
      listbox.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
      expect(selected.at(-1)).toBe("b09");
      expect(document.querySelector('[data-field="safety"]')?.textContent).toContain(
        "Intrusive effect",
      );

      // Navigate to B12, Space to play solo entrance, then click Skip entrance button.
      listbox.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
      listbox.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
      expect(readBasicWallStageState(handle).b12TransitionCount).toBe(1);
      document.querySelector<HTMLButtonElement>('button[data-action="skip-entrance"]')!.click();
      expect(readBasicWallStageState(handle).b12TransitionCount).toBe(0);

      // Switch to Reduced motion via keyboard-accessible select.
      const prefSelect = document.querySelector<HTMLSelectElement>(
        'select[data-control="preference"]',
      )!;
      prefSelect.value = "reduced";
      prefSelect.dispatchEvent(new Event("change", { bubbles: true }));
      expect(updates.at(-1)?.motionViewer.mode).toBe("reduced");
      expect(document.querySelector('[data-role="wall-status"]')?.textContent).toContain("Reduced");
    } finally {
      dispose();
      handle.destroy();
      stageContainer.remove();
      expect(document.body.firstElementChild).toBe(root);
      root.remove();
    }
  });
});
