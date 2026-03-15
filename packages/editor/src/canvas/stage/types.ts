import type Konva from "konva";

import type { DataBindingItem } from "../../types/schema";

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

export interface BindingTextRenderRef {
  bindingId: string;
  binding: DataBindingItem;
  textShape: Konva.Text;
}

export interface NodeRenderRef {
  group: Konva.Group;
  primaryShape: Konva.Shape;
  selectionOutline: Konva.Rect;
  bindingTextRefs: BindingTextRenderRef[];
  imageShape?: Konva.Image;
  placeholderShape?: Konva.Rect;
  statusFillRect?: Konva.Rect;
  statusStrokeRect?: Konva.Rect;
  flowOverlay?: Konva.Line;
}

export interface ActiveTextEdit {
  nodeId: string;
  nodeType: string;
  textNode: Konva.Text;
  textarea: HTMLTextAreaElement;
  initialText: string;
  teardown: () => void;
}
