import type Konva from "konva";

export interface StageSize {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NodeRenderRef {
  group: Konva.Group;
  primaryShape: Konva.Shape;
  selectionOutline: Konva.Rect;
  imageShape?: Konva.Image;
  placeholderShape?: Konva.Rect;
}

export interface ActiveTextEdit {
  nodeId: string;
  nodeType: string;
  textNode: Konva.Text;
  textarea: HTMLTextAreaElement;
  initialText: string;
  teardown: () => void;
}
