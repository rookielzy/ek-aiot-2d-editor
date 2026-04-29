import { describe, expect, it } from "vitest";

import {
  MATERIAL_DND_MIME_TYPE,
  getMaterialDragPayload,
  setMaterialDragPayload,
} from "../utils/materialDnd";

function createMockDataTransfer(): DataTransfer {
  const store = new Map<string, string>();
  const dataTransfer = {
    effectAllowed: "none",
    setData: (format: string, data: string) => {
      store.set(format, String(data));
    },
    getData: (format: string) => {
      return store.get(format) ?? "";
    },
  };

  return dataTransfer as unknown as DataTransfer;
}

describe("editor-react materialDnd", () => {
  it("setMaterialDragPayload 写入自定义 MIME + text/plain，并标记 copy", () => {
    const dataTransfer = createMockDataTransfer();

    setMaterialDragPayload({ dataTransfer, materialType: "basic_rect" });

    expect(dataTransfer.getData(MATERIAL_DND_MIME_TYPE)).toBe("basic_rect");
    expect(dataTransfer.getData("text/plain")).toBe("basic_rect");
    expect(dataTransfer.effectAllowed).toBe("copy");
  });

  it("getMaterialDragPayload 只读取自定义 MIME；缺失/空白返回 null", () => {
    const dataTransfer = createMockDataTransfer();
    expect(getMaterialDragPayload(dataTransfer)).toBeNull();

    dataTransfer.setData("text/plain", "basic_rect");
    expect(getMaterialDragPayload(dataTransfer)).toBeNull();

    dataTransfer.setData(MATERIAL_DND_MIME_TYPE, "   ");
    expect(getMaterialDragPayload(dataTransfer)).toBeNull();

    dataTransfer.setData(MATERIAL_DND_MIME_TYPE, "basic_rect");
    expect(getMaterialDragPayload(dataTransfer)).toEqual({ materialType: "basic_rect" });
  });
});
