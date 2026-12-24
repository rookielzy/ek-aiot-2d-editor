// @vitest-environment node
import { describe, expect, it } from "vitest";

import { createHeadlessEditor } from "../../headless/editor";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";
import { collectRequiredBindingSources } from "../requiredBindingKeys";
import { motionReferences } from "../../commands/motionCopy";
import {
  EditorSchemaVersion,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "../../types/schema";
import type { DataDeviceRealtimeItem } from "../../data-sources/device-response";
import {
  prepareMotionBatchApplyForAgent,
  prepareMotionPresetSaveForAgent,
  previewMotionBatchForAgent,
} from "../motionAgentBatch";
import {
  prepareMotionPresetApplyForAgent,
  prepareMotionRotationSetForAgent,
} from "../motionAgentMutation";

const pumpMaterial: MaterialItem = {
  type: "pump",
  name: "循环泵",
  category: "hvac",
  thumbnail: "",
  defaultVisual: { width: 80, height: 80, renderType: "svg" },
  impeller: { partId: "impeller-1", version: "1", pivotX: 50, pivotY: 50, radius: 30 },
};

const rectMaterial: MaterialItem = {
  type: "rect",
  name: "矩形",
  category: "basic_shape",
  thumbnail: "",
  defaultVisual: { width: 80, height: 80, renderType: "rect" },
};

function makeNode(id: string, type: string, name: string): NodeInstance {
  return {
    id,
    type,
    name,
    visual: {
      x: 100,
      y: 100,
      width: 80,
      height: 80,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#3b82f6",
      stroke: "#1d4ed8",
      strokeWidth: 1,
    },
    businessData: { dataBindings: [] },
  };
}

function makeDevice(
  deviceId: string,
  overrides?: Partial<DataDeviceRealtimeItem>,
): DataDeviceRealtimeItem {
  return {
    deviceId,
    runningStatus: 42,
    runningStatusEnum: [
      { value: 42, desc: "运行" },
      { value: 17, desc: "停机" },
    ],
    data: [
      { key: "rpm", desc: "转速", valueType: "number", value: 30, unit: "rpm" },
      { key: "temp", desc: "温度", valueType: "number", value: 45, unit: "°C" },
    ],
    ...overrides,
  };
}

function makeDoc(
  nodes: NodeInstance[],
  bindings: Record<string, { connectionId: string; deviceId: string }>,
): EditorDocument {
  const normalizedBindings = Object.fromEntries(
    Object.entries(bindings).map(([nodeId, binding]) => [nodeId, { nodeId, ...binding }]),
  );
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 1200, height: 800 },
      backgroundColor: "#ffffff",
      grid: { enabled: true, size: 20, color: "#e5e7eb", opacity: 0.5, strokeWidth: 1 },
      motion: { purpose: "monitoring" },
    },
    nodes,
    topologicalConnections: [],
    dataSources: {
      connections: {
        "conn-1": {
          id: "conn-1",
          name: "冷站接口",
          baseUrl: "https://example.test",
          timeoutMs: 5000,
          auth: { kind: "none" },
          headers: {},
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
          },
        },
        "conn-header": {
          id: "conn-header",
          name: "总管接口",
          baseUrl: "https://header.test",
          timeoutMs: 5000,
          auth: { kind: "none" },
          headers: {},
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
          },
        },
      },
      bindings: normalizedBindings,
    },
  };
}

