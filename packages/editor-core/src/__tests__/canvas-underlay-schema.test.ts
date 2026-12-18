import { describe, expect, it } from "vitest";

import {
  CanvasUnderlayKind,
  EditorSchemaVersion,
  createHeadlessEditor,
  parseEditorDocumentJson,
  validateEditorDocument,
  type CanvasUnderlay,
} from "../index";

const underlay: CanvasUnderlay = {
  kind: CanvasUnderlayKind.PDF,
  src: "asset://floor-1.pdf",
  page: 2,
  pageSize: { width: 1190.55, height: 841.89 },
  width: 1587,
  height: 1123,
  opacity: 0.6,
  visible: false,
  fileName: "floor-1.pdf",
};

function buildDocumentJson(schemaVersion: number): Record<string, unknown> {
  const document: Record<string, unknown> = {
    schemaVersion,
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 1280, height: 720 },
      backgroundColor: "#ffffff",
      grid: { enabled: true, size: 24, color: "#e2e8f0", opacity: 1, strokeWidth: 1 },
    },
    nodes: [],
  };
  if (schemaVersion >= 2) document.topologicalConnections = [];
  return document;
}

function withUnderlay(value: unknown): Record<string, unknown> {
  const document = buildDocumentJson(EditorSchemaVersion);
  (document.canvas as Record<string, unknown>).underlay = value;
  return document;
}

