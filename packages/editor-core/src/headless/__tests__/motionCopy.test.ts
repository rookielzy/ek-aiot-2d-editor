// @vitest-environment node
import { expect, it } from "vitest";
import { collectRequiredBindingSources } from "../../runtime/requiredBindingKeys";
import {
  createPasteNodesCommand,
  createSetNodeDeviceBindingCommand,
  motionReferences,
  saveMotionEntry,
  deleteMotionEntry,
  planMotionEntry,
  projectMotionLibraryWorkbench,
  detachMotionTemplate,
  listMotionRules,
  checkMotionPublish,
  createHeadlessEditor,
  planMotionCopy,
  type CopyOptions,
} from "../../headless";
import { device, pipe, playbackDocument } from "../../__tests__/pipePlaybackFixture";

const part = { partId: "impeller", version: "1", pivotX: 50, pivotY: 50, radius: 30 };
const materials = [{ type: "pump", impeller: part }];
function pumps(count: number) {
  const doc = playbackDocument(createHeadlessEditor().exportDocument());
  doc.nodes = Array.from({ length: count + 1 }, (_, i) => ({
    ...device(),
    type: "pump",
    id: i ? "p" + i : "device",
    businessData: { dataBindings: [] },
  }));
  for (const { id } of doc.nodes.slice(1))
    doc.dataSources.bindings[id] = { nodeId: id, connectionId: "station", deviceId: id };
  doc.nodes[0]!.motion = {
    rotation: {
      enabled: true,
      rpm: 10,
      pivotX: 50,
      pivotY: 50,
      direction: "clockwise",
      target: { kind: "impeller", partId: "impeller", version: "1" },
      feedback: { propertyId: "runningStatus", running: 1 },
      parameter: { target: "rpm", source: "direct", followMs: 0, propertyId: "rpm" },
    },
  };
  return createHeadlessEditor({ initialDocument: doc });
}
function lookup(connection: string, deviceId: string) {
  return {
    deviceId,
    runningStatus: 1,
    runningStatusEnum: [],
    data: [
      {
        key: ["p19", "p20", "p3x"].includes(deviceId) ? "speed" : "rpm",
        desc: connection,
        value: 12,
        valueType: "number" as const,
        unit: "rpm",
      },
    ],
  };
}
it("applies only selected compatible pumps atomically and undoes all 18 together", () => {
  const editor = pumps(20),
    before = editor.exportDocument();
  const plan = planMotionCopy(before, "device", materials, lookup);
  const ids = plan.rows.filter((r) => !r.issues.length).map((r) => r.id);
  expect(ids).toHaveLength(18);
  expect(editor.execute(plan.command([...ids, "p19"])).status).toBe("failed");
  expect(editor.exportDocument()).toEqual(before);
  expect(editor.execute(plan.command(ids)).status).toBe("changed");
  const nodes = editor.exportDocument().nodes;
  expect(
    nodes
      .slice(1, 19)
      .every(
        (n) =>
          n.motion?.rotation?.parameter?.source === "direct" && !n.motion.rotation.parameter.device,
      ),
  ).toBe(true);
  expect(nodes[19]?.motion).toBeUndefined();
  const saved = editor.exportDocument();
  const reopened = createHeadlessEditor({ initialDocument: saved });
  const rpm = collectRequiredBindingSources(reopened.exportDocument()).filter(
    (f) => f.propertyId === "rpm",
  );
  expect(new Set(rpm.map((f) => f.deviceId))).toEqual(new Set(["pump", ...ids]));
  editor.undo();
  expect(editor.exportDocument()).toEqual(before);
  editor.redo();
  expect(editor.exportDocument()).toEqual(saved);
  expect(editor.execute(plan.command(["p1"])).status).toBe("failed");
});

