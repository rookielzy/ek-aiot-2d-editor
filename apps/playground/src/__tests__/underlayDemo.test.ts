import { describe, expect, it, vi } from "vitest";

import { parseEditorDocumentJson } from "@ek-aiot/2d-editor-core";
import sampleFloorplanRaw from "../../public/sample-floorplan.pdf?raw";
import cadA3Raw from "../../public/cad-a3-landscape-chiller-plant.pdf?raw";
import cadA0Raw from "../../public/cad-a0-rotated-campus-plant.pdf?raw";
import {
  BROKEN_UNDERLAY_PDF_SAMPLE,
  CAD_A0_ROTATED_PDF_SAMPLE,
  CAD_A3_LANDSCAPE_PDF_SAMPLE,
  SAMPLE_FLOORPLAN_PDF_URL,
  createBrokenUnderlayDocument,
  createDemoUnderlayHostStorage,
  createSampleFloorplanDocument,
  dispatchDemoUnderlayPdfFile,
} from "../../../shared/underlayDemo";

describe("playground sample floorplan demo", () => {
  it("produces a valid schema v5 document with sample PDF underlay", () => {
    const doc = createSampleFloorplanDocument();

    const parsed = parseEditorDocumentJson(JSON.stringify(doc));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.canvas.underlay).toMatchObject({
      kind: "pdf",
      src: SAMPLE_FLOORPLAN_PDF_URL,
      page: 1,
      pageSize: { width: 842, height: 595 },
      width: 1123,
      height: 793,
      fileName: "sample-floorplan.pdf",
    });
    expect(parsed.value.nodes).toHaveLength(3);
    expect(parsed.value.dataSources.bindings["floorplan-chiller-01"]).toEqual({
      nodeId: "floorplan-chiller-01",
      connectionId: "local-iot-mock",
      deviceId: "chiller-1",
    });
    expect(parsed.value.nodes[0]?.businessData.dataBindings).toMatchObject([
      { propertyId: "returnTemp" },
      { propertyId: "supplyTemp" },
    ]);
  });

  it("ships a valid two-page sample-floorplan.pdf in public/", () => {
    expect(sampleFloorplanRaw.startsWith("%PDF-1.4\n")).toBe(true);
    expect(sampleFloorplanRaw).toContain("/Count 2");
    expect(sampleFloorplanRaw).toContain("%%EOF");
  });

  it("stores and resolves uploaded PDF bytes in demo host storage", async () => {
    const storage = createDemoUnderlayHostStorage();
    const file = new File(["%PDF-1.4\ndemo"], "floor.pdf", { type: "application/pdf" });
    const uploaded = await storage.uploadUnderlay(file);
    expect(uploaded.src).toContain("playground-underlay://");

    const resolved = await storage.resolveUnderlaySrc(uploaded.src);
    expect(resolved).toBeInstanceOf(ArrayBuffer);
    expect(new TextDecoder().decode(resolved as ArrayBuffer)).toBe("%PDF-1.4\ndemo");
    expect(await storage.resolveUnderlaySrc("/sample-floorplan.pdf")).toBe("/sample-floorplan.pdf");
  });

  it("ships valid A3 landscape and rotated A0 CAD PDF acceptance samples in public/", () => {
    expect(cadA3Raw.startsWith("%PDF-1.4\n")).toBe(true);
    expect(cadA3Raw).toContain("/Count 2");
    expect(cadA3Raw).toContain("1190.55 841.89");
    expect(cadA3Raw).toContain("%%EOF");

    expect(cadA0Raw.startsWith("%PDF-1.4\n")).toBe(true);
    expect(cadA0Raw).toContain("/Rotate 90");
    expect(cadA0Raw).toContain("/CropBox [50 50 2434 3420]");
    expect(cadA0Raw).toContain("%%EOF");
  });

  it("produces a valid schema v5 document with a broken underlay URL for recovery acceptance", () => {
    const doc = createBrokenUnderlayDocument();
    const parsed = parseEditorDocumentJson(JSON.stringify(doc));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.canvas.underlay).toMatchObject({
      kind: "pdf",
      fileName: BROKEN_UNDERLAY_PDF_SAMPLE.fileName,
      width: 1587,
      height: 1123,
    });
    expect(parsed.value.canvas.underlay?.src).toBe(BROKEN_UNDERLAY_PDF_SAMPLE.url);
  });

  it("dispatches a fetched PDF File onto the real underlay file input", async () => {
    const input = document.createElement("input");
    input.type = "file";
    input.dataset.testid = "underlay-file-input";
    document.body.appendChild(input);

    const onChange = vi.fn();
    input.addEventListener("change", onChange);

    const fetchMock = vi.fn(async () => ({
      ok: true,
      arrayBuffer: async () => new TextEncoder().encode("%PDF-1.4\n%test").buffer,
    }));
    vi.stubGlobal("fetch", fetchMock);

    try {
      const dispatched = await dispatchDemoUnderlayPdfFile(CAD_A3_LANDSCAPE_PDF_SAMPLE);
      expect(dispatched).toBe(true);
      expect(fetchMock).toHaveBeenCalledWith(CAD_A3_LANDSCAPE_PDF_SAMPLE.url);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(input.files?.[0]?.name).toBe(CAD_A3_LANDSCAPE_PDF_SAMPLE.fileName);
      expect(CAD_A0_ROTATED_PDF_SAMPLE.fileName).toBe("cad-a0-rotated-campus-plant.pdf");
    } finally {
      input.remove();
    }
  });
});
