import {
  UnderlayRendererError,
  UnderlayRendererErrorCode,
  type UnderlayDocument,
  type UnderlayOpenOptions,
  type UnderlayRenderPageOptions,
  type UnderlayRenderRegion,
  type UnderlayRenderer,
  type UnderlaySize,
  type UnderlaySource,
} from "@ek-aiot/2d-editor-core";
import {
  GlobalWorkerOptions,
  InvalidPDFException,
  PDFWorker,
  PasswordException,
  RenderingCancelledException,
  VerbosityLevel,
  getDocument,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
} from "pdfjs-dist/legacy/build/pdf.mjs";

import { createAbortGuardedContext } from "./guardedCanvasContext";
import {
  createAbortError,
  hasPdfHeader,
  loadUnderlaySourceBytes,
  throwIfAborted,
} from "./sourceLoader";

const WHITE_BACKGROUND = "#ffffff";

/**
 * Worker-side parse/decode exception names in pdfjs-dist that indicate a corrupted PDF.
 * PDF.js MessageHandler wraps non-InvalidPDFException worker errors (such as FormatError)
 * inside UnknownErrorException with `details: "<ErrorName>: ..."`.
 */
const CORRUPTED_PDF_ERROR_NAMES = new Set<string>([
  "InvalidPDFException",
  "FormatError",
  "MissingDataException",
  "ParserEOFException",
  "XRefEntryException",
  "XRefParseException",
  "JpegError",
  "DNLMarkerError",
  "EOIMarkerError",
  "Jbig2Error",
  "JpxError",
]);

export interface CreatePdfUnderlayRendererOptions {
  /**
   * Explicit URL of the PDF.js worker module (e.g. via Vite `?url` import).
   * Must be provided by the host application; the package does not guess a path.
   */
  readonly workerSrc: string | URL;
}

function resolveWorkerSrc(options: CreatePdfUnderlayRendererOptions | undefined): string {
  if (!options || typeof options !== "object") {
    throw new TypeError("createPdfUnderlayRenderer requires options with a non-empty workerSrc");
  }
  const raw = options.workerSrc;
  const normalized =
    raw instanceof URL ? raw.href.trim() : typeof raw === "string" ? raw.trim() : "";
  if (normalized.length === 0) {
    throw new TypeError("createPdfUnderlayRenderer requires a non-empty workerSrc");
  }
  return normalized;
}

function isWrappedCorruptedPdfError(error: unknown, errorName: string | undefined): boolean {
  if (errorName !== "UnknownErrorException" || typeof error !== "object" || error === null) {
    return false;
  }
  const details = (error as { details?: unknown }).details;
  if (typeof details !== "string") {
    return false;
  }
  const wrappedName = details.split(":", 1)[0]?.trim();
  return wrappedName !== undefined && CORRUPTED_PDF_ERROR_NAMES.has(wrappedName);
}

function classifyPdfJsError(error: unknown): UnderlayRendererError {
  if (error instanceof UnderlayRendererError) {
    return error;
  }

  const errorName = error instanceof Error ? error.name : undefined;
  const errorMessage = error instanceof Error && error.message ? error.message : undefined;

  if (error instanceof PasswordException || errorName === "PasswordException") {
    return new UnderlayRendererError(
      UnderlayRendererErrorCode.PASSWORD_REQUIRED,
      errorMessage ?? "PDF document requires a password",
      { cause: error },
    );
  }

  if (
    error instanceof InvalidPDFException ||
    (errorName !== undefined && CORRUPTED_PDF_ERROR_NAMES.has(errorName)) ||
    isWrappedCorruptedPdfError(error, errorName)
  ) {
    return new UnderlayRendererError(
      UnderlayRendererErrorCode.CORRUPTED,
      errorMessage ?? "PDF document is corrupted",
      { cause: error },
    );
  }

  return new UnderlayRendererError(
    UnderlayRendererErrorCode.LOAD_FAILED,
    errorMessage ?? "Failed to open PDF document",
    { cause: error },
  );
}