describe("canvas underlay migration", () => {
  it.each([1, 2])("migrates a v%i document to v6 without an underlay", (version) => {
    const legacy = buildDocumentJson(version);
    (legacy.canvas as Record<string, unknown>).underlay = underlay;

    const result = parseEditorDocumentJson(JSON.stringify(legacy));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.schemaVersion).toBe(6);
    expect(result.value.canvas).not.toHaveProperty("underlay");
    expect(result.value.dataSources).toEqual({ connections: {}, bindings: {} });
    expect(parseEditorDocumentJson(JSON.stringify(result.value))).toEqual(result);
  });

  it("preserves v3 canvas underlay while migrating to v6", () => {
    const v3 = buildDocumentJson(3);
    (v3.canvas as Record<string, unknown>).underlay = underlay;
    v3.runtimeDatasets = [{ id: "legacy-ignored" }];

    const result = parseEditorDocumentJson(JSON.stringify(v3));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.schemaVersion).toBe(6);
    expect(result.value.canvas.underlay).toEqual(underlay);
    expect(result.value.dataSources).toEqual({ connections: {}, bindings: {} });
    expect(result.value).not.toHaveProperty("runtimeDatasets");
    expect(parseEditorDocumentJson(JSON.stringify(result.value))).toEqual(result);
  });

  it("preserves v2 connection ports and topological connections when migrating to v6", () => {
    const legacy = buildDocumentJson(2);
    legacy.nodes = [
      {
        id: "pump",
        type: "rect",
        name: "Pump",
        connectionPorts: [
          {
            id: "out",
            name: "Outlet",
            role: "outlet",
            category: "process-piping",
            position: { x: 1, y: 0.5 },
            outward: { x: 1, y: 0 },
          },
        ],
        visual: {
          x: 0,
          y: 0,
          width: 100,
          height: 80,
          rotation: 0,
          zIndex: 0,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#ffffff",
          stroke: "#000000",
          strokeWidth: 1,
        },
        businessData: { dataBindings: [] },
      },
      {
        id: "tank",
        type: "rect",
        name: "Tank",
        connectionPorts: [
          {
            id: "in",
            name: "Inlet",
            role: "inlet",
            category: "process-piping",
            position: { x: 0, y: 0.5 },
            outward: { x: -1, y: 0 },
          },
        ],
        visual: {
          x: 300,
          y: 0,
          width: 100,
          height: 80,
          rotation: 0,
          zIndex: 1,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#ffffff",
          stroke: "#000000",
          strokeWidth: 1,
        },
        businessData: { dataBindings: [] },
      },
      {
        id: "route-1",
        type: "connection_route",
        name: "Route",
        visual: {
          x: 100,
          y: 40,
          width: 200,
          height: 2,
          rotation: 0,
          zIndex: 2,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#000000",
          stroke: "#000000",
          strokeWidth: 2,
        },
        geometryData: {
          kind: "connection_route",
          connectionId: "conn-1",
          mode: "orthogonal",
          waypoints: [],
          points: [
            { x: 0, y: 0 },
            { x: 200, y: 0 },
          ],
          clearance: 8,
          leadLength: 16,
        },
        businessData: { dataBindings: [] },
      },
    ];
    legacy.topologicalConnections = [
      {
        id: "conn-1",
        source: { nodeId: "pump", portId: "out" },
        target: { nodeId: "tank", portId: "in" },
        routeNodeId: "route-1",
      },
    ];

    const result = parseEditorDocumentJson(JSON.stringify(legacy));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.schemaVersion).toBe(6);
    expect(result.value.topologicalConnections).toEqual(legacy.topologicalConnections);
    expect(result.value.nodes[0]?.connectionPorts).toHaveLength(1);
    expect(result.value.canvas).not.toHaveProperty("underlay");
    expect(parseEditorDocumentJson(JSON.stringify(result.value))).toEqual(result);
  });

  it("preserves opaque src verbatim and omits fileName when absent", () => {
    const rawWithoutFileName = {
      kind: "pdf",
      src: "  asset://floor 1.pdf  ",
      page: 1,
      pageSize: { width: 595.28, height: 841.89 },
      width: 794,
      height: 1123,
      opacity: 1,
      visible: true,
    };

    const result = parseEditorDocumentJson(JSON.stringify(withUnderlay(rawWithoutFileName)));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.canvas.underlay).toEqual(rawWithoutFileName);
    expect(result.value.canvas.underlay).not.toHaveProperty("fileName");
  });

  it.each([0, 7])("rejects unsupported schemaVersion %i", (version) => {
    const result = validateEditorDocument(buildDocumentJson(version));
    expect(result).toMatchObject({
      ok: false,
      error: { path: "schemaVersion", category: "unsupported-schema" },
    });
  });

  it("round-trips a v3 underlay unchanged through import and export", () => {
    const imported = parseEditorDocumentJson(JSON.stringify(withUnderlay(underlay)));
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.value.canvas.underlay).toEqual(underlay);

    const exported = createHeadlessEditor({ initialDocument: imported.value }).exportDocument();
    expect(exported.canvas.underlay).toEqual(underlay);
    expect(parseEditorDocumentJson(JSON.stringify(exported))).toEqual({
      ok: true,
      value: exported,
    });
  });

  it.each([
    ["not an object", "pdf", "canvas.underlay", "invalid-type"],
    ["unknown kind", { ...underlay, kind: "svg" }, "canvas.underlay.kind", "invalid-value"],
    ["empty src", { ...underlay, src: "" }, "canvas.underlay.src", "out-of-range"],
    ["blank src", { ...underlay, src: "   " }, "canvas.underlay.src", "out-of-range"],
    ["page 0", { ...underlay, page: 0 }, "canvas.underlay.page", "out-of-range"],
    ["fractional page", { ...underlay, page: 1.5 }, "canvas.underlay.page", "invalid-type"],
    [
      "zero page width",
      { ...underlay, pageSize: { width: 0, height: 10 } },
      "canvas.underlay.pageSize.width",
      "out-of-range",
    ],
    [
      "missing page height",
      { ...underlay, pageSize: { width: 10 } },
      "canvas.underlay.pageSize.height",
      "missing-field",
    ],
    ["width 0", { ...underlay, width: 0 }, "canvas.underlay.width", "out-of-range"],
    ["height 16385", { ...underlay, height: 16385 }, "canvas.underlay.height", "out-of-range"],
    ["fractional width", { ...underlay, width: 10.5 }, "canvas.underlay.width", "invalid-type"],
    ["opacity above 1", { ...underlay, opacity: 1.01 }, "canvas.underlay.opacity", "out-of-range"],
    ["negative opacity", { ...underlay, opacity: -0.1 }, "canvas.underlay.opacity", "out-of-range"],
    ["string visible", { ...underlay, visible: "yes" }, "canvas.underlay.visible", "invalid-type"],
    ["numeric fileName", { ...underlay, fileName: 3 }, "canvas.underlay.fileName", "invalid-type"],
  ])("rejects an underlay with %s at its path", (_label, value, path, category) => {
    const result = validateEditorDocument(withUnderlay(value));

    expect(result).toMatchObject({ ok: false, error: { path, category } });
    const parsed = parseEditorDocumentJson(JSON.stringify(withUnderlay(value)));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toContain(path);
  });

  it.each([
    ["page 1, minimum size and transparent", { page: 1, width: 1, height: 1, opacity: 0 }],
    ["maximum size and opaque", { width: 16384, height: 16384, opacity: 1 }],
  ])("accepts an underlay at the boundary: %s", (_label, patch) => {
    expect(validateEditorDocument(withUnderlay({ ...underlay, ...patch })).ok).toBe(true);
  });
});
