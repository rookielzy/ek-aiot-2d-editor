import type { EditorDocument, MaterialItem, NodeInstance } from "@ek-aiot/2d-editor-core";
import { describe, expect, it } from "vitest";

import {
  choosePlanningContextPolicy,
  createCanvasPlanningProjection,
  type SafeDataPointCatalog,
} from "../../index";

function node(id: string, type: string, x: number): NodeInstance {
  return {
    id,
    type,
    name: `Node ${id}`,
    ports: [
      {
        id: "port",
        direction: "bidirectional",
        medium: "water",
        role: "generic",
        anchor: { x: 1, y: 0.5 },
      },
    ],
    visual: {
      x,
      y: 20,
      width: 40,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#secret-color",
      stroke: "#000000",
      strokeWidth: 1,
    },
    businessData: {
      deviceInfo: { isBound: true, deviceId: `secret-device-${id}`, deviceName: "Customer asset" },
      dataBindings: [
        {
          id: `binding-${id}`,
          status: "resolved",
          propertyId: "temperature",
          propertyName: "Temperature",
          relativeVisual: {
            x: 0,
            y: 0,
            fontSize: 12,
            fill: "#000000",
            fontFamily: "Arial",
            align: "left",
            visible: true,
          },
          format: { unit: "C", precision: 1 },
        },
      ],
    },
  };
}

function documentFixture(): EditorDocument {
  const source = node("a", "pump", 20);
  const target = node("b", "valve", 140);
  const isolated = node("c", "sensor", 260);
  const pipe = node("pipe-a-b", "pipe_path", 60);
  pipe.connectionData = {
    source: { nodeId: "a", portId: "port" },
    target: { nodeId: "b", portId: "port" },
  };
  pipe.geometryData = {
    kind: "pipe_path",
    points: [
      { x: 0, y: 0 },
      { x: 80, y: 0 },
    ],
    cornerRadius: 0,
    dashed: false,
    arrowStart: false,
    arrowEnd: false,
  };
  return {
    schemaVersion: 2,
    canvas: {
      sizeMode: "fixed",
      fixedSize: { width: 400, height: 200 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 20,
        color: "#dddddd",
        opacity: 0.4,
        strokeWidth: 1,
      },
    },
    nodes: [isolated, pipe, target, source],
    runtimeDatasets: [
      {
        id: "dataset-secret",
        name: "Private source",
        enabled: true,
        request: {
          method: "GET",
          url: "https://customer.internal/api?token=secret",
          query: [],
          headers: [{ id: "auth", key: "Authorization", value: "Bearer secret", enabled: true }],
          includeRequiredKeys: false,
          requiredKeysParamName: "keys",
          intervalMs: 1000,
          timeoutMs: 1000,
        },
        mapping: { mode: "v1" },
      },
    ],
  };
}

function materials(): MaterialItem[] {
  return ["pump", "valve", "sensor"].map((type) => ({
    type,
    name: type.toUpperCase(),
    category: type === "sensor" ? "sensor" : "hvac",
    thumbnail: `data:image/svg+xml,secret-${type}`,
    ports: [
      {
        id: "port",
        direction: "bidirectional",
        medium: "water",
        role: "generic",
        anchor: { x: 1, y: 0.5 },
      },
    ],
    defaultVisual: { width: 40, height: 40, renderType: "svg", src: `/secret/${type}.svg` },
  }));
}

const safeCatalog: SafeDataPointCatalog = {
  revision: "points-1",
  entries: [
    {
      id: "point-a-temp",
      nodeId: "a",
      propertyId: "temperature",
      displayName: "Supply temperature",
      dataType: "number",
      deviceSemantic: "pump",
    },
    {
      id: "point-c-temp",
      nodeId: "c",
      propertyId: "temperature",
      displayName: "Room temperature",
      dataType: "number",
      deviceSemantic: "sensor",
    },
  ],
};

describe("CanvasPlanningProjection", () => {
  it("projects only allowlisted planning fields", () => {
    const projection = createCanvasPlanningProjection({
      document: documentFixture(),
      documentRevision: 7,
      materials: materials(),
      materialCatalogRevision: "materials-1",
      selection: ["a"],
      safeDataPointCatalog: safeCatalog,
      policy: { mode: "full" },
    });

    expect(projection.nodes.map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(projection.connections).toEqual([
      {
        pipeId: "pipe-a-b",
        source: { nodeId: "a", portId: "port" },
        target: { nodeId: "b", portId: "port" },
      },
    ]);
    expect(projection.materials.map((material) => material.type)).toEqual([
      "pump",
      "sensor",
      "valve",
    ]);
    expect(projection.safeDataPoints).toHaveLength(2);

    const serialized = JSON.stringify(projection);
    expect(serialized).not.toContain("customer.internal");
    expect(serialized).not.toContain("Authorization");
    expect(serialized).not.toContain("secret-device");
    expect(serialized).not.toContain("Customer asset");
    expect(serialized).not.toContain("data:image");
    expect(serialized).not.toContain("/secret/");
    expect(serialized).not.toContain("#secret-color");
    expect(serialized).not.toContain("runtimeDatasets");
  });

  it("builds a deterministic relevant topology closure", () => {
    const input = {
      document: documentFixture(),
      documentRevision: 7,
      materials: materials(),
      materialCatalogRevision: "materials-1",
      selection: ["c", "a"],
      safeDataPointCatalog: safeCatalog,
      policy: { mode: "relevant" as const, seedNodeIds: ["a"], maxNodes: 2 },
    };

    const first = createCanvasPlanningProjection(input);
    const second = createCanvasPlanningProjection(input);

    expect(first).toEqual(second);
    expect(first.context).toEqual({ mode: "relevant", truncated: true, seedNodeIds: ["a"] });
    expect(first.nodes.map((item) => item.id)).toEqual(["a", "b"]);
    expect(first.materials.map((material) => material.type)).toEqual(["pump", "valve"]);
    expect(first.selection).toEqual(["a"]);
    expect(first.safeDataPoints.map((entry) => entry.id)).toEqual(["point-a-temp"]);
  });

  it("reserves the larger of 8192 tokens or 25 percent for output", () => {
    expect(
      choosePlanningContextPolicy({ contextWindowTokens: 32_768, fullProjectionTokens: 20_000 }),
    ).toEqual({ mode: "full", availableInputTokens: 24_576 });
    expect(
      choosePlanningContextPolicy({ contextWindowTokens: 32_768, fullProjectionTokens: 25_000 }),
    ).toEqual({ mode: "relevant", availableInputTokens: 24_576 });
  });
});
