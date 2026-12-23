import type { StageImage } from "./imageCache";
import type Konva from "konva";

import type { DataBindingItem } from "../types/schema";

export interface StageSize {
  width: number;
  height: number;
}

export interface StageUiTheme {
  accent: string;
  accentSoftFill: string;
  borderMuted: string;
  overlaySurface: string;
  overlayText: string;
  placeholderFill: string;
  warning: string;
  worldBoundsStroke: string;
}

export interface StageUnderlayUiMessages {
  loading: string;
  rendererUnavailable: string;
  passwordRequired: string;
  corrupted: string;
  notPdf: string;
  loadFailed: string;
}

export interface StageUiMessages {
  rotationFeedback?: typeof import("../runtime/rotation").ROTATION_FEEDBACK_LABELS.zh;
  rotationIllustration?: string;
  textSingleFallback: string;
  textMultiFallback: string;
  materialWarning: {
    title: string;
    typePrefix: string;
  };
  exportPng: {
    blobFailed: string;
    invalidCanvasSize: string;
    canvasTooLarge: string;
    corsRequired: string;
    unknownDetail: string;
    underlayRenderFailed?: string;
  };
  underlay?: StageUnderlayUiMessages;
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
  bitmap?: { face: Konva.Group; rotor: Konva.Image };
  frameReady?: Promise<void>;
  hasImage?: () => boolean;
  imageShape?: Konva.Image;
  setFrame?: (frame?: {
    image: HTMLCanvasElement;
    crop: { x: number; y: number; width: number; height: number };
  }) => void;
  /** null shows the placeholder, undefined restores the latest original. */
  setStateImage?: (image?: StageImage | null) => void;
  placeholderShape?: Konva.Rect;
  materialWarningFrame?: Konva.Rect;
  materialWarningText?: Konva.Text;
  flowOverlay?: Konva.Line;
  flowArrow?: Konva.Arrow;
}

export interface ActiveTextEdit {
  nodeId: string;
  nodeType: string;
  textNode: Konva.Text;
  textarea: HTMLTextAreaElement;
  initialText: string;
  teardown: () => void;
}
