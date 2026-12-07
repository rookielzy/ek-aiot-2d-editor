import type {
  DocumentCommandExecutionResult,
  SetCanvasUnderlayCommandOutput,
  SetCanvasUnderlayInput,
} from "../commands";
import {
  UnderlayRendererError,
  UnderlayRendererErrorCode,
  isUnderlayRendererError,
  type UnderlayDocument,
  type UnderlayRenderer,
  type UploadUnderlay,
} from "./rendererPort";

/** 退回内嵌 dataURL 时触发非阻断体积提示的阈值（10 MB）。 */
export const UNDERLAY_DATA_URL_WARNING_BYTES = 10 * 1024 * 1024;

export type UnderlayImportErrorCode =
  | UnderlayRendererErrorCode
  | "upload-failed"
  | "read-failed"
  | "command-failed";

export interface UnderlayImportPendingPageSelection {
  readonly fileName: string;
  readonly pageCount: number;
  readonly defaultPage: number;
}

export type UnderlayImportNotice =
  | { readonly code: "large-file" }
  | { readonly code: "out-of-bounds"; readonly count: number };

export interface UnderlayImportError {
  readonly code: UnderlayImportErrorCode;
  readonly detail?: string;
}

export interface UnderlayImportFeedbackMessages {
  readonly underlayErrorPasswordRequired: string;
  readonly underlayErrorCorrupted: string;
  readonly underlayErrorNotPdf: string;
  readonly underlayErrorLoadFailed: string;
  readonly underlayErrorUploadFailed: string;
  readonly underlayErrorReadFailed: string;
  readonly underlayLargeFileWarning: string;
  readonly underlayOutOfBoundsWarning: string;
}

export function formatUnderlayImportError(
  error: UnderlayImportError,
  messages: UnderlayImportFeedbackMessages,
): string {
  switch (error.code) {
    case "password-required":
      return messages.underlayErrorPasswordRequired;
    case "corrupted":
      return messages.underlayErrorCorrupted;
    case "not-pdf":
      return messages.underlayErrorNotPdf;
    case "upload-failed":
      return error.detail
        ? `${messages.underlayErrorUploadFailed} (${error.detail})`
        : messages.underlayErrorUploadFailed;
    case "read-failed":
      return error.detail
        ? `${messages.underlayErrorReadFailed} (${error.detail})`
        : messages.underlayErrorReadFailed;
    case "command-failed":
      return error.detail
        ? `${messages.underlayErrorLoadFailed} (${error.detail})`
        : messages.underlayErrorLoadFailed;
    case "load-failed":
    default:
      return messages.underlayErrorLoadFailed;
  }
}

export function formatUnderlayImportNotice(
  notice: UnderlayImportNotice,
  messages: UnderlayImportFeedbackMessages,
): string {
  if (notice.code === "large-file") return messages.underlayLargeFileWarning;
  return messages.underlayOutOfBoundsWarning.replace("{count}", String(notice.count));
}

export interface UnderlayImportSnapshot {
  readonly status: "idle" | "opening" | "selecting-page" | "uploading";
  readonly pendingPageSelection: UnderlayImportPendingPageSelection | null;
  readonly error: UnderlayImportError | null;
  readonly notices: readonly UnderlayImportNotice[];
}

export interface CreateUnderlayImportSessionOptions {
  readonly getRenderer: () => UnderlayRenderer | null | undefined;
  readonly getUploadUnderlay: () => UploadUnderlay | null | undefined;
  readonly isEditable: () => boolean;
  readonly applyUnderlay: (
    input: SetCanvasUnderlayInput,
  ) => DocumentCommandExecutionResult<SetCanvasUnderlayCommandOutput> | undefined;
  readonly onApplied?: () => void;
}

export interface UnderlayImportSession {
  readonly getSnapshot: () => UnderlayImportSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  readonly startImport: (file: File) => Promise<boolean>;
  readonly confirmPage: (page: number) => void;
  readonly cancelPageSelection: () => void;
  readonly cancelInFlight: () => void;
  readonly clearFeedback: () => void;
  readonly dispose: () => void;
}

const BASE64_CHUNK_SIZE = 0x8000;

function readErrorDetail(error: unknown): string | undefined {
  if (error instanceof Error) {
    const trimmed = error.message.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
}

async function readFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === "function") {
    return new Uint8Array(await file.arrayBuffer());
  }
  return await new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error("Failed to read file bytes"));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file bytes"));
    reader.readAsArrayBuffer(file);
  });
}

