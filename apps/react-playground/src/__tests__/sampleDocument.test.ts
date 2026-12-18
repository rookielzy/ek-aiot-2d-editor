import {
  EditorSchemaVersion,
  collectRequiredBindingKeys,
  parseEditorDocumentJson,
} from "@ek-aiot/2d-editor-core";
import { describe, expect, it } from "vitest";

import { createDemoMaterials } from "../demoMaterials";
import {
  RUNTIME_BINDING_KEYS,
  createRuntimeBindingValues,
  createSampleDocument,
} from "../sampleDocument";

describe("react playground sample document", () => {
  it("creates a serializable schema v5 document with representative nodes", () => {
    const doc = createSampleDocument();

    expect(doc.schemaVersion).toBe(EditorSchemaVersion);
    expect(doc.topologicalConnections).toEqual([]);
    expect(Object.keys(doc.dataSources.connections)).toEqual(["local-iot-mock"]);
    expect(Object.keys(doc.dataSources.bindings).sort()).toEqual(["chiller", "pump"]);
    const connection = doc.dataSources.connections["local-iot-mock"]!;
    expect(connection.baseUrl).toBe(window.location.origin + "/local-api");
    expect(connection.deviceEndpoints?.deviceList?.path).toBe("/api/devices");
    expect(connection.deviceEndpoints?.deviceRealtime?.path).toBe("/api/devices/realtime");
    expect(doc.nodes.find((node) => node.type === "pipe_path")?.geometryData).toMatchObject({
      flowBinding: { connectionId: connection.id, deviceId: "pump-1", propertyId: "runningStatus" },
      flowActiveValues: [42],
      flowReverseValues: [17],
      flowSpeedBinding: {
        connectionId: connection.id,
        deviceId: "pump-1",
        propertyId: "temperature",
      },
    });
    expect(parseEditorDocumentJson(JSON.stringify(doc))).toMatchObject({ ok: true, value: doc });
    expect(doc.nodes.length).toBeGreaterThanOrEqual(4);
    expect(doc.nodes.map((node) => node.type)).toEqual(
      expect.arrayContaining(["chiller", "text_multi", "pipe_path", "react_pump"]),
    );

    for (const node of doc.nodes) {
      expect(node.visual).toEqual(
        expect.objectContaining({
          x: expect.any(Number),
          y: expect.any(Number),
          width: expect.any(Number),
          height: expect.any(Number),
          zIndex: expect.any(Number),
        }),
      );
      expect(Array.isArray(node.businessData.dataBindings)).toBe(true);
    }

    expect(JSON.parse(JSON.stringify(doc))).toEqual(doc);
  });

  it("provides runtime values for every binding key referenced by the sample", () => {
    const doc = createSampleDocument();
    const requiredKeys = collectRequiredBindingKeys(doc);
    const values = createRuntimeBindingValues();

    expect(requiredKeys.sort()).toEqual([...RUNTIME_BINDING_KEYS].sort());
    for (const key of requiredKeys) {
      expect(values).toHaveProperty(key);
    }
  });

  it("includes host materials that keep replace strategy usable", () => {
    const materials = createDemoMaterials("host-hvac");

    expect(materials.length).toBeGreaterThanOrEqual(2);
    expect(materials.map((material) => material.type)).toEqual(
      expect.arrayContaining(["react_pump", "react_sensor"]),
    );

    for (const material of materials) {
      expect(material).toEqual(
        expect.objectContaining({
          type: expect.any(String),
          name: expect.any(String),
          category: expect.any(String),
          thumbnail: expect.stringMatching(/^data:image\/svg\+xml/),
        }),
      );
      expect(material.defaultVisual.width).toBeGreaterThan(0);
      expect(material.defaultVisual.height).toBeGreaterThan(0);
      expect(material.defaultVisual.src).toMatch(/^data:image\/svg\+xml/);
    }
  });

  it("does not generate blob URLs or non-serializable sample values", () => {
    const doc = createSampleDocument();
    const materials = createDemoMaterials("host-hvac");
    const serialized = JSON.stringify({ doc, materials });

    expect(serialized).not.toContain("blob:");
    expect(JSON.parse(serialized)).toEqual({ doc, materials });
  });
});
