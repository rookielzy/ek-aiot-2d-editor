import { describe, expect, it } from "vitest";

import type { EditorDocument } from "@ek-aiot/2d-editor-core";

import { diffEditorDocuments } from "../validation/diffEditorDocuments";
import { createBinding, createDataset, createDocument, createRule } from "./test-fixtures";

function cloneDocument(document: EditorDocument): EditorDocument {
  return structuredClone(document) as EditorDocument;
}

function diffKinds(result: ReturnType<typeof diffEditorDocuments>): string[] {
  return result.records.map((record) => record.kind);
}

describe("diffEditorDocuments", () => {
  it("报告 canvas、node name 和 device binding 领域 diff", () => {
    const current = createDocument();
    const candidate = cloneDocument(current);
    candidate.canvas.backgroundColor = "#000000";
    candidate.nodes[0].name = "新锅炉";
    candidate.nodes[0].businessData.deviceInfo = {
      isBound: true,
      deviceId: "dev-9",
      deviceName: "新设备",
    };

    const result = diffEditorDocuments({ currentDocument: current, candidateDocument: candidate });

    expect(diffKinds(result)).toEqual(
      expect.arrayContaining(["canvas", "nodeName", "deviceBinding"]),
    );
    expect(result.summary.highRiskCount).toBe(1);
  });

  it("将 data binding 和 runtime visual rule 变更拆成独立记录", () => {
    const current = createDocument();
    const candidate = cloneDocument(current);
    candidate.nodes[0].businessData.dataBindings.push(
      createBinding({ id: "binding-pressure", propertyId: "pressure", propertyName: "压力" }),
    );
    candidate.nodes[0].runtimeStyle = {
      visualRules: [
        createRule({
          id: "rule-alarm",
          propertyId: "alarm2",
          target: "visible",
          mode: "boolean",
          cases: [{ when: true, value: false }],
        }),
      ],
    };

    const result = diffEditorDocuments({ currentDocument: current, candidateDocument: candidate });

    expect(diffKinds(result)).toEqual(expect.arrayContaining(["dataBinding", "runtimeRule"]));
    expect(result.records.find((record) => record.kind === "dataBinding")?.path).toContain(
      "dataBindings",
    );
  });

  it("报告 runtime dataset 新增、删除和变更", () => {
    const current = createDocument({ runtimeDatasets: [createDataset({ id: "dataset-old" })] });
    const candidate = createDocument({
      runtimeDatasets: [
        createDataset({ id: "dataset-old", enabled: false }),
        createDataset({ id: "dataset-new", name: "新数据源" }),
      ],
    });
    const removed = createDocument({ runtimeDatasets: [] });

    const changed = diffEditorDocuments({ currentDocument: current, candidateDocument: candidate });
    const removedResult = diffEditorDocuments({
      currentDocument: current,
      candidateDocument: removed,
    });

    expect(diffKinds(changed)).toContain("runtimeDataset");
    expect(changed.summary.total).toBeGreaterThanOrEqual(2);
    expect(removedResult.summary.destructiveCount).toBe(1);
  });

  it("报告 pipe flow key 和 speed mode 变化", () => {
    const current = createDocument();
    const candidate = cloneDocument(current);
    const pipe = candidate.nodes[1];
    if (pipe.geometryData?.kind === "pipe_path") {
      pipe.geometryData.flowBindingKey = "dev-2:flowState";
      pipe.geometryData.flowSpeedMode = "fixed";
      pipe.geometryData.flowSpeed = 3;
      pipe.geometryData.flowSpeedBindingKey = undefined;
    }

    const result = diffEditorDocuments({ currentDocument: current, candidateDocument: candidate });

    expect(diffKinds(result)).toContain("pipeFlow");
  });

  it("相同文档返回空记录", () => {
    const current = createDocument();
    const result = diffEditorDocuments({
      currentDocument: current,
      candidateDocument: cloneDocument(current),
    });

    expect(result.records).toEqual([]);
    expect(result.summary.total).toBe(0);
  });

  it("节点 reorder 不伪装成整节点变化", () => {
    const current = createDocument();
    const candidate = cloneDocument(current);
    candidate.nodes.reverse();

    const result = diffEditorDocuments({ currentDocument: current, candidateDocument: candidate });

    expect(diffKinds(result)).toContain("nodeReorder");
    expect(diffKinds(result)).not.toContain("nodeRemove");
    expect(diffKinds(result)).not.toContain("nodeAdd");
  });

  it("candidate duplicate node ids 返回 invalidInput", () => {
    const current = createDocument();
    const candidate = createDocument({
      nodes: [current.nodes[0], { ...current.nodes[1], id: current.nodes[0].id }],
    });

    const result = diffEditorDocuments({ currentDocument: current, candidateDocument: candidate });

    expect(result.records).toMatchObject([{ kind: "invalidInput", risk: "high" }]);
  });
});
