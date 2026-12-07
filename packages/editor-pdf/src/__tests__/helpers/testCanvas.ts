import { createRequire } from "node:module";

interface NapiCanvasModule {
  createCanvas: (width: number, height: number) => HTMLCanvasElement;
}

let cachedCanvasModule: NapiCanvasModule | null = null;

function getCanvasModule(): NapiCanvasModule {
  if (cachedCanvasModule) {
    return cachedCanvasModule;
  }
  const require = createRequire(import.meta.url);
  const pdfjsPackagePath = require.resolve("pdfjs-dist/package.json");
  const napiCanvasPath = require.resolve("@napi-rs/canvas", { paths: [pdfjsPackagePath] });
  cachedCanvasModule = require(napiCanvasPath) as NapiCanvasModule;
  return cachedCanvasModule;
}

export function createTestCanvas(width: number, height: number): HTMLCanvasElement {
  return getCanvasModule().createCanvas(width, height);
}

export function readPixelRgba(
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
): [number, number, number, number] {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to acquire 2D context from test canvas");
  }
  const data = ctx.getImageData(x, y, 1, 1).data;
  return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, data[3] ?? 0];
}
