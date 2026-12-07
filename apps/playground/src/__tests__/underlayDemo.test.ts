import { describe, expect, it } from "vitest";

import { parseEditorDocumentJson } from "@ek-aiot/2d-editor-core";
import sampleFloorplanRaw from "../../public/sample-floorplan.pdf?raw";
import {
  SAMPLE_FLOORPLAN_PDF_URL,
  createDemoUnderlayHostStorage,
  createSampleFloorplanDocument,
} from "../../../shared/underlayDemo";

describe("playground sample floorplan demo", () => {
  it("produces a valid schema v3 document with sample PDF underlay", () => {
    const doc = createSampleFloorplanDocument({
      deviceId: "DEMO_1",
      deviceName: "1# 冷水主机",
      tempInPropertyId: "temp_in",
      tempOutPropertyId: "temp_out",
    });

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
});