it("previews four pumps, remaps fields and separates full references from visual drafts", () => {
  const before = pumps(4).exportDocument();
  before.nodes[4]!.type = "rect";
  before.dataSources.bindings.p3!.deviceId = "p3x";
  const plan = (options: CopyOptions = {}) =>
    planMotionCopy(before, "device", materials, lookup, options);
  expect(plan().rows.map((r) => r.issues)).toEqual([
    [],
    [],
    [{ code: "missing", detail: "rpm" }],
    [{ code: "part", detail: "impeller" }],
  ]);
  const editor = createHeadlessEditor({ initialDocument: before });
  expect(
    editor.execute(plan({ mapping: new Map([["rpm", "speed"]]) }).command(["p3"])).status,
  ).toBe("changed");
  expect(editor.exportDocument().nodes[3]?.motion?.rotation?.parameter).toMatchObject({
    propertyId: "speed",
  });
  editor.undo();
  expect(editor.execute(plan({ mode: "full" }).command(["p1"])).status).toBe("changed");
  expect(editor.exportDocument().nodes[1]?.motion?.rotation?.feedback?.device).toEqual({
    connectionId: "station",
    deviceId: "pump",
  });
  editor.undo();
  expect(editor.execute(plan({ mode: "visual" }).command(["p3"])).status).toBe("changed");
  expect(editor.exportDocument().nodes[3]?.motion?.rotation).toMatchObject({
    enabled: false,
    feedback: {},
  });
});
it("keeps named rules on append, replaces them by name or overwrites all", () => {
  const doc = pumps(1).exportDocument();
  const style = {
    name: "High",
    id: "s",
    propertyId: "rpm",
    priority: 1,
    enabled: true,
    equals: 1,
    fill: "#123456",
  };
  for (const n of doc.nodes) n.type = "rect";
  doc.nodes[0]!.motion = { styles: [style] };
  doc.nodes[1]!.motion = {
    styles: [
      { ...style, fill: "#abcdef" },
      { ...style, name: "Low", id: "l" },
    ],
  };
  for (const [merge, count] of [
    ["append", 3],
    ["replace", 2],
    ["overwrite", 1],
  ] as const) {
    const editor = createHeadlessEditor({ initialDocument: doc });
    const plan = planMotionCopy(editor.exportDocument(), "device", materials, lookup, { merge });
    expect(editor.execute(plan.command(["p1"])).status).toBe("changed");
    expect(editor.exportDocument().nodes[1]?.motion?.styles).toHaveLength(count);
  }
});

it("reports incompatible types, units and enum meanings even for identical field keys", () => {
  const doc = pumps(4).exportDocument();
  const plan = planMotionCopy(doc, "device", materials, (c, d) => {
    const item = lookup(c, d);
    return {
      ...item,
      runningStatusEnum: [{ value: 1, desc: d === "p3" ? "stop" : "run" }],
      data: item.data.map((f) => ({
        ...f,
        unit: d === "p2" ? "Hz" : "rpm",
        valueType: d === "p1" ? "string" : "number",
      })),
    };
  });
  expect(plan.rows.map((r) => r.issues)).toEqual([
    [{ code: "type", detail: "rpm" }],
    [{ code: "unit", detail: "rpm" }],
    [{ code: "enum", detail: "runningStatus" }],
    [],
  ]);
});
it("copies flow without changing path geometry and lists independent references", () => {
  const doc = playbackDocument(createHeadlessEditor().exportDocument());
  doc.nodes.push({
    ...doc.nodes[1]!,
    id: "other",
    geometryData: {
      ...doc.nodes[1]!.geometryData!,
      flowEnabled: false,
      flowBinding: undefined,
      flowSpeedBinding: undefined,
    },
  });
  const editor = createHeadlessEditor({ initialDocument: doc });
  const plan = planMotionCopy(
    editor.exportDocument(),
    "measured",
    materials,
    (c, d) => ({
      ...lookup(c, d),
      data: ["speed", "state"].map((key) => ({ ...lookup(c, d).data[0]!, key })),
    }),
    { merge: "overwrite" },
  );
  expect(plan.external).toContain("station / pump / speed");
  expect(editor.execute(plan.command(["other"])).status).toBe("changed");
  expect(editor.exportDocument().nodes[2]?.geometryData?.flowBinding?.propertyId).toBe("state");
});

