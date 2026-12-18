import { createEmptyDataSources, type EditorDocument } from "@ek-aiot/2d-editor-core";
import { createSampleDocument } from "./sampleDocument";

export function createAcceptanceDocument(
  query: URLSearchParams,
  pump: "pump" | "react_pump",
): EditorDocument {
  const doc = createSampleDocument(pump);
  doc.canvas.sizeMode = "fixed";
  if (query.has("empty")) {
    doc.nodes = [];
    doc.dataSources = createEmptyDataSources();
  } else if (query.has("runtime")) {
    // The isolated consumer configures its own HTTP server through the UI.
    const probe = doc.nodes[0]!;
    const connection = Object.values(doc.dataSources.connections)[0]!;
    delete connection.deviceEndpoints;
    doc.nodes = [probe];
    doc.dataSources.bindings = {
      [probe.id]: { nodeId: probe.id, connectionId: connection.id, deviceId: "probe" },
    };
    probe.businessData.dataBindings = ["value", "host"].map((propertyId, index) => ({
      id: propertyId,
      propertyId,
      propertyName: propertyId,
      relativeVisual: {
        x: 0,
        y: 30 + index * 30,
        fontSize: 16,
        fill: "#000000",
        fontFamily: "Arial",
        align: "left",
        visible: true,
      },
      format: { unit: "°C", precision: 0 },
    }));
  }
  return doc;
}
