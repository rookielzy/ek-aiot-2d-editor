import { describe, expect, it, vi } from "vitest";

import {
  createHeadlessState,
  exportHeadlessDocument,
  setCanvasBackgroundColor,
  setCanvasFixedSize,
  setCanvasSizeMode,
  setGridColor,
  setGridEnabled,
  setGridOpacity,
  setGridSize,
  setGridStrokeWidth,
  setSnappingEnabled,
  setSnappingThresholdPx,
} from "../../headless";
import * as packageRoot from "../../index";
import * as commandApi from "../index";
import {
  CommandManager,
  createSetCanvasBackgroundColorCommand,
  createSetCanvasFixedSizeCommand,
  createSetCanvasSizeModeCommand,
  createSetGridColorCommand,
  createSetGridEnabledCommand,
  createSetGridOpacityCommand,
  createSetGridSizeCommand,
  createSetGridStrokeWidthCommand,
} from "../index";
import { buildDocument } from "./command-manager.fixtures";

describe("canvas commands", () => {
  const changedCases = [
    {
      type: "canvas.set-size-mode",
      create: () => createSetCanvasSizeModeCommand("fixed"),
      expected: { sizeMode: "fixed" },
    },
    {
      type: "canvas.set-fixed-size",
      create: () => createSetCanvasFixedSizeCommand(640, 360),
      expected: { fixedSize: { width: 640, height: 360 } },
    },
    {
      type: "canvas.set-background",
      create: () => createSetCanvasBackgroundColorCommand("#0f172a"),
      expected: { backgroundColor: "#0f172a" },
    },
    {
      type: "canvas.set-grid-enabled",
      create: () => createSetGridEnabledCommand(false),
      expected: { grid: expect.objectContaining({ enabled: false }) },
    },
    {
      type: "canvas.set-grid-size",
      create: () => createSetGridSizeCommand(48),
      expected: { grid: expect.objectContaining({ size: 48 }) },
    },
    {
      type: "canvas.set-grid-color",
      create: () => createSetGridColorCommand("#334155"),
      expected: { grid: expect.objectContaining({ color: "#334155" }) },
    },
    {
      type: "canvas.set-grid-opacity",
      create: () => createSetGridOpacityCommand(0.25),
      expected: { grid: expect.objectContaining({ opacity: 0.25 }) },
    },
    {
      type: "canvas.set-grid-stroke-width",
      create: () => createSetGridStrokeWidthCommand(7),
      expected: { grid: expect.objectContaining({ strokeWidth: 7 }) },
    },
  ] as const;

  it.each(changedCases)("issues $type without merge and supports execute/undo/redo", (testCase) => {
    const manager = new CommandManager(buildDocument(), { now: () => 100 });
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const beforeCanvas = structuredClone(manager.getSnapshot().document.canvas);
    const command = testCase.create();

    expect(command).toEqual({ type: testCase.type });
    expect(command).not.toHaveProperty("merge");
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 1,
      canUndo: true,
      canRedo: false,
      document: { canvas: testCase.expected },
    });
    expect(events).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: "command",
        operation: "execute",
        commandType: testCase.type,
        revision: 1,
      }),
    );

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas).toEqual(beforeCanvas);
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.canvas).toEqual(
      expect.objectContaining(testCase.expected),
    );
  });

  it("projects finite numeric inputs with the legacy truncate and clamp boundaries", () => {
    const manager = new CommandManager(buildDocument());

    expect(manager.execute(createSetCanvasFixedSizeCommand(-100.9, 99999.9))).toEqual({
      status: "changed",
    });
    expect(manager.execute(createSetGridSizeCommand(99999.9))).toEqual({ status: "changed" });
    expect(manager.execute(createSetGridOpacityCommand(-10))).toEqual({ status: "changed" });
    expect(manager.execute(createSetGridStrokeWidthCommand(99.9))).toEqual({
      status: "changed",
    });

    expect(manager.getSnapshot().document.canvas).toMatchObject({
      fixedSize: { width: 1, height: 16384 },
      grid: { size: 512, opacity: 0, strokeWidth: 8 },
    });
  });

  it.each([
    ["fixed size NaN", () => createSetCanvasFixedSizeCommand(Number.NaN, 100)],
    ["fixed size Infinity", () => createSetCanvasFixedSizeCommand(100, Number.POSITIVE_INFINITY)],
    ["grid size NaN", () => createSetGridSizeCommand(Number.NaN)],
    ["grid opacity Infinity", () => createSetGridOpacityCommand(Number.NEGATIVE_INFINITY)],
    ["grid stroke NaN", () => createSetGridStrokeWidthCommand(Number.NaN)],
  ])("keeps the exact redo snapshot for inert %s", (_label, createCommand) => {
    const manager = new CommandManager(buildDocument());
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    expect(manager.execute(createSetGridSizeCommand(30))).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    const before = manager.getSnapshot();
    events.mockClear();

    expect(manager.execute(createCommand())).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(before);
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 2,
      canUndo: false,
      canRedo: true,
    });
    expect(events).not.toHaveBeenCalled();
  });

  it.each([
    ["size mode", () => createSetCanvasSizeModeCommand("fit")],
    ["fixed size", () => createSetCanvasFixedSizeCommand(1280, 720)],
    ["background", () => createSetCanvasBackgroundColorCommand("#ffffff")],
    ["grid enabled", () => createSetGridEnabledCommand(true)],
    ["grid size", () => createSetGridSizeCommand(24)],
    ["grid color", () => createSetGridColorCommand("#e2e8f0")],
    ["grid opacity", () => createSetGridOpacityCommand(1)],
    ["grid stroke width", () => createSetGridStrokeWidthCommand(1)],
  ])("treats equal %s values as exact no-op", (_label, createCommand) => {
    const manager = new CommandManager(buildDocument());
    const before = manager.getSnapshot();

    expect(manager.execute(createCommand())).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(before);
  });

  it("keeps redo for equal values and clears it for the next changed canvas intent", () => {
    const manager = new CommandManager(buildDocument());
    expect(manager.execute(createSetGridSizeCommand(30))).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    const beforeEqual = manager.getSnapshot();

    expect(manager.execute(createSetGridSizeCommand(24))).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(beforeEqual);
    expect(manager.execute(createSetGridOpacityCommand(0.5))).toEqual({ status: "changed" });
    expect(manager.getSnapshot()).toMatchObject({ canRedo: false, documentRevision: 3 });
  });

  it("matches the legacy canvas document while retaining each path's history policy", () => {
    const initialDocument = buildDocument();
    const legacy = createHeadlessState({ initialDocument });
    const manager = new CommandManager(initialDocument, { now: () => 100 });

    setCanvasSizeMode(legacy, "fixed");
    setCanvasFixedSize(legacy, 640.9, 359.9);
    setCanvasBackgroundColor(legacy, "#0f172a");
    setGridEnabled(legacy, false);
    setGridSize(legacy, 33.9);
    setGridColor(legacy, "#334155");
    setGridOpacity(legacy, 0.25);
    setGridStrokeWidth(legacy, 7.9);

    const commands = [
      createSetCanvasSizeModeCommand("fixed"),
      createSetCanvasFixedSizeCommand(640.9, 359.9),
      createSetCanvasBackgroundColorCommand("#0f172a"),
      createSetGridEnabledCommand(false),
      createSetGridSizeCommand(33.9),
      createSetGridColorCommand("#334155"),
      createSetGridOpacityCommand(0.25),
      createSetGridStrokeWidthCommand(7.9),
    ];
    for (const command of commands) {
      expect(manager.execute(command)).toEqual({ status: "changed" });
    }

    expect(manager.getSnapshot().document).toEqual(exportHeadlessDocument(legacy));
    expect(legacy.history.past).toHaveLength(1);
    expect(legacy.history.lastMergeKey).toBe("canvas");
    for (let index = 0; index < commands.length; index += 1) {
      expect(manager.undo()).toEqual({ status: "changed" });
    }
    expect(manager.undo()).toEqual({ status: "no-op" });
  });

  it("does not consult random during factory, execute, undo, or redo", () => {
    const random = vi.spyOn(globalThis.crypto, "randomUUID");
    const command = createSetGridSizeCommand(48);
    const manager = new CommandManager(buildDocument());

    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(random).not.toHaveBeenCalled();
  });

  it("keeps snapping transient and outside both command catalogs", () => {
    const state = createHeadlessState();
    const manager = new CommandManager(exportHeadlessDocument(state));
    const before = manager.getSnapshot();

    setSnappingEnabled(state, true);
    setSnappingThresholdPx(state, 999);

    expect(state.snapping).toEqual({ enabled: true, thresholdPx: 32 });
    expect(manager.getSnapshot()).toBe(before);
    expect(commandApi).not.toHaveProperty("createSetSnappingEnabledCommand");
    expect(commandApi).not.toHaveProperty("createSetSnappingThresholdPxCommand");
    expect(packageRoot).not.toHaveProperty("createSetSnappingEnabledCommand");
    for (const factoryName of [
      "createSetCanvasSizeModeCommand",
      "createSetCanvasFixedSizeCommand",
      "createSetCanvasBackgroundColorCommand",
      "createSetGridEnabledCommand",
      "createSetGridSizeCommand",
      "createSetGridColorCommand",
      "createSetGridOpacityCommand",
      "createSetGridStrokeWidthCommand",
    ]) {
      expect(packageRoot).not.toHaveProperty(factoryName);
    }
  });
});
