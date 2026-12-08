import {
  CanvasSizeMode,
  CanvasUnderlayKind,
  EditorSchemaVersion,
  resolveUnderlayWorldSize,
  type EditorDocument,
  type ResolveUnderlaySrc,
  type UploadUnderlay,
} from "@ek-aiot/2d-editor-core";

export type UnderlayDemoStorageMode = "data-url" | "host-upload";

export const SAMPLE_FLOORPLAN_PDF_URL = "/sample-floorplan.pdf";
export const SAMPLE_FLOORPLAN_FILE_NAME = "sample-floorplan.pdf";
export const SAMPLE_FLOORPLAN_PAGE_SIZE = Object.freeze({ width: 842, height: 595 });

export const CAD_A3_LANDSCAPE_PDF_URL = "/cad-a3-landscape-chiller-plant.pdf";
export const CAD_A3_LANDSCAPE_FILE_NAME = "cad-a3-landscape-chiller-plant.pdf";
export const CAD_A3_LANDSCAPE_PAGE_SIZE = Object.freeze({ width: 1190.55, height: 841.89 });

export const CAD_A0_ROTATED_PDF_URL = "/cad-a0-rotated-campus-plant.pdf";
export const CAD_A0_ROTATED_FILE_NAME = "cad-a0-rotated-campus-plant.pdf";

export const BROKEN_UNDERLAY_PDF_URL = "http://127.0.0.1:1/expired-cad-floorplan.pdf";
export const BROKEN_UNDERLAY_FILE_NAME = "expired-cad-floorplan.pdf";

const HOST_UNDERLAY_PREFIX = "playground-underlay://";

export interface DemoUnderlayHostStorage {
  readonly uploadUnderlay: UploadUnderlay;
  readonly resolveUnderlaySrc: ResolveUnderlaySrc;
}

/**
 * In-memory host storage adapter for playground demonstrations of ADR-0076
 * (`uploadUnderlay` returning opaque resource references + `resolveUnderlaySrc`).
 */
export function createDemoUnderlayHostStorage(): DemoUnderlayHostStorage {
  const blobs = new Map<string, ArrayBuffer>();
  let sequence = 0;

  return {
    uploadUnderlay: async (file) => {
      const buffer = await file.arrayBuffer();
      const id = `${++sequence}-${encodeURIComponent(file.name || "underlay.pdf")}`;
      const src = `${HOST_UNDERLAY_PREFIX}${id}`;
      blobs.set(src, buffer.slice(0));
      return { src };
    },
    resolveUnderlaySrc: async (src) => {
      const stored = blobs.get(src);
      if (stored) return stored.slice(0);
      return src;
    },
  };
}

