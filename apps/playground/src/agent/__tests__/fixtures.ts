import {
  CanvasSizeMode,
  EditorMode,
  EditorSchemaVersion,
  MaterialCategory,
  RuntimeHttpDatasetMappingMode,
  RuntimeHttpDatasetMethod,
  type EditorDocument,
  type MaterialItem,
} from "@ek-aiot/2d-editor";

export function createTestDocument(overrides: Partial<EditorDocument> = {}): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: CanvasSizeMode.FIXED,
      fixedSize: { width: 1024, height: 768 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 20,
        color: "#e2e8f0",
        opacity: 0.5,
        strokeWidth: 1,
      },
    },
    nodes: [],
    runtimeDatasets: [
      {
        id: "dataset-1",
        name: "Runtime API",
        enabled: true,
        request: {
          method: RuntimeHttpDatasetMethod.POST,
          url: "/api/runtime/${tenant}",
          query: [{ id: "q-1", key: "site", value: "${tenant}", enabled: true }],
          headers: [
            {
              id: "h-1",
              key: "Authorization",
              value: "Bearer ${token}",
              enabled: true,
            },
          ],
          bodyJson: '{"scope":"${tenant}"}',
          includeRequiredKeys: true,
          requiredKeysParamName: "keys",
          intervalMs: 5000,
          timeoutMs: 3000,
        },
        mapping: { mode: RuntimeHttpDatasetMappingMode.V1 },
      },
    ],
    ...overrides,
  };
}

export function createChangedTestDocument(): EditorDocument {
  return createTestDocument({
    canvas: {
      ...createTestDocument().canvas,
      backgroundColor: "#f8fafc",
    },
  });
}

export const testMaterial: MaterialItem = {
  type: "brand_pump",
  name: "Brand Pump",
  category: MaterialCategory.HVAC,
  thumbnail: "data:image/svg+xml;base64,large-thumbnail",
  defaultVisual: {
    width: 160,
    height: 120,
    renderType: "svg",
    src: "data:image/svg+xml;base64,large-asset",
  },
};

export const testAgentInput = {
  document: createTestDocument(),
  selectedNodeIds: ["node-1"],
  mode: EditorMode.EDIT,
  materials: [testMaterial],
  runtimeDatasetVariables: {
    tenant: "demo",
    token: "demo-token",
  },
};