async function destroyTaskAndWorker(
  loadingTask: PDFDocumentLoadingTask,
  worker: PDFWorker,
): Promise<void> {
  try {
    await loadingTask.destroy();
  } catch {
    // Ensure worker teardown still runs even if loadingTask.destroy() rejects.
  } finally {
    worker.destroy();
  }
}

function assertValidPage(page: number, pageCount: number): void {
  if (!Number.isInteger(page) || page < 1 || page > pageCount) {
    throw new RangeError(`PDF page ${page} is out of range (1..${pageCount})`);
  }
}

function assertValidRegion(region: UnderlayRenderRegion): void {
  if (
    !Number.isFinite(region.x) ||
    !Number.isFinite(region.y) ||
    !Number.isFinite(region.width) ||
    region.width <= 0 ||
    !Number.isFinite(region.height) ||
    region.height <= 0
  ) {
    throw new RangeError("Invalid render region: expected finite coordinates and positive size");
  }
}

function assertValidRenderOptions(options: UnderlayRenderPageOptions, pageCount: number): void {
  assertValidPage(options.page, pageCount);
  if (!Number.isFinite(options.scale) || options.scale <= 0) {
    throw new RangeError("Invalid render scale: expected a positive finite number");
  }
  if (!options.canvas || typeof options.canvas.getContext !== "function") {
    throw new TypeError("renderPage requires a valid HTMLCanvasElement");
  }
  if (options.region !== undefined) {
    assertValidRegion(options.region);
  }
}

function isRenderingCancelledError(error: unknown): boolean {
  return (
    error instanceof RenderingCancelledException ||
    (error instanceof Error && error.name === "RenderingCancelledException")
  );
}

function createPdfUnderlayDocument(
  pdfDocument: PDFDocumentProxy,
  loadingTask: PDFDocumentLoadingTask,
  worker: PDFWorker,
): UnderlayDocument {
  const pageCount = pdfDocument.numPages;
  const activeRenders = new Set<() => void>();
  let disposed = false;
  let disposePromise: Promise<void> | null = null;

  function assertNotDisposed(): void {
    if (disposed) {
      throw new Error("PDF underlay document has been disposed");
    }
  }

  return {
    pageCount,

    async getPageSize(page: number): Promise<UnderlaySize> {
      assertNotDisposed();
      assertValidPage(page, pageCount);
      let pdfPage;
      try {
        pdfPage = await pdfDocument.getPage(page);
      } catch (error) {
        assertNotDisposed();
        throw classifyPdfJsError(error);
      }
      assertNotDisposed();
      const viewport = pdfPage.getViewport({ scale: 1 });
      if (
        !Number.isFinite(viewport.width) ||
        viewport.width <= 0 ||
        !Number.isFinite(viewport.height) ||
        viewport.height <= 0
      ) {
        throw new UnderlayRendererError(
          UnderlayRendererErrorCode.CORRUPTED,
          `Invalid PDF page dimensions on page ${page}`,
        );
      }
      return {
        width: viewport.width,
        height: viewport.height,
      };
    },

    async renderPage(options: UnderlayRenderPageOptions): Promise<void> {
      const { signal, canvas, scale, region, page } = options;
      throwIfAborted(signal);
      assertNotDisposed();
      assertValidRenderOptions(options, pageCount);

      let pdfPage;
      try {
        pdfPage = await pdfDocument.getPage(page);
      } catch (error) {
        throwIfAborted(signal);
        assertNotDisposed();
        throw classifyPdfJsError(error);
      }
      throwIfAborted(signal);
      assertNotDisposed();

      const targetCtx = canvas.getContext("2d");
      if (!targetCtx) {
        throw new Error("Unable to acquire 2D rendering context from target canvas");
      }

      throwIfAborted(signal);

      const offsetX = region ? -region.x * scale : 0;
      const offsetY = region ? -region.y * scale : 0;
      const viewport = pdfPage.getViewport({
        scale,
        offsetX,
        offsetY,
      });

      let cancelled = false;
      const guarded = createAbortGuardedContext(targetCtx, () => cancelled || disposed);

      targetCtx.save();
      targetCtx.setTransform(1, 0, 0, 1, 0, 0);
      targetCtx.fillStyle = WHITE_BACKGROUND;
      targetCtx.fillRect(0, 0, canvas.width, canvas.height);

      // Always clip to the rotated CropBox viewport so MediaBox content outside CropBox never leaks.
      targetCtx.beginPath();
      targetCtx.rect(offsetX, offsetY, viewport.width, viewport.height);
      targetCtx.clip();

      if (region) {
        targetCtx.beginPath();
        targetCtx.rect(0, 0, region.width * scale, region.height * scale);
        targetCtx.clip();
      }

      // Omit optionalContentConfigPromise so PDF.js renders using the PDF's default OCG layer visibility.
      const renderTask = pdfPage.render({
        canvas: null,
        canvasContext: guarded.context,
        viewport,
        background: WHITE_BACKGROUND,
      });

      const cancelRender = (): void => {
        if (cancelled) return;
        cancelled = true;
        renderTask.cancel();
      };

      activeRenders.add(cancelRender);
      signal?.addEventListener("abort", cancelRender, { once: true });
      if (signal?.aborted || disposed) {
        cancelRender();
      }

      try {
        await renderTask.promise;
        throwIfAborted(signal);
        assertNotDisposed();
      } catch (error) {
        throwIfAborted(signal);
        assertNotDisposed();
        if (cancelled || isRenderingCancelledError(error)) {
          throw createAbortError(signal?.reason);
        }
        throw classifyPdfJsError(error);
      } finally {
        signal?.removeEventListener("abort", cancelRender);
        activeRenders.delete(cancelRender);
        guarded.unwind();
        targetCtx.restore();
      }
    },

    dispose(): Promise<void> {
      if (disposePromise) {
        return disposePromise;
      }
      disposed = true;
      for (const cancelRender of activeRenders) {
        cancelRender();
      }
      activeRenders.clear();
      disposePromise = destroyTaskAndWorker(loadingTask, worker);
      return disposePromise;
    },
  };
}

