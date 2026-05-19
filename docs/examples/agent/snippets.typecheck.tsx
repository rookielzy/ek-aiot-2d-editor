import { buildEditorAgentContext, validateEditorDocumentForAgent } from "@ek-aiot/2d-editor-agent";
import {
  EditorMode,
  MaterialCategory,
  type EditorDocument,
  type MaterialItem,
} from "@ek-aiot/2d-editor-core";

export const exampleDocument: EditorDocument = {
  schemaVersion: 1,
  canvas: {
    sizeMode: "fit",
    fixedSize: { width: 1920, height: 1080 },
    backgroundColor: "#ffffff",
    grid: {
      enabled: true,
      size: 24,
      color: "#e2e8f0",
      opacity: 1,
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
        method: "POST",
        url: "/api/runtime/${tenant}",
        query: [],
        headers: [
          { id: "header-1", key: "Authorization", value: "Bearer ${token}", enabled: true },
        ],
        bodyJson: "{}",
        includeRequiredKeys: true,
        requiredKeysParamName: "keys",
        intervalMs: 5000,
        timeoutMs: 3000,
      },
      mapping: { mode: "v1" },
    },
  ],
};

const materialSummaries: MaterialItem[] = [
  {
    type: "pump",
    name: "Pump",
    category: MaterialCategory.HVAC,
    thumbnail: "/materials/pump.svg",
    defaultVisual: {
      width: 160,
      height: 120,
      renderType: "svg",
      src: "/materials/pump.svg",
    },
  },
];

export const safeAgentContext = buildEditorAgentContext({
  document: exampleDocument,
  selectedNodeIds: [],
  materials: materialSummaries,
  mode: EditorMode.EDIT,
  runtimeDatasetVariableNames: ["tenant", "token"],
});

export const validation = validateEditorDocumentForAgent({
  document: exampleDocument,
});
