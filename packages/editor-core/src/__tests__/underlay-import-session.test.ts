import { describe, expect, it, vi } from "vitest";

import {
  UNDERLAY_DATA_URL_WARNING_BYTES,
  UnderlayRendererError,
  UnderlayRendererErrorCode,
  createHeadlessEditor,
  createSetCanvasUnderlayCommand,
  createUnderlayImportSession,
  type UnderlayDocument,
  type UnderlayRenderer,
  type UploadUnderlay,
} from "../index";

function createFakeFile(name: string, content = "%PDF-1.4\n", sizeOverride?: number): File {
  const file = new File([content], name, { type: "application/pdf" });
  if (sizeOverride !== undefined) {
    Object.defineProperty(file, "size", { value: sizeOverride, configurable: true });
  }
  return file;
}

function createFakeDoc(options: {
  pageCount?: number;
  pageSizes?: Record<number, { width: number; height: number }>;
  onDispose?: () => void;
}): UnderlayDocument {
  return {
    pageCount: options.pageCount ?? 1,
    getPageSize: vi.fn(async (page: number) => {
      return options.pageSizes?.[page] ?? { width: 600, height: 400 };
    }),
    renderPage: vi.fn(async () => undefined),
    dispose: vi.fn(() => {
      options.onDispose?.();
    }),
  };
}