export function createPdfUnderlayRenderer(
  options: CreatePdfUnderlayRendererOptions,
): UnderlayRenderer {
  const workerSrc = resolveWorkerSrc(options);

  return {
    async open(
      source: UnderlaySource,
      openOptions?: UnderlayOpenOptions,
    ): Promise<UnderlayDocument> {
      const signal = openOptions?.signal;
      const bytes = await loadUnderlaySourceBytes(source, signal);
      throwIfAborted(signal);

      if (!hasPdfHeader(bytes)) {
        throw new UnderlayRendererError(
          UnderlayRendererErrorCode.NOT_PDF,
          "Source does not contain a PDF header",
        );
      }

      GlobalWorkerOptions.workerSrc = workerSrc;
      const worker = new PDFWorker({ verbosity: VerbosityLevel.ERRORS });
      const loadingTask = getDocument({
        data: bytes,
        worker,
        verbosity: VerbosityLevel.ERRORS,
        disableWorkerRendering: true,
      });

      let cleanupPromise: Promise<void> | null = null;
      const cleanup = (): Promise<void> => {
        cleanupPromise ??= destroyTaskAndWorker(loadingTask, worker);
        return cleanupPromise;
      };

      const onAbort = (): void => {
        void cleanup();
      };
      signal?.addEventListener("abort", onAbort, { once: true });

      try {
        const pdfDocument = await loadingTask.promise;
        if (signal?.aborted) {
          await cleanup();
          throw createAbortError(signal.reason);
        }
        if (!Number.isInteger(pdfDocument.numPages) || pdfDocument.numPages < 1) {
          await cleanup();
          throw new UnderlayRendererError(
            UnderlayRendererErrorCode.CORRUPTED,
            "PDF document contains no pages",
          );
        }
        return createPdfUnderlayDocument(pdfDocument, loadingTask, worker);
      } catch (error) {
        await cleanup();
        throwIfAborted(signal);
        throw classifyPdfJsError(error);
      } finally {
        signal?.removeEventListener("abort", onAbort);
      }
    },
  };
}
