import type { EditorDocument, NodeInstance } from "../packages/editor-core/src/types/schema";

export const north = { connectionId: "a", deviceId: "P-01", propertyId: "temp" };
export const south = { ...north, connectionId: "b" };
export const stationReadings = [
  { ...north, value: 35 },
  { ...south, value: 85 },
];

export function stationDocument(doc: EditorDocument, pump: NodeInstance, reverse = false) {
  const [first, second] = reverse ? ([south, north] as const) : ([north, south] as const);
  doc.dataSources.bindings = {};
  doc.nodes = [first, second].map(({ connectionId, deviceId }, index) => {
    const id = "pump-" + index;
    doc.dataSources.bindings[id] = { nodeId: id, connectionId, deviceId };
    return {
      ...pump,
      id,
      businessData: {
        dataBindings: [
          {
            id: "point-" + index,
            propertyId: "temp",
            propertyName: "Temperature",
            relativeVisual: {
              x: 0,
              y: 0,
              fontSize: 12,
              fill: "#000000",
              fontFamily: "sans-serif",
              align: "left",
              visible: true,
            },
            format: { unit: "°C", precision: 1 },
          },
        ],
      },
    };
  });
  doc.nodes.push({
    ...pump,
    id: "pipe",
    type: "pipe_path",
    businessData: { dataBindings: [] },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
      flowEnabled: true,
      flowSpeedMode: "value",
      flowBinding: first,
      flowSpeedBinding: second,
    },
  });
  return doc;
}