it("keeps both valve limit sources and mechanical fields independent on full copy", () => {
  const doc = pumps(1).exportDocument();
  const catalog = (c: string, d: string) => ({
    ...lookup(c, d),
    data: ["open", "closed"].map((key) => ({ ...lookup(c, d).data[0]!, key })),
  });
  for (const type of ["valve", "air_compressor"]) {
    for (const n of doc.nodes) n.type = type;
    doc.nodes[0]!.motion =
      type === "valve"
        ? {
            rotation: {
              enabled: true,
              pivotX: 50,
              pivotY: 50,
              direction: "clockwise",
              rpm: 0,
              target: {
                kind: "valve",
                mode: "limits",
                partId: "handle",
                version: "1",
                closedPropertyId: "closed",
              },
              parameter: {
                source: "linear",
                target: "angle",
                inputStart: 0,
                inputEnd: 100,
                outputStart: 90,
                outputEnd: 0,
                followMs: 0,
                propertyId: "open",
              },
            },
          }
        : {
            mechanical: {
              kind: "compressor",
              enabled: true,
              propertyId: "open",
              loadPropertyId: "closed",
            },
          };
    const editor = createHeadlessEditor({ initialDocument: doc });
    const plan = planMotionCopy(
      editor.exportDocument(),
      "device",
      [{ type, valveHandle: { ...part, partId: "handle" } }],
      catalog,
      { mode: "full" },
    );
    expect(plan.rows[0]?.issues).toEqual([]);
    expect(editor.execute(plan.command(["p1"])).status).toBe("changed");
    const saved = editor.exportDocument();
    delete saved.nodes[0]!.motion;
    const reopened = createHeadlessEditor({ initialDocument: saved });
    reopened.setSelectedNodeIds(["p1"]);
    reopened.copySelectedNodes();
    const foreign = pumps(0).exportDocument();
    foreign.dataSources.connections.station!.baseUrl = "https://other.test";
    const destination = createHeadlessEditor({ initialDocument: foreign });
    const pasted = destination.execute(
      createPasteNodesCommand(reopened.getSnapshot().session.clipboard),
    );
    expect(pasted.status).toBe("changed");
    const after = destination.exportDocument();
    expect(after.nodes[0]).toEqual(foreign.nodes[0]);
    const connection = after.dataSources.bindings[after.nodes[1]!.id]!.connectionId;
    expect(connection).not.toBe("station");
    expect(
      collectRequiredBindingSources(after)
        .filter((f) => ["open", "closed"].includes(f.propertyId))
        .map((f) => f.connectionId),
    ).toEqual([connection, connection]);
    expect(
      collectRequiredBindingSources(reopened.exportDocument())
        .map((f) => [f.deviceId, f.propertyId])
        .sort(),
    ).toEqual([
      ["pump", "closed"],
      ["pump", "open"],
    ]);
  }
});
it("retains different transform kinds on replacement", () => {
  const doc = pumps(1).exportDocument();
  const base = { enabled: true, periodMs: 2000, alternate: true, target: "body" as const };
  doc.nodes[0]!.motion = { transform: { ...base, kind: "turn", degrees: 90 } };
  doc.nodes[1]!.motion = { transform: { ...base, kind: "breathe" } };
  const editor = createHeadlessEditor({ initialDocument: doc });
  const plan = planMotionCopy(editor.exportDocument(), "device", materials, lookup, {
    merge: "replace",
  });
  editor.execute(plan.command(["p1"]));
  expect(editor.exportDocument().nodes[1]?.motion?.transform?.additional?.[0]?.kind).toBe("turn");
});