function encodePdfBytesToDataUrl(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_SIZE) {
    const slice = bytes.subarray(offset, Math.min(offset + BASE64_CHUNK_SIZE, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return `data:application/pdf;base64,${btoa(binary)}`;
}

function safeDisposeDocument(doc: UnderlayDocument | null): void {
  if (!doc) return;
  try {
    const result = doc.dispose();
    if (result && typeof (result as Promise<void>).catch === "function") {
      void (result as Promise<void>).catch(() => undefined);
    }
  } catch {
    // Disposal errors must never break import cancellation or shell unmount.
  }
}

function freezeSnapshot(snapshot: UnderlayImportSnapshot): UnderlayImportSnapshot {
  return Object.freeze({
    status: snapshot.status,
    pendingPageSelection: snapshot.pendingPageSelection
      ? Object.freeze({ ...snapshot.pendingPageSelection })
      : null,
    error: snapshot.error ? Object.freeze({ ...snapshot.error }) : null,
    notices: Object.freeze(snapshot.notices.map((notice) => Object.freeze({ ...notice }))),
  });
}

const INITIAL_SNAPSHOT = freezeSnapshot({
  status: "idle",
  pendingPageSelection: null,
  error: null,
  notices: [],
});

export function createUnderlayImportSession(
  options: CreateUnderlayImportSessionOptions,
): UnderlayImportSession {
  let snapshot: UnderlayImportSnapshot = INITIAL_SNAPSHOT;
  const listeners = new Set<() => void>();

  let runId = 0;
  let disposed = false;
  let activeAbortController: AbortController | null = null;
  let activeDocument: UnderlayDocument | null = null;
  let pendingPageResolver: {
    readonly runId: number;
    readonly pageCount: number;
    readonly resolve: (page: number | null) => void;
  } | null = null;

  function notify(): void {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        // Subscriber errors must not break import state transitions.
      }
    }
  }

  function setSnapshot(next: UnderlayImportSnapshot): void {
    snapshot = freezeSnapshot(next);
    notify();
  }

  function releasePendingPageSelection(page: number | null): void {
    const pending = pendingPageResolver;
    if (!pending) return;
    pendingPageResolver = null;
    pending.resolve(page);
  }

  function abortActiveRun(resetToIdle: boolean): void {
    runId += 1;
    releasePendingPageSelection(null);
    if (activeAbortController) {
      const controller = activeAbortController;
      activeAbortController = null;
      controller.abort();
    }
    if (activeDocument) {
      const doc = activeDocument;
      activeDocument = null;
      safeDisposeDocument(doc);
    }
    if (resetToIdle && (snapshot.status !== "idle" || snapshot.pendingPageSelection !== null)) {
      setSnapshot({
        status: "idle",
        pendingPageSelection: null,
        error: snapshot.error,
        notices: snapshot.notices,
      });
    }
  }

  async function startImport(file: File): Promise<boolean> {
    if (disposed || !options.isEditable()) return false;
    const renderer = options.getRenderer();
    if (!renderer) return false;

    abortActiveRun(false);
    const currentRunId = ++runId;
    const abortController = new AbortController();
    activeAbortController = abortController;
    let openedDoc: UnderlayDocument | null = null;

    const isCurrent = (): boolean =>
      !disposed &&
      currentRunId === runId &&
      !abortController.signal.aborted &&
      options.isEditable();

    setSnapshot({
      status: "opening",
      pendingPageSelection: null,
      error: null,
      notices: [],
    });

    try {
      let bytes: Uint8Array;
      try {
        bytes = await readFileBytes(file);
      } catch (error) {
        if (!isCurrent()) return false;
        setSnapshot({
          status: "idle",
          pendingPageSelection: null,
          error: { code: "read-failed", detail: readErrorDetail(error) },
          notices: [],
        });
        return false;
      }
      if (!isCurrent()) return false;

      openedDoc = await renderer.open(bytes.slice(), { signal: abortController.signal });
      if (!isCurrent()) return false;
      activeDocument = openedDoc;

      if (!Number.isInteger(openedDoc.pageCount) || openedDoc.pageCount < 1) {
        throw new UnderlayRendererError(
          UnderlayRendererErrorCode.CORRUPTED,
          "PDF document has no valid pages",
        );
      }

      let selectedPage = 1;
      if (openedDoc.pageCount > 1) {
        const pageCount = openedDoc.pageCount;
        const pagePromise = new Promise<number | null>((resolve) => {
          pendingPageResolver = { runId: currentRunId, pageCount, resolve };
        });
        setSnapshot({
          status: "selecting-page",
          pendingPageSelection: {
            fileName: file.name,
            pageCount,
            defaultPage: 1,
          },
          error: null,
          notices: [],
        });
        const chosen = await pagePromise;
        if (!isCurrent()) return false;
        if (chosen === null) {
          setSnapshot(INITIAL_SNAPSHOT);
          return false;
        }
        selectedPage = chosen;
      }

      const pageSize = await openedDoc.getPageSize(selectedPage);
      if (!isCurrent()) return false;
      if (
        !pageSize ||
        typeof pageSize.width !== "number" ||
        !Number.isFinite(pageSize.width) ||
        pageSize.width <= 0 ||
        typeof pageSize.height !== "number" ||
        !Number.isFinite(pageSize.height) ||
        pageSize.height <= 0
      ) {
        throw new UnderlayRendererError(
          UnderlayRendererErrorCode.CORRUPTED,
          "Invalid PDF page size",
        );
      }

      // Free import-time PDF document & worker before uploading / rendering on stage.
      const docToDispose = openedDoc;
      openedDoc = null;
      if (activeDocument === docToDispose) activeDocument = null;
      safeDisposeDocument(docToDispose);

      setSnapshot({
        status: "uploading",
        pendingPageSelection: null,
        error: null,
        notices: [],
      });

      const notices: UnderlayImportNotice[] = [];
      const uploadUnderlay = options.getUploadUnderlay();
      let src: string;
      if (uploadUnderlay) {
        try {
          const uploaded = await uploadUnderlay(file);
          if (!isCurrent()) return false;
          if (!uploaded || typeof uploaded.src !== "string" || uploaded.src.trim().length === 0) {
            throw new Error("uploadUnderlay must return a non-empty src");
          }
          src = uploaded.src;
        } catch (error) {
          if (!isCurrent()) return false;
          setSnapshot({
            status: "idle",
            pendingPageSelection: null,
            error: { code: "upload-failed", detail: readErrorDetail(error) },
            notices: [],
          });
          return false;
        }
      } else {
        if (file.size > UNDERLAY_DATA_URL_WARNING_BYTES) {
          notices.push({ code: "large-file" });
        }
        src = encodePdfBytesToDataUrl(bytes);
        if (!isCurrent()) return false;
      }

      const trimmedFileName = file.name.trim();
      const result = options.applyUnderlay({
        src,
        page: selectedPage,
        pageSize: { width: pageSize.width, height: pageSize.height },
        ...(trimmedFileName.length > 0 ? { fileName: file.name } : {}),
      });
      if (!isCurrent()) return false;
      if (!result) {
        setSnapshot(INITIAL_SNAPSHOT);
        return false;
      }
      if (result.status === "failed") {
        setSnapshot({
          status: "idle",
          pendingPageSelection: null,
          error: { code: "command-failed", detail: result.message },
          notices: [],
        });
        return false;
      }

      if (
        result.status === "changed" &&
        result.output &&
        result.output.outOfBoundsNodeIds.length > 0
      ) {
        notices.push({ code: "out-of-bounds", count: result.output.outOfBoundsNodeIds.length });
      }
      setSnapshot({
        status: "idle",
        pendingPageSelection: null,
        error: null,
        notices,
      });
      options.onApplied?.();
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      const code: UnderlayImportErrorCode = isUnderlayRendererError(error)
        ? error.code
        : UnderlayRendererErrorCode.LOAD_FAILED;
      setSnapshot({
        status: "idle",
        pendingPageSelection: null,
        error: { code, detail: readErrorDetail(error) },
        notices: [],
      });
      return false;
    } finally {
      if (openedDoc) {
        const docToDispose = openedDoc;
        openedDoc = null;
        if (activeDocument === docToDispose) activeDocument = null;
        safeDisposeDocument(docToDispose);
      }
      if (activeAbortController === abortController) {
        activeAbortController = null;
      }
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      if (disposed) return () => undefined;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    startImport,
    confirmPage: (page) => {
      const pending = pendingPageResolver;
      if (!pending || disposed || !options.isEditable()) return;
      if (!Number.isInteger(page) || page < 1 || page > pending.pageCount) return;
      setSnapshot({
        status: "opening",
        pendingPageSelection: null,
        error: null,
        notices: [],
      });
      releasePendingPageSelection(page);
    },
    cancelPageSelection: () => {
      if (!pendingPageResolver) return;
      setSnapshot(INITIAL_SNAPSHOT);
      releasePendingPageSelection(null);
    },
    cancelInFlight: () => {
      abortActiveRun(true);
    },
    clearFeedback: () => {
      if (snapshot.error === null && snapshot.notices.length === 0) return;
      setSnapshot({
        status: snapshot.status,
        pendingPageSelection: snapshot.pendingPageSelection,
        error: null,
        notices: [],
      });
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      abortActiveRun(false);
      listeners.clear();
    },
  };
}
