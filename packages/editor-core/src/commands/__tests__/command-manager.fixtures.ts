import { createEmptyDataSources } from "../../data-sources/defaults";
import type { DataConnection } from "../../data-sources/types";
import { EditorSchemaVersion } from "../../types/schema";
import type { EditorDocument, NodeInstance } from "../../types/schema";
import { issueDocumentCommand } from "../commandIssuer";

export function buildNode(id: string): NodeInstance {
  return {
    id,
    type: "text_single",
    name: `Node ${id}`,
    visual: {
      x: 0,
      y: 0,
      width: 120,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#0f172a",
      stroke: "#000000",
      strokeWidth: 0,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

export function buildDocument(gridSize = 24): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 1280, height: 720 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: gridSize,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes: [],
    dataSources: createEmptyDataSources(),
  };
}

export function buildNonCanonicalDocument(): EditorDocument {
  return {
    ...buildDocument(),
    dataSources: {
      connections: {
        "conn-1": {
          id: "conn-1",
          name: "  Primary API  ",
          baseUrl: "https://example.com/api///",
          auth: { kind: "none" },
          headers: {},
          timeoutMs: 10_000,
        },
      },
      bindings: {},
    },
  };
}

export function buildDataConnection(id: string): DataConnection {
  return {
    id,
    name: `Connection ${id}`,
    baseUrl: `https://example.com/${id}`,
    auth: { kind: "none" },
    headers: {},
    timeoutMs: 10_000,
    deviceEndpoints: {
      deviceList: {
        method: "GET",
        readOnly: true,
        path: "/api/devices",
        parameters: [],
      },
      deviceRealtime: {
        method: "GET",
        readOnly: true,
        path: "/api/devices/realtime",
        parameters: [],
      },
    },
  };
}

export function issueGridSizeCommand(
  size: number,
  metadata: {
    readonly type: string;
    readonly merge?: { readonly group: string; readonly targetKey: string };
  } = { type: "canvas.set-grid-size" },
  onExecute?: () => void,
) {
  return issueDocumentCommand(metadata, { size }, (draft, intent) => {
    onExecute?.();
    draft.canvas.grid.size = intent.size;
    return {};
  });
}
