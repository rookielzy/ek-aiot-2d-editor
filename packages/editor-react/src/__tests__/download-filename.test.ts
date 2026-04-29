import { beforeEach, describe, expect, it, vi } from "vitest";

import { downloadBlob, downloadJson } from "../utils/download";
import { buildExportFilename, buildPngFilename } from "../utils/filename";

type AnchorClickRecord = {
  href: string;
  download: string;
};

describe("editor-react download and filename utilities", () => {
  let createdBlobs: Blob[] = [];
  let clickRecords: AnchorClickRecord[] = [];

  beforeEach(() => {
    createdBlobs = [];
    clickRecords = [];

    vi.stubGlobal("URL", {
      createObjectURL: vi.fn((blob: Blob) => {
        createdBlobs.push(blob);
        return `blob:mock-${createdBlobs.length}`;
      }),
      revokeObjectURL: vi.fn(),
    });

    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
      const element = document.createElementNS("http://www.w3.org/1999/xhtml", tagName);
      if (tagName.toLowerCase() === "a") {
        Object.defineProperty(element, "click", {
          configurable: true,
          value: vi.fn(() => {
            const anchor = element as HTMLAnchorElement;
            clickRecords.push({
              href: anchor.href,
              download: anchor.download,
            });
          }),
        });
      }
      return element as HTMLElement;
    });
  });

  it("downloadJson 创建 JSON Blob、点击临时 anchor 并释放 object URL", async () => {
    downloadJson("doc.json", '{"ok":true}');

    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-1");
    expect(clickRecords).toEqual([{ href: "blob:mock-1", download: "doc.json" }]);
    expect(createdBlobs[0]?.type).toBe("application/json;charset=utf-8");
    await expect(createdBlobs[0]?.text()).resolves.toBe('{"ok":true}');
  });

  it("downloadBlob 使用传入 Blob，并且连续下载都会 revoke", () => {
    const first = new Blob(["a"], { type: "text/plain" });
    const second = new Blob(["b"], { type: "image/png" });

    downloadBlob("a.txt", first);
    downloadBlob("b.png", second);

    expect(createdBlobs).toEqual([first, second]);
    expect(clickRecords).toEqual([
      { href: "blob:mock-1", download: "a.txt" },
      { href: "blob:mock-2", download: "b.png" },
    ]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-1");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-2");
  });

  it("filename helpers 使用固定前缀并替换 ISO timestamp 中的冒号", () => {
    const now = new Date("2026-04-28T01:02:03.004Z");

    expect(buildExportFilename(now)).toBe(
      "ek-aiot-2d-editor.schema1.2026-04-28T01-02-03.004Z.json",
    );
    expect(buildPngFilename(now)).toBe("ek-aiot-2d-editor.2026-04-28T01-02-03.004Z.png");
  });
});