it("keeps a visual pipe switch pending across reopen even at fixed speed", () => {
  const doc = structuredClone(playbackDocument(createHeadlessEditor().exportDocument()));
  const g = doc.nodes[1]!.geometryData!;
  delete g.flowSpeedBinding;
  g.flowSpeedMode = "fixed";
  doc.nodes.push({ ...doc.nodes[1]!, id: "other" });
  const editor = createHeadlessEditor({ initialDocument: doc });
  const plan = planMotionCopy(editor.exportDocument(), "measured", materials, lookup, {
    mode: "visual",
    merge: "overwrite",
  });
  expect(editor.execute(plan.command(["other"])).status).toBe("changed");
  const saved = createHeadlessEditor({ initialDocument: editor.exportDocument() }).exportDocument();
  expect(listMotionRules(saved).find((r) => r.nodeId === "other")?.status).toBe("pending");
  expect(saved.nodes[2]?.geometryData?.flowBinding).toBeUndefined();
});

function linked() {
  const e = pumps(2);
  for (const kind of ["preset", "template"] as const)
    expect(e.execute(saveMotionEntry("device", kind, kind)).status).toBe("changed");
  const [preset, template] = e.exportDocument().canvas.motion!.library!;
  for (const [id, target] of [
    [template!.id, "p1"],
    [preset!.id, "p2"],
  ] as const)
    expect(
      e.execute(planMotionEntry(e.exportDocument(), id, materials, lookup).command([target]))
        .status,
    ).toBe("changed");
  const doc = structuredClone(e.exportDocument());
  doc.nodes[0]!.motion!.rotation!.rpm = 30;
  return { doc, id: template!.id };
}
it("publishes to linked pumps only, preserving device bindings across reopen and undo", () => {
  const { doc, id } = linked();
  const e = createHeadlessEditor({ initialDocument: doc });
  const publish = () => planMotionEntry(e.exportDocument(), id, materials, lookup, "device");
  expect(publish().rows.map((r) => r.id)).toEqual(["device", "p1"]);
  expect(e.execute(publish().command()).status).toBe("changed");
  const speeds = () => e.exportDocument().nodes.map((n) => n.motion?.rotation?.rpm);
  expect(speeds()).toEqual([30, 30, 10]);
  expect(e.exportDocument().dataSources).toEqual(doc.dataSources);
  e.undo();
  expect(e.exportDocument()).toEqual(doc);
  e.execute(detachMotionTemplate("p1"));
  e.execute(publish().command());
  expect(speeds()).toEqual([30, 10, 10]);
});

it("checks all subscribers and keeps independent feedback sources", () => {
  const { doc, id } = linked();
  const node = doc.nodes[1]!;
  const device = { connectionId: "station", deviceId: "remote" };
  node.motion!.rotation!.feedback!.device = device;
  const e = createHeadlessEditor({ initialDocument: doc });
  const plan = planMotionEntry(doc, id, materials, lookup, "device");
  expect(e.execute(plan.command()).status).toBe("changed");
  expect(e.exportDocument().nodes[1]!.motion!.rotation!.feedback!.device).toEqual(device);
  doc.dataSources.bindings.p1!.deviceId = "p3x";
  const blocked = planMotionEntry(doc, id, materials, lookup, "device");
  expect(blocked.rows[1]!.issues).toContainEqual({ code: "missing", detail: "rpm" });
  const other = createHeadlessEditor({ initialDocument: doc });
  expect(other.execute(blocked.command(["device"])).status).toBe("failed");
  expect(other.exportDocument()).toEqual(doc);
  expect(planMotionEntry(doc, id, [], lookup, "device").rows[1]!.issues).toContainEqual({
    code: "part",
    detail: "impeller",
  });
});

