import { defineStore } from "pinia";

import { materials } from "../materials";
import type { MaterialItem, NodeInstance } from "../types/schema";

export interface EditorState {
  materials: MaterialItem[];
  nodes: NodeInstance[];
  selectedNodeIds: string[];
}

function createDemoNode(): NodeInstance {
  const id = crypto.randomUUID();

  return {
    id,
    type: "rect",
    name: "Demo",
    visual: {
      x: 120,
      y: 120,
      width: 160,
      height: 96,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

export const useEditorStore = defineStore("editor", {
  state: (): EditorState => ({
    materials,
    nodes: [],
    selectedNodeIds: [],
  }),
  actions: {
    addDemoNode(): void {
      this.nodes.push(createDemoNode());
    },
  },
});
