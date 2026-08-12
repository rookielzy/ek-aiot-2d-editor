import { createPinia, setActivePinia } from "pinia";

import { defineEditorToolPortContract } from "../../../editor-agent/src/__tests__/contracts/editor-tool-port-contract";
import { createVueEditorToolPort } from "../app/agent/editorToolExecutor";
import { createEditorStore } from "../stores/editor.store";
import { EditorSchemaVersion, type NodeInstance } from "../types/schema";

function node(id: string, type: string, name: string, x: number): NodeInstance {
  return {
    id,
    type,
    name,
    visual: {
      x,
      y: 20,
      width: 80,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 2,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

defineEditorToolPortContract({
  name: "Vue",
  createHarness: () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`vue-tool-port-${crypto.randomUUID()}`)();
    store.resetDocument(
      {
        schemaVersion: EditorSchemaVersion,
        topologicalConnections: [],
        canvas: structuredClone(store.document.canvas),
        nodes: [
          node("node-1", "device", "Pump", 10),
          node("node-2", "device", "Pump", 120),
          node("text-1", "text_single", "Title", 240),
        ],
      },
      "EditorToolPort contract fixture",
    );
    store.setMaterials([
      {
        type: "rect",
        name: "Rectangle",
        category: "basic_shape",
        thumbnail: "rect.svg",
        defaultVisual: { width: 100, height: 60, renderType: "rect" },
      },
    ]);
    const highlightRequests: Array<{
      toolCallId: string;
      documentRevision: number;
      candidates: readonly { candidateId: string; targetId: string; label: string }[];
    }> = [];
    return {
      port: createVueEditorToolPort({
        store,
        highlight: {
          show: (request) => highlightRequests.push(request),
          clear: () => undefined,
        },
      }),
      highlightRequests,
    };
  },
});
