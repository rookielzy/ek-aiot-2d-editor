import { describe, expect, it } from "vitest";

import { EditorSchemaVersion, parseEditorDocumentJson } from "@ek-aiot/2d-editor";

import {
  PROCESS_TOPOLOGY_MATERIALS,
  TOPOLOGY_FIXTURE_OPTIONS,
  createTopologyFixtureDocument,
} from "../topologyFixtures";

describe("playground process topology fixtures", () => {
  it("provides inlet, outlet, bidirectional and explicit tee ports", () => {
    const ports = PROCESS_TOPOLOGY_MATERIALS.flatMap((material) =>
      (material.connectionPorts ?? []).map((port) => ({ material: material.type, ...port })),
    );

    expect(ports.some((port) => port.role === "inlet")).toBe(true);
    expect(ports.some((port) => port.role === "outlet")).toBe(true);
    expect(ports.some((port) => port.role === "bidirectional")).toBe(true);
    expect(ports.filter((port) => port.material === "process_tee").map((port) => port.id)).toEqual([
      "inlet",
      "outlet-a",
      "outlet-b",
    ]);
    expect(new Set(ports.map((port) => port.category))).toEqual(new Set(["process-piping"]));
  });

  it("builds every manual acceptance scenario as a detached document", () => {
    expect(TOPOLOGY_FIXTURE_OPTIONS.map((fixture) => fixture.id)).toEqual([
      "pump-tank",
      "branch",
      "unroutable",
      "crossing",
      "v1-visual-pipe",
      "device-rules",
      "binding-validation",
    ]);

    for (const fixture of TOPOLOGY_FIXTURE_OPTIONS) {
      const first = createTopologyFixtureDocument(fixture.id);
      const second = createTopologyFixtureDocument(fixture.id);
      expect(first).toEqual(second);
      expect(first).not.toBe(second);
      expect(first.nodes).not.toBe(second.nodes);
      expect(parseEditorDocumentJson(JSON.stringify(first))).toEqual({ ok: true, value: first });
    }
  });

  it("keeps the v1 visual pipe fixture topology-free after canonical migration", () => {
    const document = createTopologyFixtureDocument("v1-visual-pipe");

    expect(document.schemaVersion).toBe(EditorSchemaVersion);
    expect(document.topologicalConnections).toEqual([]);
    expect(document.nodes).toEqual([
      expect.objectContaining({
        id: "legacy-visual-pipe",
        type: "pipe_path",
        geometryData: expect.objectContaining({ kind: "pipe_path", flowEnabled: true }),
      }),
    ]);
  });
});