it("keeps pasted instances linked and isolates foreign versions until resolved", () => {
  const { doc, id } = linked();
  const paste = (independent = false) =>
    createPasteNodesCommand({
      nodes: [doc.nodes[0]!],
      dataSources: { ...doc.dataSources, bindings: { device: doc.dataSources.bindings.device! } },
      pasteCount: 0,
      independentMotion: independent,
    });
  const e = createHeadlessEditor({ initialDocument: doc });
  expect(e.execute(paste()).status).toBe("changed");
  expect(motionReferences(e.exportDocument()).map((r) => r.status)).toEqual([
    "linked",
    "linked",
    "linked",
  ]);
  expect(e.execute(paste(true)).status).toBe("changed");
  expect(e.exportDocument().nodes.at(-1)?.motionTemplate).toBeUndefined();
  const foreign = pumps(1).exportDocument();
  foreign.canvas.motion = structuredClone(doc.canvas.motion!);
  foreign.canvas.motion.library = foreign.canvas.motion.library!.map((x) =>
    x.id === id ? { ...x, version: "other" } : x,
  );
  const other = createHeadlessEditor({ initialDocument: foreign });
  other.execute(paste());
  expect(motionReferences(other.exportDocument())[0]?.status).toBe("conflict");
  const missing = other.exportDocument();
  delete missing.canvas.motion;
  expect(
    motionReferences(createHeadlessEditor({ initialDocument: missing }).exportDocument())[0]
      ?.status,
  ).toBe("missing");
});

it("keeps local pivots and cannot publish a filtered preview as a partial update", () => {
  const { doc, id } = linked();
  doc.nodes[1]!.motion!.rotation!.pivotX = 25;
  const e = createHeadlessEditor({ initialDocument: doc });
  const plan = planMotionEntry(doc, id, materials, lookup, "device");
  plan.rows.pop();
  expect(e.execute(plan.command(["device"])).status).toBe("failed");
  expect(e.execute(plan.command()).status).toBe("changed");
  expect(e.exportDocument().nodes[1]!.motion!.rotation!.pivotX).toBe(25);
  e.undo();
  e.redo();
  expect(e.exportDocument().nodes[1]!.motion!.rotation!.rpm).toBe(30);
});

it("publishes pipe settings without replacing the subscriber's flow devices", () => {
  const doc = structuredClone(playbackDocument(createHeadlessEditor().exportDocument()));
  doc.nodes.push({ ...doc.nodes[1]!, id: "other" });
  const e = createHeadlessEditor({ initialDocument: doc });
  e.execute(saveMotionEntry("measured", "Flow", "template"));
  const saved = e.exportDocument();
  const id = saved.canvas.motion!.library![0]!.id;
  const fields = (c: string, d: string) => ({
    ...lookup(c, d),
    data: ["state", "speed"].map((key) => ({ ...lookup(c, d).data[0]!, key })),
  });
  expect(e.execute(planMotionEntry(saved, id, materials, fields).command(["other"])).status).toBe(
    "changed",
  );
  const copy = structuredClone(e.exportDocument());
  const g = copy.nodes[2]!.geometryData!;
  g.flowBinding!.deviceId = "otherState";
  g.flowSpeedBinding!.deviceId = "otherSpeed";
  const editor = createHeadlessEditor({ initialDocument: copy });
  expect(
    editor.execute(planMotionEntry(copy, id, materials, fields, "measured").command()).status,
  ).toBe("changed");
  expect(editor.exportDocument().nodes[2]!.geometryData).toEqual(g);
});