function makePumpGroup(pumpCount: number, missingRpmIndices: number[] = []) {
  const source = makeNode("pump-src", "pump", "基准循环泵");
  source.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 15,
      pivotX: 50,
      pivotY: 50,
      target: { kind: "impeller", partId: "impeller-1", version: "1" },
      feedback: { propertyId: "runningStatus", running: 42, offline: 17 },
      parameter: { source: "direct", target: "rpm", propertyId: "rpm", followMs: 0 },
    },
  };
  const targets = Array.from({ length: pumpCount }, (_, index) =>
    makeNode(`pump-${index + 1}`, "pump", `循环泵 ${index + 1}`),
  );
  const bindings: Record<string, { connectionId: string; deviceId: string }> = {
    "pump-src": { connectionId: "conn-1", deviceId: "dev-src" },
  };
  const devices = new Map<string, DataDeviceRealtimeItem>([
    ["conn-1:dev-src", makeDevice("dev-src")],
  ]);
  const missingSet = new Set(missingRpmIndices);
  for (let i = 1; i <= pumpCount; i += 1) {
    const devId = `dev-${i}`;
    bindings[`pump-${i}`] = { connectionId: "conn-1", deviceId: devId };
    devices.set(
      `conn-1:${devId}`,
      missingSet.has(i)
        ? makeDevice(devId, {
            data: [{ key: "speed", desc: "转速备选", valueType: "number", value: 24, unit: "rpm" }],
          })
        : makeDevice(devId),
    );
  }
  const editor = createHeadlessEditor({
    initialDocument: makeDoc([source, ...targets], bindings),
  });
  const lookupDevice = (connectionId: string, deviceId: string) =>
    devices.get(`${connectionId}:${deviceId}`) ?? null;
  return { editor, devices, lookupDevice, targetIds: targets.map((node) => node.id) };
}

