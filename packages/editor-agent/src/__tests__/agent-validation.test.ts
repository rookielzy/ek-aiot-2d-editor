import { describe, expect, it } from "vitest";

import { validateEditorDocumentForAgent } from "../validation/validateEditorDocumentForAgent";
import {
  createBinding,
  createDataset,
  createDocument,
  createNode,
  createPipeNode,
  createRule,
} from "./test-fixtures";

function issueCodes(result: ReturnType<typeof validateEditorDocumentForAgent>): string[] {
  return result.issues.map((issue) => issue.code);
}

describe("validateEditorDocumentForAgent", () => {
  it("有效文档不返回 error-severity issues", () => {
    const result = validateEditorDocumentForAgent({ document: createDocument() });

    expect(result.ok).toBe(true);
    expect(result.counts.error).toBe(0);
  });

  it("空文档返回 info issue 且不抛错", () => {
    const result = validateEditorDocumentForAgent({ document: createDocument({ nodes: [] }) });

    expect(result.ok).toBe(true);
    expect(result.issues).toMatchObject([{ code: "empty-document", severity: "info" }]);
  });

  it("检测缺失 deviceId、空 propertyId、重复 runtime key 和隐藏节点 active binding", () => {
    const hiddenNode = createNode({
      id: "node-hidden",
      visual: { ...createNode().visual, visible: false },
      businessData: {
        deviceInfo: { isBound: true },
        dataBindings: [createBinding({ id: "binding-blank", propertyId: "" })],
      },
      runtimeStyle: {
        visualRules: [createRule({ id: "rule-blank", propertyId: "" })],
      },
    });
    const duplicateNode = createNode({
      id: "node-duplicate",
      businessData: {
        deviceInfo: { isBound: true, deviceId: "dev-1" },
        dataBindings: [createBinding({ id: "binding-duplicate", propertyId: "temp" })],
      },
      runtimeStyle: undefined,
    });

    const result = validateEditorDocumentForAgent({
      document: createDocument({ nodes: [createNode(), hiddenNode, duplicateNode] }),
    });

    expect(issueCodes(result)).toEqual(
      expect.arrayContaining([
        "bound-node-missing-device-id",
        "runtime-feature-without-device",
        "blank-data-binding-property",
        "blank-runtime-rule-property",
        "hidden-node-active-runtime",
        "duplicate-runtime-key",
      ]),
    );
    expect(result.ok).toBe(false);
  });

  it("检测 runtime rule threshold、布局异常和管道协议 key", () => {
    const badRule = createRule({
      id: "rule-threshold",
      propertyId: "pressure",
      target: "fill",
      mode: "threshold",
      cases: [{ when: { min: 10, max: 1 }, value: "#ff0000" }],
    });
    const badNode = createNode({
      id: "node-layout",
      visual: { ...createNode().visual, width: 0, x: 5000 },
      runtimeStyle: { visualRules: [badRule] },
    });
    const pipeGeometry = createPipeNode().geometryData;
    if (!pipeGeometry || pipeGeometry.kind !== "pipe_path")
      throw new Error("Missing pipe geometry");
    const badPipe = createPipeNode({
      id: "node-bad-pipe",
      geometryData: {
        ...pipeGeometry,
        flowBindingKey: "bad:key:format",
        flowSpeedMode: "value",
        flowSpeedBindingKey: " bad ",
      },
    });

    const result = validateEditorDocumentForAgent({
      document: createDocument({ nodes: [badNode, badPipe] }),
    });

    expect(issueCodes(result)).toEqual(
      expect.arrayContaining([
        "invalid-runtime-threshold",
        "non-positive-node-size",
        "node-outside-fixed-canvas",
        "invalid-pipe-flow-key",
        "invalid-pipe-speed-key",
      ]),
    );
  });

  it("检测 runtime dataset 配置和 mapped value key 冲突", () => {
    const result = validateEditorDocumentForAgent({
      document: createDocument({
        runtimeDatasets: [
          createDataset({
            request: {
              ...createDataset().request,
              url: "",
              includeRequiredKeys: true,
              requiredKeysParamName: "",
            },
          }),
        ],
      }),
      datasetMappedValuePreviews: [
        { datasetId: "dataset-a", datasetName: "A", keys: ["dev-1:temp"] },
        { datasetId: "dataset-b", datasetName: "B", keys: ["dev-1:temp"] },
      ],
    });

    expect(issueCodes(result)).toEqual(
      expect.arrayContaining([
        "enabled-dataset-missing-url",
        "dataset-required-keys-param-missing",
        "runtime-dataset-key-conflict",
      ]),
    );
  });

  it("校验 evidence 不泄漏 dataset secret header/body values", () => {
    const result = validateEditorDocumentForAgent({
      document: createDocument({
        runtimeDatasets: [
          createDataset({
            request: {
              ...createDataset().request,
              url: "",
              bodyJson: '{"token":"secret-token"}',
            },
          }),
        ],
      }),
    });

    expect(JSON.stringify(result)).not.toContain("secret-token");
    expect(JSON.stringify(result)).not.toContain("Bearer");
  });

  it("materials supplied 时检测无法解析的自定义物料", () => {
    const result = validateEditorDocumentForAgent({
      document: createDocument({ nodes: [createNode({ type: "pump" })] }),
      materials: [],
    });

    expect(issueCodes(result)).toContain("unresolved-material-type");
  });
});
