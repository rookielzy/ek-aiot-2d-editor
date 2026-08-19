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
    measureText: vi.fn(() => ({ width: 40 })),
  } as unknown as CanvasRenderingContext2D);
});

function buildConnectionRoute(): NodeInstance {
  return {
    id: "route-1",
    type: "connection_route",
    name: "Connection Route",
    visual: {
      x: 10,
      y: 20,
      width: 100,
      height: 80,
      rotation: 0,
      zIndex: 2,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#0f172a",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "connection_route",
      connectionId: "connection-1",
      mode: "orthogonal",
      waypoints: [],
      points: [
        { x: 0, y: 0 },
        { x: 60, y: 0 },
        { x: 60, y: 80 },
        { x: 100, y: 80 },
      ],
      clearance: 8,
      leadLength: 16,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

describe("connection route renderer", () => {
  it("renders the route as a dedicated non-material path", () => {
    const resolveRenderTypeForNodeType = vi.fn(() => null);
    const renderer = createNodeRenderer({
      resolveRenderTypeForNodeType,
      resolveSrcForNodeType: vi.fn(() => null),
      getCachedImage: vi.fn(),
      loadHtmlImage: vi.fn(),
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

    const render = renderer.createNodeRenderForNode(buildConnectionRoute());

    expect(resolveRenderTypeForNodeType).not.toHaveBeenCalled();
    expect(render?.primaryShape).toBeInstanceOf(Konva.Line);
    expect(render?.primaryShape.getAttr("points")).toEqual([0, 0, 60, 0, 60, 80, 100, 80]);
    expect(render?.materialWarningFrame).toBeUndefined();
    expect(render?.flowOverlay).toBeUndefined();
  });
});
