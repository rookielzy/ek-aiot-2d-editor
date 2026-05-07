import { describe, expect, it } from "vitest";

import { buildRuntimeDatasetFetchRequest } from "../runtime/datasets/httpRequest";
import {
  extractRuntimeDatasetPlaceholders,
  resolveRuntimeDatasetStringTemplate,
} from "../runtime/datasets/placeholders";
import type { RuntimeHttpDataset } from "../types/schema";

function buildDataset(overrides: Partial<RuntimeHttpDataset["request"]> = {}): RuntimeHttpDataset {
  return {
    id: "dataset-1",
    name: "Runtime API",
    enabled: true,
    request: {
      method: "POST",
      url: "https://example.com/runtime/${tenant}",
      query: [{ id: "query-1", key: "site", value: "${siteId}", enabled: true }],
      headers: [{ id: "header-1", key: "Authorization", value: "Bearer ${token}", enabled: true }],
      bodyJson: '{"scope":"${scope}"}',
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
      ...overrides,
    },
    mapping: { mode: "v1" },
  };
}

describe("runtime dataset request utilities", () => {
  it("提取并替换 ${name} 占位符", () => {
    expect(extractRuntimeDatasetPlaceholders("Bearer ${token} / ${tenant} / ${token}")).toEqual([
      "token",
      "tenant",
    ]);

    const result = resolveRuntimeDatasetStringTemplate({
      template: "Bearer ${token}",
      variables: { token: "abc" },
      path: "headers.Authorization",
    });

    expect(result).toEqual({ ok: true, value: "Bearer abc", variables: ["token"] });
  });

  it("构造 POST JSON 请求并把 requiredKeys 放入 body", () => {
    const result = buildRuntimeDatasetFetchRequest({
      dataset: buildDataset(),
      variables: { tenant: "acme", siteId: "site-1", token: "abc", scope: "demo" },
      keys: ["dev-1:temp", "dev-1:hum"],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.request.url).toBe("https://example.com/runtime/acme?site=site-1");
    expect(result.request.init.method).toBe("POST");
    expect(result.request.init.headers).toMatchObject({
      Authorization: "Bearer abc",
      "content-type": "application/json",
    });
    expect(JSON.parse(String(result.request.init.body))).toEqual({
      scope: "demo",
      keys: ["dev-1:temp", "dev-1:hum"],
    });
  });

  it("构造 GET 请求并把 requiredKeys 放入 query", () => {
    const result = buildRuntimeDatasetFetchRequest({
      dataset: buildDataset({ method: "GET", bodyJson: undefined }),
      variables: { tenant: "acme", siteId: "site-1", token: "abc" },
      keys: ["dev-1:temp", "dev-1:hum"],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const url = new URL(result.request.url);
    expect(result.request.init.method).toBe("GET");
    expect(url.searchParams.get("site")).toBe("site-1");
    expect(url.searchParams.get("keys")).toBe("dev-1:temp,dev-1:hum");
    expect(result.request.init.body).toBeUndefined();
  });

  it("缺少变量和非法 JSON body 返回结构化错误", () => {
    const missing = buildRuntimeDatasetFetchRequest({
      dataset: buildDataset(),
      variables: { tenant: "acme", siteId: "site-1", scope: "demo" },
    });

    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.error).toMatchObject({
      kind: "missing-variable",
      path: "request.headers[0].value",
    });

    const invalidBody = buildRuntimeDatasetFetchRequest({
      dataset: buildDataset({ bodyJson: "[1,2,3]" }),
      variables: { tenant: "acme", siteId: "site-1", token: "abc" },
    });

    expect(invalidBody.ok).toBe(false);
    if (invalidBody.ok) return;
    expect(invalidBody.error.kind).toBe("invalid-body");
  });
});