it("retains the independent style source of a pasted template instance", () => {
  const doc = pumps(0).exportDocument();
  doc.nodes[0]!.type = "rect";
  doc.nodes[0]!.motion = {
    styles: [
      {
        id: "s",
        name: "High",
        propertyId: "rpm",
        priority: 1,
        enabled: true,
        equals: 1,
        fill: "#123456",
      },
    ],
  };
  const e = createHeadlessEditor({ initialDocument: doc });
  e.execute(saveMotionEntry("device", "High", "template"));
  const saved = e.exportDocument();
  expect(
    e.execute(
      createPasteNodesCommand({
        nodes: saved.nodes,
        dataSources: saved.dataSources,
        pasteCount: 0,
      }),
    ).status,
  ).toBe("changed");
  const copy = structuredClone(e.exportDocument());
  const device = { connectionId: "station", deviceId: "other" };
  copy.nodes[1]!.motion!.styles![0]!.device = device;
  const editor = createHeadlessEditor({ initialDocument: copy });
  const id = copy.canvas.motion!.library![0]!.id;
  expect(
    editor.execute(planMotionEntry(copy, id, materials, lookup, "device").command()).status,
  ).toBe("changed");
  expect(editor.exportDocument().nodes[1]!.motion!.styles![0]!.device).toEqual(device);
});

it("only leaves skipped references on the old version with explicit consent", () => {
  const { doc, id } = linked();
  doc.dataSources.bindings.p1!.deviceId = "p3x";
  const e = createHeadlessEditor({ initialDocument: doc });
  const plan = planMotionEntry(doc, id, materials, lookup, "device");
  expect(e.execute(plan.command(["device"], "keepPrevious")).status).toBe("changed");
  expect(motionReferences(e.exportDocument()).map((x) => x.status)).toEqual(["linked", "conflict"]);
  expect(e.exportDocument().nodes[1]).toEqual(doc.nodes[1]);
  e.undo();
  expect(e.exportDocument()).toEqual(doc);
});

it("rebinds the selected copies together and undoes the whole change", () => {
  const editor = pumps(0);
  editor.setSelectedNodeIds(["device"]);
  editor.copySelectedNodes();
  editor.pasteClipboard();
  editor.pasteClipboard();
  const before = editor.exportDocument();
  const [first, second] = before.nodes.slice(1).map((n) => n.id);
  expect(
    editor.execute(
      createSetNodeDeviceBindingCommand({
        nodeId: first!,
        additionalNodeIds: [second!],
        connectionId: "station",
        deviceId: "new",
      }),
    ).status,
  ).toBe("changed");
  const after = editor.exportDocument();
  expect(after.nodes.map((n) => after.dataSources.bindings[n.id]?.deviceId)).toEqual([
    "pump",
    "new",
    "new",
  ]);
  editor.undo();
  expect(editor.exportDocument()).toEqual(before);
});

it("keeps missing parts and fields exportable and rechecks after repair", () => {
  const doc = pumps(0).exportDocument();
  const result = checkMotionPublish(doc, {
    materials: [],
    lookup: () => ({ ...lookup("station", "pump"), data: [] }),
  });
  expect(result.canPublish).toBe(false);
  expect(result.issues.map((i) => i.code)).toEqual(expect.arrayContaining(["target", "binding"]));
  expect(checkMotionPublish(doc, { materials, lookup }).canPublish).toBe(true);
});

it("blocks unsafe calculations and changed units even under default policy", () => {
  const doc = pumps(0).exportDocument();
  const rotation = doc.nodes[0]!.motion!.rotation!;
  const calculation = { expression: "A/0", unit: "rpm", inputs: [] };
  delete rotation.feedback;
  rotation.conditions = {
    device: { connectionId: "station", deviceId: "pump" },
    propertyId: "rpm",
    type: "number",
    op: "gt",
    values: [0],
    calculation,
  };
  expect(checkMotionPublish(doc).issues[0]).toMatchObject({
    code: "calculation",
    nodeId: "device",
  });
  calculation.expression = "A";
  expect(
    checkMotionPublish(doc, {
      materials,
      lookup: (c, d) => ({
        ...lookup(c, d),
        data: lookup(c, d).data.map((f) => ({ ...f, unit: "bar" })),
      }),
    }).issues,
  ).toContainEqual(expect.objectContaining({ code: "unit" }));
});

