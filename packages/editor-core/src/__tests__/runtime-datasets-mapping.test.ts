import { describe, expect, it } from "vitest";

import {
  findRuntimeDatasetKeyConflicts,
  mergeRuntimeDatasetBindingValues,
  type RuntimeDatasetMappedValues,
} from "../runtime/datasets/conflicts";
import { mapRuntimeDatasetResponse as mapResponse } from "../runtime/datasets/mapping";
import type { RuntimeHttpDataset } from "../types/schema";

function buildDataset(mapping: RuntimeHttpDataset["mapping"]): Pick<RuntimeHttpDataset, "mapping"> {
  return { mapping };
}

describe("runtime dataset mapping", () => {
  it("v1 snapshot 和 patch 复用现有 bindingValues 语义", () => {
    const dataset = buildDataset({ mode: "v1" });

    const snapshot = mapResponse({
      dataset,
      text: JSON.stringify({
        v: 1,
        kind: "snapshot",
        values: { "dev-1:temp": 25 },
      }),
      currentValues: { "dev-1:old": 1 },
    });
    expect(snapshot).toEqual({ ok: true, values: { "dev-1:temp": 25 } });

    const patch = mapResponse({
      dataset,
      text: JSON.stringify({
        v: 1,
        kind: "patch",
        values: { "dev-1:hum": 60 },
      }),
      currentValues: { "dev-1:temp": 25 },
    });
    expect(patch).toEqual({ ok: true, values: { "dev-1:temp": 25, "dev-1:hum": 60 } });
  });

  it("object mapping 从对象路径读取 bindingValues", () => {
    const result = mapResponse({
      dataset: buildDataset({ mode: "object", objectPath: "data.values" }),
      text: JSON.stringify({
        data: {
          values: {
            "dev-1:temp": 25.5,
            "dev-1:online": true,
            "dev-1:label": "ok",
            "dev-1:empty": null,
          },
        },
      }),
    });

    expect(result).toEqual({
      ok: true,
      values: {
        "dev-1:temp": 25.5,
        "dev-1:online": true,
        "dev-1:label": "ok",
        "dev-1:empty": null,
      },
    });
  });

  it("array mapping 从数组路径和字段读取 bindingValues", () => {
    const result = mapResponse({
      dataset: buildDataset({
        mode: "array",
        arrayPath: "data.items",
        keyField: "binding.key",
        valueField: "reading.value",
      }),
      text: JSON.stringify({
        data: {
          items: [
            { binding: { key: "dev-1:temp" }, reading: { value: 25 } },
            { binding: { key: "dev-1:online" }, reading: { value: false } },
          ],
        },
      }),
    });

    expect(result).toEqual({
      ok: true,
      values: { "dev-1:temp": 25, "dev-1:online": false },
    });
  });

  it("映射失败返回结构化错误", () => {
    const missingPath = mapResponse({
      dataset: buildDataset({ mode: "object", objectPath: "data.values" }),
      text: JSON.stringify({ data: {} }),
    });
    expect(missingPath.ok).toBe(false);
    if (missingPath.ok) return;
    expect(missingPath.error).toMatchObject({ kind: "path", path: "data.values" });

    const invalidValue = mapResponse({
      dataset: buildDataset({ mode: "object", objectPath: "values" }),
      text: JSON.stringify({ values: { "dev-1:bad": { nested: true } } }),
    });
    expect(invalidValue.ok).toBe(false);
    if (invalidValue.ok) return;
    expect(invalidValue.error.kind).toBe("type");
  });

  it("检测冲突并按数据集顺序合并", () => {
    const mapped: RuntimeDatasetMappedValues[] = [
      { datasetId: "a", datasetName: "A", values: { "dev-1:temp": 25, "dev-1:hum": 60 } },
      { datasetId: "b", datasetName: "B", values: { "dev-1:temp": 26 } },
    ];

    expect(findRuntimeDatasetKeyConflicts(mapped)).toEqual([
      { key: "dev-1:temp", datasetIds: ["a", "b"], datasetNames: ["A", "B"] },
    ]);
    expect(mergeRuntimeDatasetBindingValues(mapped)).toEqual({
      "dev-1:temp": 26,
      "dev-1:hum": 60,
    });
  });
});
