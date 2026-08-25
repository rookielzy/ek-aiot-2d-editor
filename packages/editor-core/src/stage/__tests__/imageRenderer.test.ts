import Konva from "konva";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NodeInstance } from "../../types/schema";
import { DEFAULT_STAGE_UI_MESSAGES, DEFAULT_STAGE_UI_THEME } from "../createStage/constants";
import { createNodeRenderer } from "../nodeRenderer";

beforeEach(() => {
  const pixels = new Uint8ClampedArray(400);
  pixels.fill(255);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    getImageData: vi.fn(() => ({ data: pixels })),
  } as unknown as CanvasRenderingContext2D);
});

function buildImageNode(): NodeInstance {
  return {
    id: "image-1",
    type: "chiller",
    name: "Chiller",
    visual: {
      x: 20,
      y: 30,
      width: 160,
      height: 160,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 1,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

describe("image node renderer", () => {
  it("uses a native HTML image while the requested image is loading", () => {
    const loadHtmlImage = vi.fn(() => new Promise<HTMLImageElement>(() => undefined));
    const renderer = createNodeRenderer({
      resolveRenderTypeForNodeType: () => "svg",
      resolveSrcForNodeType: vi.fn(() => "/assets/chiller.svg"),
      getCachedImage: vi.fn(),
      loadHtmlImage,
      isStageDestroyed: () => false,
      requestWorldDraw: vi.fn(),
      defaultPolygonSides: 6,
      defaultTextFontSize: 16,
      defaultTextFill: "#0f172a",
      getUiTheme: () => DEFAULT_STAGE_UI_THEME,
      getUiMessages: () => DEFAULT_STAGE_UI_MESSAGES,
      pipeFlowOverlayDash: [10, 8],
      pipeFlowOverlayColor: "#ffffff",
      pipeFlowOverlayOpacity: 0.8,
    });

    const render = renderer.createNodeRenderForNode(buildImageNode());

    expect(render?.imageShape).toBeInstanceOf(Konva.Image);
    expect(render?.imageShape?.image()).toBeInstanceOf(globalThis.Image);
    expect(loadHtmlImage).toHaveBeenCalledWith("/assets/chiller.svg");
  });
});