it("reports canvas-wide risks and lets hosts block warnings", () => {
  const doc = pumps(1).exportDocument();
  for (const n of doc.nodes)
    n.motion = {
      emphasis: { kind: "blink", mode: "visibility", frequency: 1, count: 2, color: "#ffaa00" },
    };
  const m = doc.nodes[0]!.motion!;
  doc.nodes[0]!.type = "rect";
  doc.canvas.motion = { purpose: "process" };
  m.rotation = { enabled: true, rpm: 10, pivotX: 50, pivotY: 50, direction: "clockwise" };
  m.styles = ["a", "b"].map((id, priority) => ({
    id,
    name: id,
    priority,
    enabled: true,
    propertyId: "rpm",
    equals: 10,
    fill: "#111111",
    fallback: { expired: "hold" },
  }));
  const options = { materials, lookup, activeRuleBudget: 1 };
  const report = checkMotionPublish(doc, options);
  expect(
    report.issues.map((i) => i.code),
    JSON.stringify(report.issues),
  ).toEqual(
    expect.arrayContaining([
      "flash",
      "performance",
      "illustration",
      "staticAlternative",
      "fallback",
      "conflict",
    ]),
  );
  expect(report.canPublish).toBe(true);
  expect(checkMotionPublish(doc, { ...options, blockWarnings: true }).canPublish).toBe(false);
});

it("flags legacy flow and locates the overridden transform by rule key", () => {
  const doc = playbackDocument(createHeadlessEditor().exportDocument());
  doc.nodes[1] = pipe("legacy");
  const turn = {
    enabled: true,
    kind: "turn",
    target: "body",
    periodMs: 2000,
    alternate: true,
    degrees: 30,
    composition: "replace",
    priority: 10,
  } as const;
  doc.nodes[0]!.motion = { transform: { ...turn, additional: [{ ...turn, priority: 20 }] } };
  const { issues } = checkMotionPublish(doc);
  expect(issues).toContainEqual(
    expect.objectContaining({ nodeId: "legacy", code: "illustration" }),
  );
  expect(issues.filter((i) => i.code === "conflict").map((i) => i.ruleKey)).toEqual([
    listMotionRules(doc)[0]!.key,
  ]);
});

import { createAdoptMaterialCommand, createSetRotationRuleCommand } from "../../index";
import { fanImages } from "../../__tests__/bitmapFixture";
it("H: keeps template synchronization independent of a single pump upgrade and rollback", () => {
  const { doc, id } = linked();
  const editor = createHeadlessEditor({ initialDocument: doc });
  const pump = { ...fanImages[0]!, type: "pump", impeller: part };
  const next = {
    ...pump,
    type: "@release/pump/2",
    impeller: { ...part, version: "2", pivotX: 45 },
  };
  const catalog = [next, pump];
  editor.execute(planMotionEntry(doc, id, catalog, lookup, "device").command());
  const before = editor.exportDocument();
  expect(before.nodes.map((n) => n.motion?.rotation?.rpm)).toEqual([30, 30, 10]);
  editor.execute(createAdoptMaterialCommand(before.nodes[0]!, catalog, next.type));
  const upgraded = editor.exportDocument().nodes[0]!;
  expect(upgraded.motion?.rotation).toMatchObject({ pivotX: 45, target: { version: "2" } });
  editor.execute(
    createSetRotationRuleCommand("device", { ...upgraded.motion!.rotation!, pivotX: 29 }),
  );
  const saved = editor.exportDocument();
  expect(saved.nodes[0]?.motionTemplate).toEqual(before.nodes[0]?.motionTemplate);
  expect(saved.nodes.slice(1)).toEqual(before.nodes.slice(1));
  const reopened = createHeadlessEditor({ initialDocument: saved });
  reopened.setMaterials([pump, next]);
  reopened.execute(createAdoptMaterialCommand(saved.nodes[0]!, [pump, next], "pump"));
  const restored = reopened.exportDocument();
  expect(restored.nodes[0]).toMatchObject({
    type: "pump",
    motion: { rotation: { pivotX: 29, target: { version: "1" } } },
  });
  expect(restored.nodes.slice(1)).toEqual(before.nodes.slice(1));
  const republish = planMotionEntry(saved, id, catalog, lookup, "device");
  expect(republish.rows.flatMap((row) => row.issues)).toEqual([]);
  expect(editor.execute(republish.command()).status).toBe("changed");
  expect(editor.exportDocument().nodes.map((n) => n.motion?.rotation?.target)).toEqual(
    saved.nodes.map((n) => n.motion?.rotation?.target),
  );
});

