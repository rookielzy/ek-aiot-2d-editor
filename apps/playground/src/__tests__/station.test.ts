import {
  evaluateStyleRules,
  resolvePipeFlowVelocity,
  evaluateRotation,
  type BindingValues,
  createHeadlessEditor,
  createSetRotationRuleCommand,
  parseEditorDocumentJson,
} from "@ek-aiot/2d-editor-core";
import { expect, it } from "vitest";

import { createStationDocument, stationFrames } from "../../../shared/station";

it("plays the same signed flow on both paths without reversing offline or legacy pipes", () => {
  const { nodes, canvas } = createStationDocument();
  const paths = nodes.filter((n) => n.geometryData);
  expect(paths.map((n) => n.type)).toEqual(["connection_route", "pipe_path"]);
  for (const path of paths) {
    const geometry = path.geometryData!;
    const key = geometry.flowSpeedBinding!.deviceId + ":" + geometry.flowSpeedBinding!.propertyId;
    expect(key).toBe("meter:flow");
    for (const [frame, expected] of [
      [stationFrames.running, 60],
      [stationFrames.reverse, -30],
      [stationFrames.offline, 0],
      [stationFrames.stopped, 0],
    ] as const) {
      expect(resolvePipeFlowVelocity(geometry, { speed: frame.values[key] })).toBe(expected);
    }
    expect(resolvePipeFlowVelocity({ ...geometry, flowSpeedMode: "value" }, { speed: -25 })).toBe(
      0,
    );
  }
  for (const node of nodes.filter((n) => n.motion?.rotation)) {
    const rule = node.motion!.rotation!;
    const id = node.id + ":" + (rule.feedback?.propertyId ?? "opening");
    const angle = (values: BindingValues) =>
      evaluateRotation(canvas, node, 0.5, values[id], values[id])?.degrees;
    expect(angle(stationFrames.running.values)).toBe(node.type === "valve" ? 45 : 90);
    expect(angle(stationFrames.open.values)).toBe(node.type === "valve" ? 72 : 90);
    expect(angle(stationFrames.offline.values)).toBeUndefined();
  }
});

it("edits one pump rule and reopens the complete station with ports, route and measurements intact", () => {
  const initialDocument = createStationDocument();
  const editor = createHeadlessEditor({ initialDocument });
  const rule = initialDocument.nodes.find((n) => n.id === "pump")!.motion!.rotation!;
  expect(editor.execute(createSetRotationRuleCommand("pump", { ...rule, rpm: 45 })).status).toBe(
    "changed",
  );
  const edited = editor.exportDocument();
  expect(edited.nodes.find((n) => n.id === "pump")!.motion!.rotation!.rpm).toBe(45);
  editor.undo();
  const saved = editor.exportDocument();
  const parsed = parseEditorDocumentJson(JSON.stringify(saved));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(parsed.value).toEqual(initialDocument);
  editor.redo();
  expect(editor.exportDocument()).toEqual(edited);
});

it("shows a single unambiguous chiller state alongside independent load", () => {
  const rules = createStationDocument().nodes.find((n) => n.type === "chiller")!.motion!.styles!;
  for (const [frame, label] of [
    [stationFrames.running, "ON"],
    [stationFrames.stopped, "OFF"],
    [stationFrames.offline, "OFFLINE"],
  ] as const) {
    const result = evaluateStyleRules(rules, {
      run: frame.values["chiller:run"],
      load: frame.values["chiller:load"],
    });
    expect(result.missing).toEqual(label === "OFFLINE" ? ["load"] : []);
    expect(result.signals[0]?.text).toBe(label);
  }
});
