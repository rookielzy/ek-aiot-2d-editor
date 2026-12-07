import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PDFWorker } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  UnderlayRendererError,
  UnderlayRendererErrorCode,
  isUnderlayRendererError,
  type UnderlayRendererErrorCodeType,
} from "@ek-aiot/2d-editor-core";

import { createPdfUnderlayRenderer } from "../index";
import { createTestCanvas, readPixelRgba } from "./helpers/testCanvas";
import {
  createCorruptedEncryptPdf,
  createCorruptedPdf,
  createCroppedPdf,
  createCroppedRotated90Pdf,
  createMultiPagePdf,
  createNotPdfPngBytes,
  createNotPdfTextBytes,
  createPasswordProtectedPdf,
  createPdfFixture,
  createRotated90Pdf,
  createSinglePagePdf,
} from "./fixtures/pdfFixtures";

const TEST_WORKER_SRC = import.meta.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");

function bytesToBase64DataUrl(bytes: Uint8Array, mimeType = "application/pdf"): string {
  return `data:${mimeType};base64,${Buffer.from(bytes).toString("base64")}`;
}

async function withHttpServer(
  handler: (reqUrl: string) => { status: number; contentType?: string; body: Uint8Array | string },
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server = createServer((req, res) => {
    const result = handler(req.url ?? "/");
    res.writeHead(result.status, {
      "Content-Type": result.contentType ?? "application/octet-stream",
    });
    res.end(result.body);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

async function expectUnderlayErrorCode(
  promise: Promise<unknown>,
  expectedCode: UnderlayRendererErrorCodeType,
): Promise<void> {
  try {
    await promise;
    expect.unreachable(`Expected UnderlayRendererError(${expectedCode}) to be thrown`);
  } catch (error) {
    expect(isUnderlayRendererError(error)).toBe(true);
    expect(error).toBeInstanceOf(UnderlayRendererError);
    expect((error as UnderlayRendererError).code).toBe(expectedCode);
  }
}

const SPY_DRAW_METHODS = new Set<string | symbol>([
  "fillRect",
  "strokeRect",
  "clearRect",
  "fill",
  "stroke",
  "drawImage",
  "putImageData",
  "fillText",
  "strokeText",
]);

function createHeavyVectorPdf(): Uint8Array {
  const heavyOps: string[] = [];
  for (let i = 0; i < 4000; i += 1) {
    const x = (i * 7) % 190;
    const y = (i * 13) % 90;
    heavyOps.push(`0.8 0.1 0.1 rg ${x} ${y} 4 4 re f`);
  }
  return createPdfFixture([{ mediaBox: [0, 0, 200, 100], content: heavyOps.join("\n") }]);
}

function createDrawSpiedCanvas(params: {
  width: number;
  height: number;
  triggerAtDrawCount: number;
  isStopped: () => boolean;
  onTrigger: () => void;
}): {
  canvas: HTMLCanvasElement;
  getDrawsBeforeStop: () => number;
  getDrawsAfterStop: () => number;
} {
  const targetCanvas = createTestCanvas(params.width, params.height);
  const realCtx = targetCanvas.getContext("2d")!;
  let drawsBeforeStop = 0;
  let drawsAfterStop = 0;

  const spiedCtx = new Proxy(realCtx, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (typeof value !== "function") {
        return value;
      }
      return (...args: unknown[]) => {
        if (SPY_DRAW_METHODS.has(prop)) {
          if (params.isStopped()) {
            drawsAfterStop += 1;
          } else {
            drawsBeforeStop += 1;
            if (drawsBeforeStop === params.triggerAtDrawCount) {
              params.onTrigger();
            }
          }
        }
        return Reflect.apply(value, target, args);
      };
    },
    set(target, prop, value) {
      return Reflect.set(target, prop, value, target);
    },
  });

  const canvas = new Proxy(targetCanvas, {
    get(target, prop) {
      if (prop === "getContext") {
        return () => spiedCtx;
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  return {
    canvas,
    getDrawsBeforeStop: () => drawsBeforeStop,
    getDrawsAfterStop: () => drawsAfterStop,
  };
}

describe("createPdfUnderlayRenderer", () => {
  const openedDocs: Array<{ dispose: () => Promise<void> | void }> = [];

  afterEach(async () => {
    while (openedDocs.length > 0) {
      const doc = openedDocs.pop();
      await doc?.dispose();
    }
  });

  it("throws a clear error when workerSrc is missing or blank", () => {
    expect(() => createPdfUnderlayRenderer(undefined as unknown as { workerSrc: string })).toThrow(
      /workerSrc/i,
    );
    expect(() => createPdfUnderlayRenderer({} as unknown as { workerSrc: string })).toThrow(
      /workerSrc/i,
    );
    expect(() => createPdfUnderlayRenderer({ workerSrc: "" })).toThrow(/workerSrc/i);
    expect(() => createPdfUnderlayRenderer({ workerSrc: "   " })).toThrow(/workerSrc/i);
  });

  it("accepts a non-empty string or URL workerSrc and returns an UnderlayRenderer", () => {
    const fromString = createPdfUnderlayRenderer({
      workerSrc: "https://example.com/pdf.worker.min.mjs",
    });
    const fromUrl = createPdfUnderlayRenderer({
      workerSrc: new URL("https://example.com/pdf.worker.min.mjs"),
    });

    expect(typeof fromString.open).toBe("function");
    expect(typeof fromUrl.open).toBe("function");
  });

  it("opens single-page and multi-page PDFs from Uint8Array, ArrayBuffer, data URL, and HTTP URL without detaching caller buffers", async () => {
    const renderer = createPdfUnderlayRenderer({ workerSrc: TEST_WORKER_SRC });
    const singleBytes = createSinglePagePdf();
    const singleBuffer = singleBytes.slice().buffer;

    const fromBytes = await renderer.open(singleBytes);
    openedDocs.push(fromBytes);
    expect(fromBytes.pageCount).toBe(1);
    expect(await fromBytes.getPageSize(1)).toEqual({ width: 200, height: 100 });
    expect(singleBytes.byteLength).toBeGreaterThan(0);

    const fromBuffer = await renderer.open(singleBuffer);
    openedDocs.push(fromBuffer);
    expect(fromBuffer.pageCount).toBe(1);
    expect(await fromBuffer.getPageSize(1)).toEqual({ width: 200, height: 100 });
    expect(singleBuffer.byteLength).toBe(singleBytes.byteLength);

    const fromDataUrl = await renderer.open(bytesToBase64DataUrl(singleBytes));
    openedDocs.push(fromDataUrl);
    expect(fromDataUrl.pageCount).toBe(1);
    expect(await fromDataUrl.getPageSize(1)).toEqual({ width: 200, height: 100 });

    const multiBytes = createMultiPagePdf();
    await withHttpServer(
      () => ({ status: 200, contentType: "application/pdf", body: multiBytes }),
      async (baseUrl) => {
        const fromHttp = await renderer.open(`${baseUrl}/floorplan.pdf`);
        openedDocs.push(fromHttp);
        expect(fromHttp.pageCount).toBe(3);
        expect(await fromHttp.getPageSize(1)).toEqual({ width: 200, height: 100 });
        expect(await fromHttp.getPageSize(2)).toEqual({ width: 300, height: 400 });
        expect(await fromHttp.getPageSize(3)).toEqual({ width: 595, height: 842 });
        await expect(fromHttp.getPageSize(0)).rejects.toThrow(RangeError);
        await expect(fromHttp.getPageSize(4)).rejects.toThrow(RangeError);
      },
    );
  });

  it("computes page dimensions using /Rotate and CropBox semantics", async () => {
    const renderer = createPdfUnderlayRenderer({ workerSrc: TEST_WORKER_SRC });

    const rotated = await renderer.open(createRotated90Pdf());
    openedDocs.push(rotated);
    expect(await rotated.getPageSize(1)).toEqual({ width: 100, height: 200 });

    const cropped = await renderer.open(createCroppedPdf());
    openedDocs.push(cropped);
    expect(await cropped.getPageSize(1)).toEqual({ width: 200, height: 150 });

    const croppedRotated = await renderer.open(createCroppedRotated90Pdf());
    openedDocs.push(croppedRotated);
    expect(await croppedRotated.getPageSize(1)).toEqual({ width: 150, height: 200 });
  });

  it("classifies password-protected, corrupted, non-PDF, and load failures distinctly", async () => {
    const renderer = createPdfUnderlayRenderer({ workerSrc: TEST_WORKER_SRC });

    // 1. Password-protected PDF
    await expectUnderlayErrorCode(
      renderer.open(createPasswordProtectedPdf()),
      UnderlayRendererErrorCode.PASSWORD_REQUIRED,
    );

    // 2. Corrupted PDF (valid %PDF- header, broken structure, worker FormatError, or zero pages)
    await expectUnderlayErrorCode(
      renderer.open(createCorruptedPdf()),
      UnderlayRendererErrorCode.CORRUPTED,
    );
    await expectUnderlayErrorCode(
      renderer.open(createCorruptedEncryptPdf()),
      UnderlayRendererErrorCode.CORRUPTED,
    );
    await expectUnderlayErrorCode(
      renderer.open(createPdfFixture([])),
      UnderlayRendererErrorCode.CORRUPTED,
    );

    // 3. Not a PDF (plain text, PNG bytes, empty bytes, non-PDF data URL, HTTP 200 HTML)
    await expectUnderlayErrorCode(
      renderer.open(createNotPdfTextBytes()),
      UnderlayRendererErrorCode.NOT_PDF,
    );
    await expectUnderlayErrorCode(
      renderer.open(createNotPdfPngBytes()),
      UnderlayRendererErrorCode.NOT_PDF,
    );
    await expectUnderlayErrorCode(
      renderer.open(new Uint8Array(0)),
      UnderlayRendererErrorCode.NOT_PDF,
    );
    await expectUnderlayErrorCode(
      renderer.open(bytesToBase64DataUrl(createNotPdfTextBytes(), "text/plain")),
      UnderlayRendererErrorCode.NOT_PDF,
    );

    // 4. Load failures (HTTP 404, HTTP 500, network/CORS error, empty URL, malformed data URL)
    await withHttpServer(
      (reqUrl) => {
        if (reqUrl === "/missing.pdf") {
          return { status: 404, contentType: "text/plain", body: "Not Found" };
        }
        if (reqUrl === "/error.pdf") {
          return { status: 500, contentType: "text/plain", body: "Server Error" };
        }
        return {
          status: 200,
          contentType: "text/html",
          body: "<html><body>Not a PDF</body></html>",
        };
      },
      async (baseUrl) => {
        await expectUnderlayErrorCode(
          renderer.open(`${baseUrl}/html-page`),
          UnderlayRendererErrorCode.NOT_PDF,
        );
        await expectUnderlayErrorCode(
          renderer.open(`${baseUrl}/missing.pdf`),
          UnderlayRendererErrorCode.LOAD_FAILED,
        );
        await expectUnderlayErrorCode(
          renderer.open(`${baseUrl}/error.pdf`),
          UnderlayRendererErrorCode.LOAD_FAILED,
        );
      },
    );

    await expectUnderlayErrorCode(renderer.open("   "), UnderlayRendererErrorCode.LOAD_FAILED);
    await expectUnderlayErrorCode(
      renderer.open("data:application/pdf;base64"),
      UnderlayRendererErrorCode.LOAD_FAILED,
    );

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    try {
      await expectUnderlayErrorCode(
        renderer.open("https://cors-blocked.example.invalid/plan.pdf"),
        UnderlayRendererErrorCode.LOAD_FAILED,
      );
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      fetchSpy.mockRestore();
    }

    const abortController = new AbortController();
    abortController.abort();
    await expect(
      renderer.open(createSinglePagePdf(), { signal: abortController.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("renders full pages and regions with white background, scale, /Rotate 90, CropBox, and default OCG visibility", async () => {
    const renderer = createPdfUnderlayRenderer({ workerSrc: TEST_WORKER_SRC });

    // Full page at 2x scale over a pre-painted dark canvas -> white background + scaled red quadrant
    const singleDoc = await renderer.open(createSinglePagePdf());
    openedDocs.push(singleDoc);
    const fullCanvas = createTestCanvas(400, 200);
    const fullCtx = fullCanvas.getContext("2d");
    expect(fullCtx).not.toBeNull();
    fullCtx!.fillStyle = "#000000";
    fullCtx!.fillRect(0, 0, 400, 200);

    await singleDoc.renderPage({ page: 1, canvas: fullCanvas, scale: 2 });
    expect(readPixelRgba(fullCanvas, 100, 50)).toEqual([255, 0, 0, 255]);
    expect(readPixelRgba(fullCanvas, 300, 150)).toEqual([255, 255, 255, 255]);

    // Rotated 90 deg page: render only bottom-right quadrant { x: 50, y: 100, width: 50, height: 100 } at 2x
    const rotatedDoc = await renderer.open(createRotated90Pdf());
    openedDocs.push(rotatedDoc);
    const regionCanvas = createTestCanvas(100, 200);
    await rotatedDoc.renderPage({
      page: 1,
      canvas: regionCanvas,
      scale: 2,
      region: { x: 50, y: 100, width: 50, height: 100 },
    });
    expect(readPixelRgba(regionCanvas, 50, 100)).toEqual([255, 255, 0, 255]);

    // Region smaller than target canvas: region renders blue, outside region stays white (clipped)
    const clippedCanvas = createTestCanvas(160, 200);
    await rotatedDoc.renderPage({
      page: 1,
      canvas: clippedCanvas,
      scale: 2,
      region: { x: 0, y: 100, width: 50, height: 100 },
    });
    expect(readPixelRgba(clippedCanvas, 50, 100)).toEqual([0, 0, 255, 255]);
    expect(readPixelRgba(clippedCanvas, 130, 100)).toEqual([255, 255, 255, 255]);

    // CropBox excludes blue border outside CropBox and renders red top-left inside CropBox,
    // including when the canvas is larger than CropBox or region extends outside CropBox
    const croppedDoc = await renderer.open(createCroppedPdf());
    openedDocs.push(croppedDoc);
    const croppedCanvas = createTestCanvas(240, 190);
    await croppedDoc.renderPage({ page: 1, canvas: croppedCanvas, scale: 1 });
    expect(readPixelRgba(croppedCanvas, 25, 25)).toEqual([255, 0, 0, 255]);
    expect(readPixelRgba(croppedCanvas, 175, 125)).toEqual([255, 255, 255, 255]);
    expect(readPixelRgba(croppedCanvas, 220, 170)).toEqual([255, 255, 255, 255]);

    const overExtendedRegionCanvas = createTestCanvas(240, 170);
    await croppedDoc.renderPage({
      page: 1,
      canvas: overExtendedRegionCanvas,
      scale: 1,
      region: { x: -20, y: -10, width: 240, height: 170 },
    });
    expect(readPixelRgba(overExtendedRegionCanvas, 5, 5)).toEqual([255, 255, 255, 255]);
    expect(readPixelRgba(overExtendedRegionCanvas, 45, 35)).toEqual([255, 0, 0, 255]);
    expect(readPixelRgba(overExtendedRegionCanvas, 230, 165)).toEqual([255, 255, 255, 255]);

    // Default OCG visibility: ON layer renders green, OFF layer is omitted (stays white)
    const ocgPdf = createPdfFixture([
      {
        mediaBox: [0, 0, 200, 100],
        ocgs: [
          { name: "VisibleLayer", defaultVisible: true, content: "0 1 0 rg 0 0 100 100 re f" },
          { name: "HiddenLayer", defaultVisible: false, content: "0 0 1 rg 100 0 100 100 re f" },
        ],
      },
    ]);
    const ocgDoc = await renderer.open(ocgPdf);
    openedDocs.push(ocgDoc);
    const ocgCanvas = createTestCanvas(200, 100);
    await ocgDoc.renderPage({ page: 1, canvas: ocgCanvas, scale: 1 });
    expect(readPixelRgba(ocgCanvas, 50, 50)).toEqual([0, 255, 0, 255]);
    expect(readPixelRgba(ocgCanvas, 150, 50)).toEqual([255, 255, 255, 255]);
  });

  it("supports AbortSignal cancellation before and during render without writing to canvas after abort", async () => {
    const renderer = createPdfUnderlayRenderer({ workerSrc: TEST_WORKER_SRC });

    // Pre-aborted signal must not touch the target canvas at all
    const singleDoc = await renderer.open(createSinglePagePdf());
    openedDocs.push(singleDoc);
    const untouchedCanvas = createTestCanvas(100, 50);
    const untouchedCtx = untouchedCanvas.getContext("2d")!;
    untouchedCtx.fillStyle = "#123456";
    untouchedCtx.fillRect(0, 0, 100, 50);

    const preAborted = new AbortController();
    preAborted.abort();
    await expect(
      singleDoc.renderPage({
        page: 1,
        canvas: untouchedCanvas,
        scale: 0.5,
        signal: preAborted.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(readPixelRgba(untouchedCanvas, 10, 10)).toEqual([0x12, 0x34, 0x56, 255]);

    // Mid-render abort: heavy vector stream so multiple draw calls occur; abort mid-flight and
    // verify no further draw calls ever reach the target canvas after abort().
    const heavyDoc = await renderer.open(createHeavyVectorPdf());
    openedDocs.push(heavyDoc);

    const abortController = new AbortController();
    const spied = createDrawSpiedCanvas({
      width: 200,
      height: 100,
      triggerAtDrawCount: 5,
      isStopped: () => abortController.signal.aborted,
      onTrigger: () => abortController.abort(),
    });

    await expect(
      heavyDoc.renderPage({
        page: 1,
        canvas: spied.canvas,
        scale: 1,
        signal: abortController.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });

    // Wait a tick to ensure no delayed PDF.js chunk writes after rejection.
    await new Promise((resolve) => setTimeout(resolve, 25));

    expect(spied.getDrawsBeforeStop()).toBeGreaterThanOrEqual(5);
    expect(spied.getDrawsAfterStop()).toBe(0);
  });

  it("reclaims document and worker resources on dispose and failed open, and allows repeated dispose safely", async () => {
    const renderer = createPdfUnderlayRenderer({ workerSrc: TEST_WORKER_SRC });
    const destroyWorkerSpy = vi.spyOn(PDFWorker.prototype, "destroy");

    const doc = await renderer.open(createSinglePagePdf());
    expect(destroyWorkerSpy).not.toHaveBeenCalled();

    // Repeated concurrent and sequential dispose calls are safe and destroy the worker once
    await Promise.all([doc.dispose(), doc.dispose()]);
    await doc.dispose();
    expect(destroyWorkerSpy).toHaveBeenCalledTimes(1);

    const canvas = createTestCanvas(100, 50);
    await expect(doc.getPageSize(1)).rejects.toThrow(/disposed/i);
    await expect(doc.renderPage({ page: 1, canvas, scale: 1 })).rejects.toThrow(/disposed/i);

    // Failed open (e.g. password-protected or corrupted PDF) also destroys its worker once
    destroyWorkerSpy.mockClear();
    await expectUnderlayErrorCode(
      renderer.open(createPasswordProtectedPdf()),
      UnderlayRendererErrorCode.PASSWORD_REQUIRED,
    );
    expect(destroyWorkerSpy).toHaveBeenCalledTimes(1);

    // Disposing while a render is in-flight aborts rendering and stops writing to canvas
    const heavyDoc = await renderer.open(createHeavyVectorPdf());
    let disposedDuringRender = false;
    let disposeCallPromise: Promise<void> | undefined;
    const spied = createDrawSpiedCanvas({
      width: 200,
      height: 100,
      triggerAtDrawCount: 5,
      isStopped: () => disposedDuringRender,
      onTrigger: () => {
        disposedDuringRender = true;
        disposeCallPromise = Promise.resolve(heavyDoc.dispose());
      },
    });

    await expect(heavyDoc.renderPage({ page: 1, canvas: spied.canvas, scale: 1 })).rejects.toThrow(
      /disposed/i,
    );
    await disposeCallPromise;
    expect(spied.getDrawsBeforeStop()).toBeGreaterThanOrEqual(5);
    expect(spied.getDrawsAfterStop()).toBe(0);
  });
});
