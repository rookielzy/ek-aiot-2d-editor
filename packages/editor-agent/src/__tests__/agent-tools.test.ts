import { describe, expect, it } from "vitest";

import type { AgentToolCatalog, AgentToolDefinition } from "../types";
import { buildEditorAgentContext } from "../context/buildEditorAgentContext";
import { createEditorAgentTools } from "../tools/createEditorAgentTools";
import { createDataset, createDocument } from "./test-fixtures";

function getRequiredTool(catalog: AgentToolCatalog, name: string): AgentToolDefinition {
  const tool = catalog.getTool(name);
  if (!tool) throw new Error(`Missing tool ${name}`);
  return tool;
}

async function execute(
  tool: AgentToolDefinition,
  input: object = {},
): Promise<Record<string, unknown>> {
  return (await tool.execute(input)) as Record<string, unknown>;
}

describe("createEditorAgentTools", () => {
  it("暴露稳定工具定义和 metadata", () => {
    const catalog = createEditorAgentTools({ getDocument: () => createDocument() });
    const names = catalog.tools.map((tool) => tool.name);

    expect(names).toEqual([
      "read_editor_context",
      "read_editor_document",
      "list_nodes",
      "collect_required_binding_keys",
      "validate_editor_document",
      "diff_editor_documents",
      "describe_change_proposal",
    ]);
    for (const tool of catalog.tools) {
      expect(tool.mcpCompatibleName).toBe(tool.name);
      expect(tool.description.length).toBeGreaterThan(10);
      expect(["read", "proposal"]).toContain(tool.mode);
      expect(tool.returnsSensitiveData).toBe(false);
    }
  });

  it("read_editor_context 返回与 context builder 一致的摘要", async () => {
    const document = createDocument();
    const selectedNodeIds = ["node-pipe"];
    const catalog = createEditorAgentTools({
      getDocument: () => document,
      getSelectedNodeIds: () => selectedNodeIds,
      getRuntimeDatasetVariableNames: () => ["tenant"],
    });

    const output = await execute(getRequiredTool(catalog, "read_editor_context"));

    expect(output.ok).toBe(true);
    expect(output.context).toEqual(
      buildEditorAgentContext({
        document,
        selectedNodeIds,
        runtimeDatasetVariableNames: ["tenant"],
      }),
    );
  });

  it("list_nodes 返回 compact inventory 并标记 selected 节点", async () => {
    const catalog = createEditorAgentTools({
      getDocument: () => createDocument(),
      getSelectedNodeIds: () => ["node-pipe"],
    });

    const output = await execute(getRequiredTool(catalog, "list_nodes"));
    const nodes = output.nodes as Array<{ id: string; selected: boolean }>;

    expect(nodes.find((node) => node.id === "node-pipe")?.selected).toBe(true);
    expect(nodes.find((node) => node.id === "node-boiler")?.selected).toBe(false);
  });

  it("validate_editor_document 返回 deterministic issue counts", async () => {
    const catalog = createEditorAgentTools({
      getDocument: () => createDocument({ nodes: [] }),
    });

    const output = await execute(getRequiredTool(catalog, "validate_editor_document"));
    const validation = output.validation as {
      counts: { info: number; warning: number; error: number };
    };

    expect(output.ok).toBe(true);
    expect(validation.counts.info).toBe(1);
    expect(validation.counts.error).toBe(0);
  });

  it("diff_editor_documents 比较 candidate 且不修改 current/candidate", async () => {
    const current = createDocument();
    const candidate = structuredClone(current);
    candidate.nodes[0].name = "新锅炉";
    const beforeCurrent = JSON.stringify(current);
    const beforeCandidate = JSON.stringify(candidate);
    const catalog = createEditorAgentTools({ getDocument: () => current });

    const output = await execute(getRequiredTool(catalog, "diff_editor_documents"), {
      candidateDocument: candidate,
    });

    expect(output.ok).toBe(true);
    expect(JSON.stringify(current)).toBe(beforeCurrent);
    expect(JSON.stringify(candidate)).toBe(beforeCandidate);
    expect(JSON.stringify(output.diff)).toContain("nodeName");
  });

  it("read_editor_document 默认禁用，启用时返回 redacted document", async () => {
    const disabledCatalog = createEditorAgentTools({ getDocument: () => createDocument() });
    const enabledCatalog = createEditorAgentTools({
      getDocument: () =>
        createDocument({
          runtimeDatasets: [
            createDataset({
              request: {
                ...createDataset().request,
                url: "https://example.test/runtime?token=secret-token",
              },
            }),
          ],
        }),
      allowReadEditorDocument: true,
    });

    const disabled = await execute(getRequiredTool(disabledCatalog, "read_editor_document"));
    const enabled = await execute(getRequiredTool(enabledCatalog, "read_editor_document"));

    expect(disabled).toMatchObject({ ok: false, code: "read-document-disabled" });
    expect(enabled.ok).toBe(true);
    expect(JSON.stringify(enabled.document)).not.toContain("secret-token");
    expect(JSON.stringify(enabled.document)).toContain("[redacted]");
    expect(JSON.stringify(enabled.document)).toContain("[redacted url]");
  });

  it("describe_change_proposal 返回 approval metadata 但不提供 live apply", async () => {
    const current = createDocument();
    const candidate = structuredClone(current);
    candidate.nodes[0].name = "新锅炉";
    const catalog = createEditorAgentTools({ getDocument: () => current });

    const output = await execute(getRequiredTool(catalog, "describe_change_proposal"), {
      candidateDocument: candidate,
      title: "重命名锅炉",
    });
    const proposal = output.proposal as { requiresApproval: boolean; canApplyLive: boolean };

    expect(output.ok).toBe(true);
    expect(proposal.requiresApproval).toBe(true);
    expect(proposal.canApplyLive).toBe(false);
  });

  it("proposal 工具拒绝缺少完整 node visual 的候选文档", async () => {
    const current = createDocument();
    const candidate = structuredClone(current) as unknown as Record<string, unknown>;
    const firstNode = { ...(current.nodes[0] as unknown as Record<string, unknown>) };
    delete firstNode.visual;
    candidate.nodes = [firstNode];
    const catalog = createEditorAgentTools({ getDocument: () => current });

    const output = await execute(getRequiredTool(catalog, "describe_change_proposal"), {
      candidateDocument: candidate,
      title: "添加主机",
    });

    expect(output).toMatchObject({
      ok: false,
      code: "candidate-document-required",
    });
    expect(String(output.message)).toContain("nodes[0].visual");
  });

  it("tool results 不输出 mapped runtime values", async () => {
    const catalog = createEditorAgentTools({
      getDocument: () => createDocument(),
      getDatasetMappedValuePreviews: () => [
        { datasetId: "a", datasetName: "A", keys: ["dev-1:temp"] },
        { datasetId: "b", datasetName: "B", keys: ["dev-1:temp"] },
      ],
    });

    const output = await execute(getRequiredTool(catalog, "validate_editor_document"));

    expect(JSON.stringify(output)).toContain("runtime-dataset-key-conflict");
    expect(JSON.stringify(output)).not.toContain("secret-value");
  });
});