describe("createUnderlayImportSession", () => {
  it("opens single-page PDF, falls back to dataURL, applies underlay, and calls onApplied", async () => {
    const editor = createHeadlessEditor();
    const disposeSpy = vi.fn();
    const doc = createFakeDoc({
      pageCount: 1,
      pageSizes: { 1: { width: 300, height: 150 } },
      onDispose: disposeSpy,
    });
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () => doc),
    };
    const onApplied = vi.fn();

    const session = createUnderlayImportSession({
      getRenderer: () => renderer,
      getUploadUnderlay: () => undefined,
      isEditable: () => true,
      applyUnderlay: (input) => editor.execute(createSetCanvasUnderlayCommand(input)),
      onApplied,
    });

    const ok = await session.startImport(createFakeFile("plan.pdf", "%PDF-1.4\nabc"));

    expect(ok).toBe(true);
    expect(disposeSpy).toHaveBeenCalledOnce();
    expect(onApplied).toHaveBeenCalledOnce();
    const canvas = editor.getSnapshot().document.canvas;
    expect(canvas.sizeMode).toBe("fixed");
    expect(canvas.fixedSize).toEqual({ width: 400, height: 200 });
    expect(canvas.underlay).toMatchObject({
      kind: "pdf",
      page: 1,
      pageSize: { width: 300, height: 150 },
      width: 400,
      height: 200,
      opacity: 1,
      visible: true,
      fileName: "plan.pdf",
    });
    expect(canvas.underlay?.src.startsWith("data:application/pdf;base64,")).toBe(true);
    expect(session.getSnapshot()).toEqual({
      status: "idle",
      pendingPageSelection: null,
      error: null,
      notices: [],
    });
  });

  it("prompts for page selection on multi-page PDF and leaves document unchanged on cancel", async () => {
    const editor = createHeadlessEditor();
    const initialRev = editor.getSnapshot().documentRevision;
    const disposeSpy = vi.fn();
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () =>
        createFakeDoc({
          pageCount: 3,
          pageSizes: {
            1: { width: 100, height: 100 },
            2: { width: 150, height: 300 },
          },
          onDispose: disposeSpy,
        }),
      ),
    };
    const uploadUnderlay: UploadUnderlay = vi.fn(async () => ({ src: "res://floor-p2" }));

    const session = createUnderlayImportSession({
      getRenderer: () => renderer,
      getUploadUnderlay: () => uploadUnderlay,
      isEditable: () => true,
      applyUnderlay: (input) => editor.execute(createSetCanvasUnderlayCommand(input)),
    });

    const cancelPromise = session.startImport(createFakeFile("multi.pdf"));
    await vi.waitFor(() => {
      expect(session.getSnapshot().status).toBe("selecting-page");
    });
    expect(session.getSnapshot().pendingPageSelection).toEqual({
      fileName: "multi.pdf",
      pageCount: 3,
      defaultPage: 1,
    });

    session.cancelPageSelection();
    expect(await cancelPromise).toBe(false);
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(uploadUnderlay).not.toHaveBeenCalled();
    expect(editor.getSnapshot().documentRevision).toBe(initialRev);
    expect(editor.getSnapshot().document.canvas.underlay).toBeUndefined();

    const confirmPromise = session.startImport(createFakeFile("multi.pdf"));
    await vi.waitFor(() => {
      expect(session.getSnapshot().status).toBe("selecting-page");
    });
    session.confirmPage(2);
    expect(await confirmPromise).toBe(true);
    expect(uploadUnderlay).toHaveBeenCalledTimes(1);
    expect(editor.getSnapshot().document.canvas.underlay).toMatchObject({
      src: "res://floor-p2",
      page: 2,
      pageSize: { width: 150, height: 300 },
      width: 200,
      height: 400,
    });
  });

  it("emits non-blocking large-file warning over 10 MB only for dataURL fallback", async () => {
    const editor = createHeadlessEditor();
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () => createFakeDoc({ pageCount: 1 })),
    };

    const session = createUnderlayImportSession({
      getRenderer: () => renderer,
      getUploadUnderlay: () => undefined,
      isEditable: () => true,
      applyUnderlay: (input) => editor.execute(createSetCanvasUnderlayCommand(input)),
    });

    const ok = await session.startImport(
      createFakeFile("large.pdf", "%PDF-1.4\n", UNDERLAY_DATA_URL_WARNING_BYTES + 1),
    );
    expect(ok).toBe(true);
    expect(session.getSnapshot().notices).toEqual([{ code: "large-file" }]);
    expect(editor.getSnapshot().document.canvas.underlay?.fileName).toBe("large.pdf");
  });

  it("reports renderer and upload failures without mutating document, history, or revision", async () => {
    const editor = createHeadlessEditor();
    const initialRev = editor.getSnapshot().documentRevision;
    let openError: Error | null = new UnderlayRendererError(
      UnderlayRendererErrorCode.PASSWORD_REQUIRED,
    );
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () => {
        if (openError) throw openError;
        return createFakeDoc({ pageCount: 1 });
      }),
    };
    const uploadUnderlay: UploadUnderlay = vi.fn(async () => {
      throw new Error("HTTP 503");
    });

    const session = createUnderlayImportSession({
      getRenderer: () => renderer,
      getUploadUnderlay: () => uploadUnderlay,
      isEditable: () => true,
      applyUnderlay: (input) => editor.execute(createSetCanvasUnderlayCommand(input)),
    });

    expect(await session.startImport(createFakeFile("locked.pdf"))).toBe(false);
    expect(session.getSnapshot().error?.code).toBe("password-required");

    openError = new UnderlayRendererError(UnderlayRendererErrorCode.CORRUPTED);
    expect(await session.startImport(createFakeFile("broken.pdf"))).toBe(false);
    expect(session.getSnapshot().error?.code).toBe("corrupted");

    openError = new UnderlayRendererError(UnderlayRendererErrorCode.NOT_PDF);
    expect(await session.startImport(createFakeFile("note.txt"))).toBe(false);
    expect(session.getSnapshot().error?.code).toBe("not-pdf");

    openError = null;
    expect(await session.startImport(createFakeFile("plan.pdf"))).toBe(false);
    expect(session.getSnapshot().error).toEqual({
      code: "upload-failed",
      detail: "HTTP 503",
    });

    expect(editor.getSnapshot().documentRevision).toBe(initialRev);
    expect(editor.getSnapshot().capabilities.canUndo).toBe(false);
    expect(editor.getSnapshot().document.canvas.underlay).toBeUndefined();
  });

  it("ignores stale results when superseded by another import, cancelled, or disposed", async () => {
    const editor = createHeadlessEditor();
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () => createFakeDoc({ pageCount: 1 })),
    };

    const resolvers: Array<(value: { src: string }) => void> = [];
    const uploadUnderlay: UploadUnderlay = vi.fn(
      () =>
        new Promise<{ src: string }>((resolve) => {
          resolvers.push(resolve);
        }),
    );

    const session = createUnderlayImportSession({
      getRenderer: () => renderer,
      getUploadUnderlay: () => uploadUnderlay,
      isEditable: () => true,
      applyUnderlay: (input) => editor.execute(createSetCanvasUnderlayCommand(input)),
    });

    const first = session.startImport(createFakeFile("first.pdf"));
    await vi.waitFor(() => expect(resolvers).toHaveLength(1));

    const second = session.startImport(createFakeFile("second.pdf"));
    await vi.waitFor(() => expect(resolvers).toHaveLength(2));

    // Second finishes first, then stale first finishes late.
    resolvers[1]!({ src: "res://second" });
    expect(await second).toBe(true);
    resolvers[0]!({ src: "res://first" });
    expect(await first).toBe(false);

    expect(editor.getSnapshot().document.canvas.underlay?.src).toBe("res://second");

    // Third import is cancelled mid-upload (e.g., document switch / unmount).
    const third = session.startImport(createFakeFile("third.pdf"));
    await vi.waitFor(() => expect(resolvers).toHaveLength(3));
    session.dispose();
    resolvers[2]!({ src: "res://third" });
    expect(await third).toBe(false);
    expect(editor.getSnapshot().document.canvas.underlay?.src).toBe("res://second");
  });
});