it("lists external travel sources and strips their identity on visual copy", () => {
  const doc = pumps(1).exportDocument();
  doc.nodes[0]!.motion = {
    travel: {
      mode: "measured",
      device: { connectionId: "station", deviceId: "pump" },
      propertyId: "rpm",
      max: 100,
      enabled: true,
      pathId: "route",
      follow: true,
      offset: 0,
      end: 100,
    },
  };
  const editor = createHeadlessEditor({ initialDocument: doc });
  expect(planMotionCopy(doc, "device", materials, lookup).external).toContain(
    "station / pump / rpm",
  );
  const plan = planMotionCopy(doc, "device", materials, lookup, { mode: "visual" });
  expect(editor.execute(plan.command(["p1"])).status).toBe("changed");
  const rule = editor.exportDocument().nodes[1]?.motion?.travel;
  expect(rule).toMatchObject({ mode: "measured", pathId: "route", enabled: false, propertyId: "" });
  expect(rule).not.toHaveProperty("device");
});

it("deletes a library entry with full undo support and projects library workbench sections", () => {
  const { doc, id } = linked();
  const editor = createHeadlessEditor({ initialDocument: doc });

  const initialProjection = projectMotionLibraryWorkbench(editor.exportDocument());
  expect(initialProjection.templates).toHaveLength(1);
  expect(initialProjection.presets).toHaveLength(1);
  expect(initialProjection.templates[0]).toMatchObject({
    totalRefCount: 2,
    hasConflict: false,
    publishCandidateNodeIds: ["device", "p1"],
  });
  expect(initialProjection.orphanRefs).toHaveLength(0);
  expect(initialProjection.issueCount).toBe(0);

  // Deleting the template leaves subscribers intact and flags them as orphan missing refs
  expect(editor.execute(deleteMotionEntry(id)).status).toBe("changed");
  const afterDelete = projectMotionLibraryWorkbench(editor.exportDocument());
  expect(afterDelete.templates).toHaveLength(0);
  expect(afterDelete.presets).toHaveLength(1);
  expect(afterDelete.orphanRefs).toHaveLength(2);
  expect(afterDelete.orphanRefs.every((ref) => ref.status === "missing")).toBe(true);
  expect(afterDelete.issueCount).toBe(2);

  // Deleting the last remaining preset removes canvas.motion.library cleanly
  const presetId = afterDelete.presets[0]!.entry.id;
  expect(editor.execute(deleteMotionEntry(presetId)).status).toBe("changed");
  expect(editor.exportDocument().canvas.motion?.library).toBeUndefined();

  // Undo restores both library entries and linked references
  expect(editor.undo().status).toBe("changed");
  expect(editor.undo().status).toBe("changed");
  const restored = projectMotionLibraryWorkbench(editor.exportDocument());
  expect(restored.templates).toHaveLength(1);
  expect(restored.presets).toHaveLength(1);
  expect(restored.orphanRefs).toHaveLength(0);
  expect(restored.issueCount).toBe(0);

  // Deleting a non-existent entry is a safe no-op
  expect(editor.execute(deleteMotionEntry("non-existent-id")).status).toBe("no-op");
});
