import {
  CanvasSizeMode,
  CanvasUnderlayKind,
  EditorSchemaVersion,
  createEmptyDataSources,
  resolveUnderlayWorldSize,
  type CanvasConfig,
  type DataBindingItem,
  type EditorDocument,
  type NodeInstance,
  type ResolveUnderlaySrc,
  type UnderlaySize,
  type UploadUnderlay,
} from "@ek-aiot/2d-editor-core";

export type UnderlayDemoStorageMode = "data-url" | "host-upload";

export interface UnderlayPdfSample {
  readonly url: string;
  readonly fileName: string;
}

export const SAMPLE_FLOORPLAN_PDF_URL = "/sample-floorplan.pdf";
export const SAMPLE_FLOORPLAN_FILE_NAME = "sample-floorplan.pdf";
export const SAMPLE_FLOORPLAN_PAGE_SIZE = Object.freeze({ width: 842, height: 595 });

export const CAD_A3_LANDSCAPE_PAGE_SIZE = Object.freeze({ width: 1190.55, height: 841.89 });
export const CAD_A3_LANDSCAPE_PDF_SAMPLE: UnderlayPdfSample = Object.freeze({
  url: "/cad-a3-landscape-chiller-plant.pdf",
  fileName: "cad-a3-landscape-chiller-plant.pdf",
});
export const CAD_A0_ROTATED_PDF_SAMPLE: UnderlayPdfSample = Object.freeze({
  url: "/cad-a0-rotated-campus-plant.pdf",
  fileName: "cad-a0-rotated-campus-plant.pdf",
});

export const BROKEN_UNDERLAY_PDF_SAMPLE: UnderlayPdfSample = Object.freeze({
  url: "http://127.0.0.1:1/expired-cad-floorplan.pdf",
  fileName: "expired-cad-floorplan.pdf",
});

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

function createFloorplanCanvasConfig(
  sample: UnderlayPdfSample,
  pageSize: UnderlaySize,
): CanvasConfig {
  const worldSize = resolveUnderlayWorldSize(pageSize);
  return {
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
      src: sample.url,
      page: 1,
      pageSize: { ...pageSize },
      width: worldSize.width,
      height: worldSize.height,
      opacity: 1,
      visible: true,
      fileName: sample.fileName,
    },
  };
}

function createFloorplanChillerNode(options: {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly deviceId: string;
  readonly deviceName: string;
  readonly dataBindings: DataBindingItem[];
}): NodeInstance {
  return {
    id: options.id,
    type: "chiller",
    name: options.deviceName,
    visual: {
      x: options.x,
      y: options.y,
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
      dataBindings: options.dataBindings,
    },
  };
}

export function createSampleFloorplanDocument(options: {
  readonly deviceId: string;
  readonly deviceName: string;
  readonly tempInPropertyId: string;
  readonly tempOutPropertyId: string;
}): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    dataSources: createEmptyDataSources(),
    canvas: createFloorplanCanvasConfig(
      { url: SAMPLE_FLOORPLAN_PDF_URL, fileName: SAMPLE_FLOORPLAN_FILE_NAME },
      SAMPLE_FLOORPLAN_PAGE_SIZE,
    ),
    nodes: [
      createFloorplanChillerNode({
        id: "floorplan-chiller-01",
        x: 232,
        y: 288,
        deviceId: options.deviceId,
        deviceName: options.deviceName,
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
      }),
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
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    dataSources: createEmptyDataSources(),
    canvas: createFloorplanCanvasConfig(BROKEN_UNDERLAY_PDF_SAMPLE, CAD_A3_LANDSCAPE_PAGE_SIZE),
    nodes: [
      createFloorplanChillerNode({
        id: "broken-doc-chiller-01",
        x: 260,
        y: 320,
        deviceId: options.deviceId,
        deviceName: options.deviceName,
        dataBindings: [],
      }),
    ],
  };
}

/**
 * Fetches a local playground acceptance PDF and feeds it into the shell's real
 * `<input data-testid="underlay-file-input">` so the full import/replace pipeline executes.
 */
export async function dispatchDemoUnderlayPdfFile(sample: UnderlayPdfSample): Promise<boolean> {
  const input = document.querySelector<HTMLInputElement>('[data-testid="underlay-file-input"]');
  if (!input) return false;

  const response = await fetch(sample.url);
  if (!response.ok) return false;
  const bytes = await response.arrayBuffer();
  const file = new File([bytes], sample.fileName, { type: "application/pdf" });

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