export function createSampleFloorplanDocument(options: {
  readonly deviceId: string;
  readonly deviceName: string;
  readonly tempInPropertyId: string;
  readonly tempOutPropertyId: string;
}): EditorDocument {
  const worldSize = resolveUnderlayWorldSize(SAMPLE_FLOORPLAN_PAGE_SIZE);
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: {
      sizeMode: CanvasSizeMode.FIXED,
      fixedSize: { width: worldSize.width, height: worldSize.height },
      backgroundColor: "#f8fafc",
      grid: {
        enabled: true,
        size: 24,
        color: "#cbd5e1",
        opacity: 0.45,
        strokeWidth: 1,
      },
      underlay: {
        kind: CanvasUnderlayKind.PDF,
        src: SAMPLE_FLOORPLAN_PDF_URL,
        page: 1,
        pageSize: { ...SAMPLE_FLOORPLAN_PAGE_SIZE },
        width: worldSize.width,
        height: worldSize.height,
        opacity: 1,
        visible: true,
        fileName: SAMPLE_FLOORPLAN_FILE_NAME,
      },
    },
    nodes: [
      {
        id: "floorplan-chiller-01",
        type: "chiller",
        name: "1# 冷水主机",
        visual: {
          x: 232,
          y: 288,
          width: 210,
          height: 96,
          rotation: 0,
          zIndex: 1,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#ffffff",
          stroke: "#0f766e",
          strokeWidth: 2,
        },
        businessData: {
          deviceInfo: {
            isBound: true,
            deviceId: options.deviceId,
            deviceName: options.deviceName,
          },
          dataBindings: [
            {
              id: "fp-chiller-temp-in",
              propertyId: options.tempInPropertyId,
              propertyName: "冷冻回水",
              relativeVisual: {
                x: -14,
                y: 104,
                fontSize: 13,
                fill: "#0f172a",
                fontFamily: "Inter, sans-serif",
                align: "left",
                visible: true,
              },
              format: { unit: "°C", precision: 1 },
            },
            {
              id: "fp-chiller-temp-out",
              propertyId: options.tempOutPropertyId,
              propertyName: "冷冻出水",
              relativeVisual: {
                x: 122,
                y: 104,
                fontSize: 13,
                fill: "#0369a1",
                fontFamily: "Inter, sans-serif",
                align: "left",
                visible: true,
              },
              format: { unit: "°C", precision: 1 },
            },
          ],
        },
      },
      {
        id: "floorplan-pump-01",
        type: "pump",
        name: "1# 冷冻泵",
        visual: {
          x: 660,
          y: 278,
          width: 96,
          height: 68,
          rotation: 0,
          zIndex: 2,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#ffffff",
          stroke: "#0284c7",
          strokeWidth: 2,
        },
        businessData: {
          deviceInfo: { isBound: false },
          dataBindings: [],
        },
      },
      {
        id: "floorplan-bas-01",
        type: "group_control_cabinet",
        name: "机房群控柜",
        visual: {
          x: 882,
          y: 406,
          width: 92,
          height: 68,
          rotation: 0,
          zIndex: 3,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#ffffff",
          stroke: "#334155",
          strokeWidth: 2,
        },
        businessData: {
          deviceInfo: { isBound: false },
          dataBindings: [],
        },
      },
    ],
  };
}

export function createBrokenUnderlayDocument(options: {
  readonly deviceId: string;
  readonly deviceName: string;
}): EditorDocument {
  const worldSize = resolveUnderlayWorldSize(CAD_A3_LANDSCAPE_PAGE_SIZE);
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: {
      sizeMode: CanvasSizeMode.FIXED,
      fixedSize: { width: worldSize.width, height: worldSize.height },
      backgroundColor: "#f8fafc",
      grid: {
        enabled: true,
        size: 24,
        color: "#cbd5e1",
        opacity: 0.45,
        strokeWidth: 1,
      },
      underlay: {
        kind: CanvasUnderlayKind.PDF,
        src: BROKEN_UNDERLAY_PDF_URL,
        page: 1,
        pageSize: { ...CAD_A3_LANDSCAPE_PAGE_SIZE },
        width: worldSize.width,
        height: worldSize.height,
        opacity: 1,
        visible: true,
        fileName: BROKEN_UNDERLAY_FILE_NAME,
      },
    },
    nodes: [
      {
        id: "broken-doc-chiller-01",
        type: "chiller",
        name: options.deviceName,
        visual: {
          x: 260,
          y: 320,
          width: 210,
          height: 96,
          rotation: 0,
          zIndex: 1,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#ffffff",
          stroke: "#0f766e",
          strokeWidth: 2,
        },
        businessData: {
          deviceInfo: {
            isBound: true,
            deviceId: options.deviceId,
            deviceName: options.deviceName,
          },
          dataBindings: [],
        },
      },
    ],
  };
}

/**
 * Fetches a local playground acceptance PDF and feeds it into the shell's real
 * `<input data-testid="underlay-file-input">` so the full import/replace pipeline executes.
 */
export async function dispatchDemoUnderlayPdfFile(url: string, fileName: string): Promise<boolean> {
  const input = document.querySelector<HTMLInputElement>('[data-testid="underlay-file-input"]');
  if (!input) return false;

  const response = await fetch(url);
  if (!response.ok) return false;
  const bytes = await response.arrayBuffer();
  const file = new File([bytes], fileName, { type: "application/pdf" });

  if (typeof DataTransfer === "function") {
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
  } else {
    Object.defineProperty(input, "files", {
      value: [file],
      configurable: true,
    });
  }

  input.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}