describe("motionAgentBatch core helpers", () => {
  it("creates a custom preset, previews 20 pumps (18 compatible + 2 missing fields), applies only selected compatible pumps with their own inputs, and undoes cleanly", () => {
    const { editor, lookupDevice, targetIds } = makePumpGroup(20, [19, 20]);
    const initialDoc = editor.exportDocument();
    const ctx = () => ({
      document: editor.exportDocument(),
      materials: [pumpMaterial, rectMaterial],
      lookupDevice,
    });

    const savePrepared = prepareMotionPresetSaveForAgent(ctx(), {
      sourceNodeId: "pump-src",
      name: "  冷站水泵转速预设  ",
      kind: "preset",
    });
    expect(savePrepared.ok).toBe(true);
    if (!savePrepared.ok) throw new Error("expected save ok");
    expect(savePrepared.output).toMatchObject({
      sourceNodeId: "pump-src",
      name: "冷站水泵转速预设",
      kind: "preset",
      templateRef: null,
    });
    expect(
      editor.execute(savePrepared.command!, { history: { batchId: "b1", source: "agent" } }).status,
    ).toBe("changed");

    const preview = previewMotionBatchForAgent(ctx(), {
      source: { kind: "library", entryId: savePrepared.output.entryId },
      targetIds,
      mode: "adapt",
      merge: "append",
    });
    expect(preview.ok).toBe(true);
    if (!preview.ok) throw new Error("expected preview ok");
    expect(preview.data.counts).toEqual({ requested: 20, compatible: 18, needsRepair: 2 });
    expect(preview.data.compatibleTargetIds).toEqual(targetIds.slice(0, 18));
    expect(preview.data.needsRepairTargetIds).toEqual(["pump-19", "pump-20"]);
    expect(preview.data.compatible[0]?.adaptedInputs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          slot: "feedback",
          propertyId: "runningStatus",
          device: { connectionId: "conn-1", deviceId: "dev-1" },
          inheritedFromOwner: true,
        }),
        expect.objectContaining({
          slot: "parameter",
          propertyId: "rpm",
          device: { connectionId: "conn-1", deviceId: "dev-1" },
          inheritedFromOwner: true,
        }),
      ]),
    );
    expect(preview.data.needsRepair[0]).toMatchObject({
      targetId: "pump-19",
      issues: [expect.objectContaining({ code: "missing", detail: "rpm" })],
    });
    expect(preview.data.impact).toMatchObject({
      affectedObjectCount: 18,
      documentObjectCount: 21,
      requiresApproval: true,
      approvalReasons: ["at_least_10_objects", "at_least_3_and_quarter_document"],
    });

    // Mixing an incompatible pump into batch apply rejects atomically with honest report
    const beforeFailed = editor.exportDocument();
    const rejected = prepareMotionBatchApplyForAgent(ctx(), {
      source: { kind: "library", entryId: savePrepared.output.entryId },
      targetIds: [...preview.data.compatibleTargetIds, "pump-19"],
      mode: "adapt",
      merge: "append",
    });
    expect(rejected.ok).toBe(false);
    if (rejected.ok) throw new Error("expected rejected");
    expect(rejected.error.code).toBe("motion_batch_incompatible");
    expect(rejected.error.details).toMatchObject({
      completedTargetIds: [],
      compatibleTargetIds: preview.data.compatibleTargetIds,
      incompatibleTargets: [expect.objectContaining({ targetId: "pump-19" })],
    });
    expect(editor.exportDocument()).toEqual(beforeFailed);

    // Apply ONLY the 18 selected compatible pumps
    const applyPrepared = prepareMotionBatchApplyForAgent(ctx(), {
      source: { kind: "library", entryId: savePrepared.output.entryId },
      targetIds: preview.data.compatibleTargetIds,
      mode: "adapt",
      merge: "append",
    });
    expect(applyPrepared.ok).toBe(true);
    if (!applyPrepared.ok) throw new Error("expected apply ok");
    expect(
      editor.execute(applyPrepared.command!, { history: { batchId: "b1", source: "agent" } })
        .status,
    ).toBe("changed");

    const after = editor.exportDocument();
    const rpmSources = collectRequiredBindingSources(after).filter((s) => s.propertyId === "rpm");
    expect(new Set(rpmSources.map((s) => s.deviceId))).toEqual(
      new Set(["dev-src", ...Array.from({ length: 18 }, (_, i) => `dev-${i + 1}`)]),
    );
    expect(after.nodes.find((n) => n.id === "pump-19")?.motion).toBeUndefined();
    expect(after.nodes.find((n) => n.id === "pump-20")?.motion).toBeUndefined();

    // Roundtrip JSON persistence check
    const reparsed = parseEditorDocumentJson(JSON.stringify(after));
    expect(reparsed.ok).toBe(true);

    // Batch undo restores both preset save + 18 pump rules together
    expect(editor.canUndoBatch("b1")).toBe(true);
    expect(editor.undoBatch("b1").status).toBe("changed");
    expect(editor.exportDocument()).toEqual(initialDoc);
  });

  it("handles Q49 four pumps (2 compatible, 1 missing field remappable, 1 missing impeller) and intercepts type/unit/enum mismatches", () => {
    const { editor, devices, lookupDevice } = makePumpGroup(4, [3]);
    const doc = editor.exportDocument();
    // Make pump-4 a rect (missing impeller part)
    doc.nodes.find((n) => n.id === "pump-4")!.type = "rect";
    const h = createHeadlessEditor({
      initialDocument: doc,
    });
    const ctx = () => ({
      document: h.exportDocument(),
      materials: [pumpMaterial, rectMaterial],
      lookupDevice,
    });

    const preview = previewMotionBatchForAgent(ctx(), {
      source: { kind: "node", nodeId: "pump-src" },
      targetIds: ["pump-1", "pump-2", "pump-3", "pump-4"],
    });
    expect(preview.ok).toBe(true);
    if (!preview.ok) throw new Error("expected ok");
    expect(preview.data.source.mode).toBe("adapt");
    expect(preview.data.source.merge).toBe("append");
    expect(preview.data.compatibleTargetIds).toEqual(["pump-1", "pump-2"]);
    expect(preview.data.needsRepair).toEqual([
      expect.objectContaining({
        targetId: "pump-3",
        issues: [expect.objectContaining({ code: "missing", detail: "rpm" })],
      }),
      expect.objectContaining({
        targetId: "pump-4",
        issues: [expect.objectContaining({ code: "part", detail: "impeller-1" })],
      }),
    ]);

    // Remap rpm -> speed fixes pump-3
    const remapPreview = previewMotionBatchForAgent(ctx(), {
      source: { kind: "node", nodeId: "pump-src" },
      targetIds: ["pump-3"],
      fieldMapping: [{ from: "rpm", to: "speed" }],
    });
    expect(remapPreview.ok).toBe(true);
    if (!remapPreview.ok) throw new Error("expected ok");
    expect(remapPreview.data.compatibleTargetIds).toEqual(["pump-3"]);
    expect(remapPreview.data.compatible[0]?.adaptedInputs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          slot: "parameter",
          propertyId: "speed",
          originalPropertyId: "rpm",
          device: { connectionId: "conn-1", deviceId: "dev-3" },
        }),
      ]),
    );

    // Type, unit, and enum meaning mismatches
    devices.set(
      "conn-1:dev-1",
      makeDevice("dev-1", {
        data: [{ key: "rpm", desc: "转速", valueType: "string", value: "30", unit: "rpm" }],
      }),
    );
    devices.set(
      "conn-1:dev-2",
      makeDevice("dev-2", {
        data: [{ key: "rpm", desc: "转速", valueType: "number", value: 30, unit: "Hz" }],
      }),
    );
    devices.set(
      "conn-1:dev-3",
      makeDevice("dev-3", {
        runningStatusEnum: [
          { value: 42, desc: "故障" },
          { value: 17, desc: "停机" },
        ],
      }),
    );
    const mismatchPreview = previewMotionBatchForAgent(ctx(), {
      source: { kind: "node", nodeId: "pump-src" },
      targetIds: ["pump-1", "pump-2", "pump-3"],
    });
    expect(mismatchPreview.ok).toBe(true);
    if (!mismatchPreview.ok) throw new Error("expected ok");
    expect(mismatchPreview.data.needsRepair.map((row) => row.issues[0]?.code)).toEqual([
      "type",
      "unit",
      "enum",
    ]);
  });

  it("preserves Q66 independent external sources and reports connection references", () => {
    const { editor, devices, lookupDevice } = makePumpGroup(2, []);
    devices.set(
      "conn-header:header-1",
      makeDevice("header-1", {
        data: [{ key: "dir", desc: "总管流向", valueType: "number", value: 1, unit: "" }],
      }),
    );
    const doc = editor.exportDocument();
    doc.nodes[0]!.motion!.rotation!.directionInput = {
      device: { connectionId: "conn-header", deviceId: "header-1" },
      propertyId: "dir",
      source: "direct",
      points: "",
    };
    const h = createHeadlessEditor({
      initialDocument: doc,
    });
    const ctx = () => ({
      document: h.exportDocument(),
      materials: [pumpMaterial, rectMaterial],
      lookupDevice,
    });

    const preview = previewMotionBatchForAgent(ctx(), {
      source: { kind: "node", nodeId: "pump-src" },
      targetIds: ["pump-1", "pump-2"],
    });
    expect(preview.ok).toBe(true);
    if (!preview.ok) throw new Error("expected ok");
    expect(preview.data.referenceChanges.externalReferences).toContain(
      "conn-header / header-1 / dir",
    );
    expect(preview.data.referenceChanges.connectionIds).toEqual(["conn-1", "conn-header"]);
    const dirInput = preview.data.compatible[0]?.adaptedInputs.find((i) => i.slot === "direction");
    expect(dirInput).toEqual({
      slot: "direction",
      propertyId: "dir",
      device: { connectionId: "conn-header", deviceId: "header-1" },
      inheritedFromOwner: false,
    });

    const applied = prepareMotionBatchApplyForAgent(ctx(), {
      source: { kind: "node", nodeId: "pump-src" },
      targetIds: ["pump-1", "pump-2"],
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) throw new Error("expected ok");
    expect(h.execute(applied.command!).status).toBe("changed");
    const pump1Rotation = h.exportDocument().nodes.find((n) => n.id === "pump-1")?.motion?.rotation;
    expect(pump1Rotation?.directionInput?.device).toEqual({
      connectionId: "conn-header",
      deviceId: "header-1",
    });
    // Local owner inputs remain adapted to each target's own device (device omitted)
    expect(
      pump1Rotation?.parameter && "device" in pump1Rotation.parameter
        ? pump1Rotation.parameter.device
        : undefined,
    ).toBeUndefined();
  });

  it("tracks Q12 shared template attach, publish sync, skipped conflict, and detach isolation", () => {
    const { editor, devices, lookupDevice } = makePumpGroup(3, []);
    const ctx = () => ({
      document: editor.exportDocument(),
      materials: [pumpMaterial, rectMaterial],
      lookupDevice,
    });

    // Save shared template from pump-src
    const saveTpl = prepareMotionPresetSaveForAgent(ctx(), {
      sourceNodeId: "pump-src",
      name: "共享泵模板",
      kind: "template",
    });
    expect(saveTpl.ok).toBe(true);
    if (!saveTpl.ok) throw new Error("expected ok");
    expect(saveTpl.output.templateRef).toEqual({
      id: saveTpl.output.entryId,
      version: saveTpl.output.version,
    });
    expect(editor.execute(saveTpl.command!).status).toBe("changed");

    // Preview attaching template to pump-1 & pump-2
    const attachPreview = previewMotionBatchForAgent(ctx(), {
      source: { kind: "library", entryId: saveTpl.output.entryId },
      targetIds: ["pump-1", "pump-2"],
    });
    expect(attachPreview.ok).toBe(true);
    if (!attachPreview.ok) throw new Error("expected ok");
    expect(attachPreview.data.referenceChanges.attached).toBe(2);
    expect(attachPreview.data.compatible[0]?.referenceChange).toEqual({
      before: null,
      after: { id: saveTpl.output.entryId, version: saveTpl.output.version },
      change: "attach",
    });

    const attachApply = prepareMotionBatchApplyForAgent(ctx(), {
      source: { kind: "library", entryId: saveTpl.output.entryId },
      targetIds: ["pump-1", "pump-2"],
    });
    expect(attachApply.ok).toBe(true);
    if (!attachApply.ok) throw new Error("expected ok");
    expect(editor.execute(attachApply.command!).status).toBe("changed");

    // Detach pump-2 so it becomes independent
    const detach = prepareMotionPresetApplyForAgent(ctx(), {
      targetId: "pump-2",
      source: { kind: "detach_template" },
    });
    expect(detach.ok).toBe(true);
    if (!detach.ok) throw new Error("expected ok");
    expect(editor.execute(detach.command!).status).toBe("changed");

    // Update pump-src rpm to 45 and publish template
    const updateSrc = prepareMotionRotationSetForAgent(ctx(), {
      targetId: "pump-src",
      operation: "update",
      rule: { rpm: 45 },
    });
    expect(updateSrc.ok).toBe(true);
    if (!updateSrc.ok) throw new Error("expected ok");
    expect(editor.execute(updateSrc.command!).status).toBe("changed");

    const pubPreview = previewMotionBatchForAgent(ctx(), {
      source: {
        kind: "template_publish",
        entryId: saveTpl.output.entryId,
        sourceNodeId: "pump-src",
      },
    });
    expect(pubPreview.ok).toBe(true);
    if (!pubPreview.ok) throw new Error("expected ok");
    expect(pubPreview.data.compatibleTargetIds).toEqual(["pump-src", "pump-1"]);
    expect(pubPreview.data.referenceChanges.updated).toBe(2);

    const pubApply = prepareMotionBatchApplyForAgent(ctx(), {
      source: {
        kind: "template_publish",
        entryId: saveTpl.output.entryId,
        sourceNodeId: "pump-src",
      },
      targetIds: ["pump-src", "pump-1"],
    });
    expect(pubApply.ok).toBe(true);
    if (!pubApply.ok) throw new Error("expected ok");
    expect(editor.execute(pubApply.command!).status).toBe("changed");
    expect(
      editor.exportDocument().nodes.find((n) => n.id === "pump-1")?.motion?.rotation?.rpm,
    ).toBe(45);
    expect(
      editor.exportDocument().nodes.find((n) => n.id === "pump-2")?.motion?.rotation?.rpm,
    ).toBe(15);

    // Now break dev-1 rpm -> publishing with keep_previous marks pump-1 as conflict
    devices.set("conn-1:dev-1", makeDevice("dev-1", { data: [] }));
    const updateSrc2 = prepareMotionRotationSetForAgent(ctx(), {
      targetId: "pump-src",
      operation: "update",
      rule: { rpm: 60 },
    });
    expect(updateSrc2.ok).toBe(true);
    if (!updateSrc2.ok) throw new Error("expected ok");
    expect(editor.execute(updateSrc2.command!).status).toBe("changed");

    const partialPreview = previewMotionBatchForAgent(ctx(), {
      source: {
        kind: "template_publish",
        entryId: saveTpl.output.entryId,
        sourceNodeId: "pump-src",
      },
    });
    expect(partialPreview.ok).toBe(true);
    if (!partialPreview.ok) throw new Error("expected ok");
    expect(partialPreview.data.compatibleTargetIds).toEqual(["pump-src"]);
    expect(partialPreview.data.needsRepairTargetIds).toEqual(["pump-1"]);
    expect(partialPreview.data.needsRepair[0]?.referenceChange.change).toBe(
      "keep_previous_conflict",
    );

    // Without keep_previous, omitting pump-1 is rejected
    const rejectOmitted = prepareMotionBatchApplyForAgent(ctx(), {
      source: {
        kind: "template_publish",
        entryId: saveTpl.output.entryId,
        sourceNodeId: "pump-src",
      },
      targetIds: ["pump-src"],
    });
    expect(rejectOmitted.ok).toBe(false);
    if (!rejectOmitted.ok) {
      expect(rejectOmitted.error.code).toBe("motion_template_subscribers_omitted");
    }

    // With keep_previous, pump-src publishes and pump-1 stays on previous version (conflict)
    const partialApply = prepareMotionBatchApplyForAgent(ctx(), {
      source: {
        kind: "template_publish",
        entryId: saveTpl.output.entryId,
        sourceNodeId: "pump-src",
      },
      targetIds: ["pump-src"],
      skippedSubscribers: "keep_previous",
    });
    expect(partialApply.ok).toBe(true);
    if (!partialApply.ok) throw new Error("expected ok");
    expect(partialApply.output.skippedTargetIds).toEqual(["pump-1"]);
    expect(editor.execute(partialApply.command!).status).toBe("changed");
    expect(motionReferences(editor.exportDocument()).map((r) => r.status)).toEqual([
      "linked",
      "conflict",
    ]);
  });

  it("computes both independent large-change confirmation thresholds in batch preview impact", () => {
    // 100 objects total: 9 targets -> auto, 10 targets -> at_least_10_objects
    const big = makePumpGroup(99, []);
    const bigCtx = {
      document: big.editor.exportDocument(),
      materials: [pumpMaterial, rectMaterial],
      lookupDevice: big.lookupDevice,
    };
    const nine = previewMotionBatchForAgent(bigCtx, {
      source: { kind: "node", nodeId: "pump-src" },
      targetIds: big.targetIds.slice(0, 9),
    });
    expect(nine.ok).toBe(true);
    if (nine.ok) {
      expect(nine.data.impact).toMatchObject({
        affectedObjectCount: 9,
        documentObjectCount: 100,
        requiresApproval: false,
        approvalReasons: [],
      });
    }
    const ten = previewMotionBatchForAgent(bigCtx, {
      source: { kind: "node", nodeId: "pump-src" },
      targetIds: big.targetIds.slice(0, 10),
    });
    expect(ten.ok).toBe(true);
    if (ten.ok) {
      expect(ten.data.impact).toMatchObject({
        affectedObjectCount: 10,
        documentObjectCount: 100,
        requiresApproval: true,
        approvalReasons: ["at_least_10_objects"],
      });
    }

    // 12 objects total: 3 targets = 25% -> at_least_3_and_quarter_document
    const twelve = makePumpGroup(11, []);
    const threeOfTwelve = previewMotionBatchForAgent(
      {
        document: twelve.editor.exportDocument(),
        materials: [pumpMaterial, rectMaterial],
        lookupDevice: twelve.lookupDevice,
      },
      {
        source: { kind: "node", nodeId: "pump-src" },
        targetIds: twelve.targetIds.slice(0, 3),
      },
    );
    expect(threeOfTwelve.ok).toBe(true);
    if (threeOfTwelve.ok) {
      expect(threeOfTwelve.data.impact).toMatchObject({
        affectedObjectCount: 3,
        documentObjectCount: 12,
        documentFraction: 0.25,
        requiresApproval: true,
        approvalReasons: ["at_least_3_and_quarter_document"],
      });
    }

    // 13 objects total: 3 targets < 25% -> auto
    const thirteen = makePumpGroup(12, []);
    const threeOfThirteen = previewMotionBatchForAgent(
      {
        document: thirteen.editor.exportDocument(),
        materials: [pumpMaterial, rectMaterial],
        lookupDevice: thirteen.lookupDevice,
      },
      {
        source: { kind: "node", nodeId: "pump-src" },
        targetIds: thirteen.targetIds.slice(0, 3),
      },
    );
    expect(threeOfThirteen.ok).toBe(true);
    if (threeOfThirteen.ok) {
      expect(threeOfThirteen.data.impact).toMatchObject({
        affectedObjectCount: 3,
        documentObjectCount: 13,
        requiresApproval: false,
        approvalReasons: [],
      });
    }

    // 4 objects total: 2 targets = 50% (< 3 objects) -> auto
    const four = makePumpGroup(3, []);
    const twoOfFour = previewMotionBatchForAgent(
      {
        document: four.editor.exportDocument(),
        materials: [pumpMaterial, rectMaterial],
        lookupDevice: four.lookupDevice,
      },
      {
        source: { kind: "node", nodeId: "pump-src" },
        targetIds: four.targetIds.slice(0, 2),
      },
    );
    expect(twoOfFour.ok).toBe(true);
    if (twoOfFour.ok) {
      expect(twoOfFour.data.impact).toMatchObject({
        affectedObjectCount: 2,
        documentObjectCount: 4,
        documentFraction: 0.5,
        requiresApproval: false,
        approvalReasons: [],
      });
    }
  });

  it("omits ghost bindings in visual mode, scopes external/connection refs accurately for needsRepair targets, and counts omitted template_publish subscribers", () => {
    const { editor, devices, lookupDevice } = makePumpGroup(3, [1, 2]);
    devices.set(
      "conn-header:header-1",
      makeDevice("header-1", {
        data: [{ key: "dir", desc: "总管流向", valueType: "number", value: 1, unit: "" }],
      }),
    );
    const doc = editor.exportDocument();
    doc.nodes[0]!.motion!.rotation!.directionInput = {
      device: { connectionId: "conn-header", deviceId: "header-1" },
      propertyId: "dir",
      source: "direct",
      points: "",
    };
    const h = createHeadlessEditor({ initialDocument: doc });
    const ctx = () => ({
      document: h.exportDocument(),
      materials: [pumpMaterial, rectMaterial],
      lookupDevice,
    });

    // Visual mode: no ghost adaptedInputs or ghost connectionIds
    const visualPreview = previewMotionBatchForAgent(ctx(), {
      source: { kind: "node", nodeId: "pump-src" },
      targetIds: ["pump-1", "pump-2"],
      mode: "visual",
    });
    expect(visualPreview.ok).toBe(true);
    if (!visualPreview.ok) throw new Error("expected ok");
    expect(visualPreview.data.compatible[0]?.adaptedInputs).toEqual([]);
    expect(visualPreview.data.referenceChanges.connectionIds).toEqual([]);
    expect(visualPreview.data.referenceChanges.localFields).toEqual([]);
    expect(visualPreview.data.referenceChanges.externalReferences).toEqual([]);

    // Needs-repair-only targets in adapt mode still preserve connectionIds & externalReferences
    const repairOnly = previewMotionBatchForAgent(ctx(), {
      source: { kind: "node", nodeId: "pump-src" },
      targetIds: ["pump-1", "pump-2"],
      mode: "adapt",
    });
    expect(repairOnly.ok).toBe(true);
    if (!repairOnly.ok) throw new Error("expected ok");
    expect(repairOnly.data.counts).toEqual({ requested: 2, compatible: 0, needsRepair: 2 });
    expect(repairOnly.data.referenceChanges.connectionIds).toEqual(["conn-1", "conn-header"]);
    expect(repairOnly.data.referenceChanges.externalReferences).toContain(
      "conn-header / header-1 / dir",
    );

    // template_publish subset preview counts omitted subscribers in skippedConflict
    const saveTpl = prepareMotionPresetSaveForAgent(ctx(), {
      sourceNodeId: "pump-src",
      name: "子集发布模板",
      kind: "template",
    });
    expect(saveTpl.ok).toBe(true);
    if (!saveTpl.ok) throw new Error("expected ok");
    expect(h.execute(saveTpl.command).status).toBe("changed");
    const attach = prepareMotionBatchApplyForAgent(ctx(), {
      source: { kind: "library", entryId: saveTpl.output.entryId },
      targetIds: ["pump-3"],
    });
    expect(attach.ok).toBe(true);
    if (!attach.ok) throw new Error("expected ok");
    expect(h.execute(attach.command).status).toBe("changed");

    const subsetPreview = previewMotionBatchForAgent(ctx(), {
      source: {
        kind: "template_publish",
        entryId: saveTpl.output.entryId,
        sourceNodeId: "pump-src",
      },
      targetIds: ["pump-src"],
    });
    expect(subsetPreview.ok).toBe(true);
    if (!subsetPreview.ok) throw new Error("expected ok");
    expect(subsetPreview.data.referenceChanges.updated).toBe(1);
    expect(subsetPreview.data.referenceChanges.skippedConflict).toBe(1);
  });
});
