import { describe, expect, it } from "vitest";
import * as core from "../index";
import {
  MOTION_MANAGER_LABELS,
  createHeadlessEditor,
  createShellHotkeyScope,
  evaluateProcessTraceState,
  isValidProcessTraceDwell,
  listProcessTraceConnections,
  parseProcessTraceDwell,
  planProcessTrace,
  selectionMotionNotice,
  shouldShellHandleEscape,
  traceLimits,
} from "../index";
import { processDocument } from "./pipePlaybackFixture";

describe("processTrace core planning & view model", () => {
  it("follows only explicit connected steps, rejecting crossings and missing routes", () => {
    const doc = processDocument(createHeadlessEditor().exportDocument());
    expect(planProcessTrace(doc, ["ab", "bd"])).toEqual({ routes: ["ab-route", "bd-route"] });
    expect(planProcessTrace(doc, ["ab", "xy"])).toEqual({ brokenAt: 1 });
    expect(planProcessTrace(doc, [])).toEqual({ brokenAt: 0 });
    doc.nodes.pop();
    expect(planProcessTrace(doc, ["xy"])).toEqual({ brokenAt: 0 });
  });

  it("reports the limit for a repeated circuit before allocating overlays", () => {
    const doc = processDocument(createHeadlessEditor().exportDocument());
    doc.topologicalConnections[1]!.target.nodeId = "a";
    const circuit = Array.from({ length: 128 }, () => ["ab", "bc"]).flat();
    expect(planProcessTrace(doc, circuit)).toHaveProperty("routes.length", 256);
    expect(planProcessTrace(doc, [...circuit, "ab"])).toEqual({ brokenAt: 256, reason: "limit" });
  });

  it("lists topological connections with human-readable node and port labels", () => {
    const doc = processDocument(createHeadlessEditor().exportDocument());
    doc.nodes[0]!.name = "一号泵";
    doc.nodes[0]!.connectionPorts![1]!.name = "出水口";
    doc.nodes[1]!.name = "分水器";
    doc.nodes[1]!.connectionPorts![0]!.name = "进水口";

    const options = listProcessTraceConnections(doc);
    expect(options).toHaveLength(4);
    expect(options[0]).toMatchObject({
      id: "ab",
      sourceNodeName: "一号泵",
      sourcePortName: "出水口",
      targetNodeName: "分水器",
      targetPortName: "进水口",
      shortLabel: "一号泵 (出水口) → 分水器 (进水口)",
      label: "一号泵 (出水口) → 分水器 (进水口) · ab",
    });
  });

  it("validates dwell duration against traceLimits integer bounds", () => {
    expect(parseProcessTraceDwell("")).toBeNaN();
    expect(parseProcessTraceDwell("   ")).toBeNaN();
    expect(parseProcessTraceDwell("500")).toBe(500);
    expect(isValidProcessTraceDwell(traceLimits.minMs)).toBe(true);
    expect(isValidProcessTraceDwell(traceLimits.defaultMs)).toBe(true);
    expect(isValidProcessTraceDwell(traceLimits.maxMs)).toBe(true);
    expect(isValidProcessTraceDwell(traceLimits.minMs - 1)).toBe(false);
    expect(isValidProcessTraceDwell(traceLimits.maxMs + 1)).toBe(false);
    expect(isValidProcessTraceDwell(500.5)).toBe(false);
    expect(isValidProcessTraceDwell(Number.NaN)).toBe(false);
  });

  it("projects step chips, broken index, step limit, and dwell validity for ProcessTraceBar", () => {
    const doc = processDocument(createHeadlessEditor().exportDocument());

    const empty = evaluateProcessTraceState(doc, [], traceLimits.defaultMs);
    expect(empty.status).toBe("empty");
    expect(empty.canPlay).toBe(false);
    expect(empty.brokenAt).toBeNull();
    expect(empty.steps).toEqual([]);

    const valid = evaluateProcessTraceState(doc, ["ab", "bd"], 500);
    expect(valid.status).toBe("ready");
    expect(valid.canPlay).toBe(true);
    expect(valid.brokenAt).toBeNull();
    expect(
      valid.steps.map((s) => ({ id: s.connectionId, broken: s.broken, after: s.afterBreak })),
    ).toEqual([
      { id: "ab", broken: false, after: false },
      { id: "bd", broken: false, after: false },
    ]);

    const broken = evaluateProcessTraceState(doc, ["ab", "xy", "bd"], 500);
    expect(broken.status).toBe("broken");
    expect(broken.canPlay).toBe(false);
    expect(broken.brokenAt).toBe(1);
    expect(
      broken.steps.map((s) => ({ id: s.connectionId, broken: s.broken, after: s.afterBreak })),
    ).toEqual([
      { id: "ab", broken: false, after: false },
      { id: "xy", broken: true, after: false },
      { id: "bd", broken: false, after: true },
    ]);

    const badDwell = evaluateProcessTraceState(doc, ["ab", "bd"], 50);
    expect(badDwell.status).toBe("invalid_dwell");
    expect(badDwell.dwellValid).toBe(false);
    expect(badDwell.canPlay).toBe(false);

    // Exactly 256 connected steps reaches limit but remains playable; 257 blocks playback
    doc.topologicalConnections[1]!.target.nodeId = "a";
    const circuit = Array.from({ length: 128 }, () => ["ab", "bc"]).flat();
    const atLimit = evaluateProcessTraceState(doc, circuit, 500);
    expect(atLimit.status).toBe("at_limit");
    expect(atLimit.atStepLimit).toBe(true);
    expect(atLimit.overStepLimit).toBe(false);
    expect(atLimit.canPlay).toBe(true);

    const overLimit = evaluateProcessTraceState(doc, [...circuit, "ab"], 500);
    expect(overLimit.status).toBe("over_limit");
    expect(overLimit.atStepLimit).toBe(true);
    expect(overLimit.overStepLimit).toBe(true);
    expect(overLimit.canPlay).toBe(false);
  });

  it("scopes Escape handling to the owning shell and defers to open overlays or host dialogs", () => {
    const shellA = document.createElement("div");
    const buttonA = document.createElement("button");
    shellA.append(buttonA);
    const shellB = document.createElement("div");
    const buttonB = document.createElement("button");
    shellB.append(buttonB);
    const hostInput = document.createElement("input");
    document.body.append(shellA, shellB, hostInput);

    const scopeA = createShellHotkeyScope(shellA);
    const scopeB = createShellHotkeyScope(shellB);

    try {
      // Focus inside shellA -> shellA handles Escape, shellB does not
      buttonA.focus();
      const escInA = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      });
      buttonA.dispatchEvent(escInA);
      expect(shouldShellHandleEscape(shellA, escInA)).toBe(true);
      expect(shouldShellHandleEscape(shellB, escInA)).toBe(false);

      // Focus inside host input -> neither shell intercepts window Escape
      hostInput.focus();
      const escInHost = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(escInHost);
      expect(shouldShellHandleEscape(shellA, escInHost)).toBe(false);

      // Open Select overlay inside shellA -> defers Escape to overlay
      buttonA.focus();
      const selectOverlay = document.createElement("div");
      selectOverlay.setAttribute("data-ek-ui-overlay", "select");
      shellA.append(selectOverlay);
      const escWithSelect = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      });
      buttonA.dispatchEvent(escWithSelect);
      expect(shouldShellHandleEscape(shellA, escWithSelect)).toBe(false);
      selectOverlay.remove();

      // Open host modal dialog -> defers Escape to modal
      const hostModal = document.createElement("div");
      hostModal.setAttribute("role", "dialog");
      hostModal.setAttribute("aria-modal", "true");
      document.body.append(hostModal);
      const escWithModal = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      });
      buttonA.dispatchEvent(escWithModal);
      expect(shouldShellHandleEscape(shellA, escWithModal)).toBe(false);
      hostModal.remove();
    } finally {
      scopeA.dispose();
      scopeB.dispose();
      shellA.remove();
      shellB.remove();
      hostInput.remove();
    }
  });

  it("keeps pure motion manager labels/notice exports while retiring legacy DOM builders", () => {
    const doc = processDocument(createHeadlessEditor().exportDocument());
    expect(MOTION_MANAGER_LABELS.zh.title).toBe("动效管理");
    expect(MOTION_MANAGER_LABELS.en.title).toBe("Motion manager");
    expect(selectionMotionNotice(doc, [], MOTION_MANAGER_LABELS.en)).toBe("");
    expect("showMotionManager" in core).toBe(false);
    expect("attachSceneEditor" in core).toBe(false);
    expect("attachTravelEditor" in core).toBe(false);
  });
});
