import { describe, expect, it, vi } from "vitest";

import {
  buildEditorAgentContext,
  hashEditorAgentDocument,
  useEditorAgentSession,
} from "../app/composables/useEditorAgentSession";
import { EditorMode } from "../types/interaction";
import type { EditorAgentRuntime } from "../types/agent";
import {
  buildDocument,
  buildDocumentWithDataset,
  buildNode,
  buildProposal,
  successResponse,
} from "./agent-test-helpers";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((innerResolve) => {
    resolve = innerResolve;
  });
  return { promise, resolve };
}

describe("useEditorAgentSession", () => {
  it("构建脱敏请求上下文，不接收 bindingValues 或 runtime 变量值", async () => {
    const document = buildDocumentWithDataset();
    const runtime: EditorAgentRuntime = {
      run: vi.fn(async () => successResponse("audit")),
    };
    const session = useEditorAgentSession({
      getRuntime: () => runtime,
      getMode: () => EditorMode.EDIT,
      getDocument: () => document,
      getSelectedNodeIds: () => ["node-1"],
      getMaterials: () => [],
      getRequiredBindingKeys: () => ["DEMO_1:temp_in"],
      getRuntimeDatasetVariableNames: () => ["tenant", "token", "siteId", "scope"],
      createRequestId: () => "request-1",
    });

    await session.runAudit("检查画布");

    expect(runtime.run).toHaveBeenCalledTimes(1);
    const request = vi.mocked(runtime.run).mock.calls[0]?.[0];
    expect(request).toMatchObject({
      kind: "audit",
      requestId: "request-1",
      context: {
        selectedNodeIds: ["node-1"],
        mode: "edit",
        requiredBindingKeys: ["DEMO_1:temp_in"],
        runtimeDatasetPlaceholders: ["scope", "siteId", "tenant", "token"],
        runtimeDatasetVariableNames: ["scope", "siteId", "tenant", "token"],
      },
    });

    const serialized = JSON.stringify(request);
    expect(serialized).toContain("${token}");
    expect(serialized).toContain("token");
    expect(serialized).not.toContain("secret-token");
    expect(serialized).not.toContain("runtime-value");
  });

  it("proposal 请求记录 baseline，并忽略后返回的旧响应", async () => {
    const document = buildDocument();
    const candidateA = buildDocument({ nodes: [buildNode({ id: "node-1", name: "A" })] });
    const candidateB = buildDocument({ nodes: [buildNode({ id: "node-1", name: "B" })] });
    const first = deferred<ReturnType<typeof successResponse>>();
    const second = deferred<ReturnType<typeof successResponse>>();
    const runtime: EditorAgentRuntime = {
      run: vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise),
    };
    const session = useEditorAgentSession({
      getRuntime: () => runtime,
      getMode: () => EditorMode.EDIT,
      getDocument: () => document,
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getRequiredBindingKeys: () => [],
      getRuntimeDatasetVariableNames: () => [],
    });

    const firstRun = session.runProposal("first");
    const secondRun = session.runProposal("second");

    second.resolve(
      successResponse(
        "propose",
        buildProposal({ id: "proposal-b", candidateDocument: candidateB }),
      ),
    );
    await secondRun;
    first.resolve(
      successResponse(
        "propose",
        buildProposal({ id: "proposal-a", candidateDocument: candidateA }),
      ),
    );
    await firstRun;

    expect(session.pendingProposal.value?.id).toBe("proposal-b");
    expect(session.pendingProposal.value?.baselineDocumentHash).toBe(
      hashEditorAgentDocument(document),
    );
  });

  it("优先使用 runtime.stream 并暴露 thinking、streaming 和增量回答", async () => {
    const document = buildDocument();
    const finalResponse = successResponse("audit");
    const runtime: EditorAgentRuntime = {
      run: vi.fn(async () => successResponse("audit")),
      stream: vi.fn(async (_request, options) => {
        options?.onEvent?.({ type: "status", status: "thinking", message: "Thinking" });
        options?.onEvent?.({ type: "text_delta", text: "检查" });
        options?.onEvent?.({ type: "tool_call", toolName: "validate_editor_document" });
        options?.onEvent?.({ type: "text_delta", text: "完成" });
        return finalResponse;
      }),
    };
    const session = useEditorAgentSession({
      getRuntime: () => runtime,
      getMode: () => EditorMode.EDIT,
      getDocument: () => document,
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getRequiredBindingKeys: () => [],
      getRuntimeDatasetVariableNames: () => [],
    });

    await session.runAudit("检查画布");

    expect(runtime.stream).toHaveBeenCalledTimes(1);
    expect(runtime.run).not.toHaveBeenCalled();
    expect(session.status.value).toBe("success");
    expect(session.currentAnswer.value).toBe("ok");
    expect(session.currentToolCalls.value).toEqual([]);
    expect(session.latestResponse.value).toEqual(finalResponse);
  });

  it("streaming 期间保留增量回答，直到 final response 提交", async () => {
    const document = buildDocument();
    const finalResponse = successResponse("audit");
    const pending = deferred<typeof finalResponse>();
    const runtime: EditorAgentRuntime = {
      run: vi.fn(async () => successResponse("audit")),
      stream: vi.fn(async (_request, options) => {
        options?.onEvent?.({ type: "text_delta", text: "partial" });
        return await pending.promise;
      }),
    };
    const session = useEditorAgentSession({
      getRuntime: () => runtime,
      getMode: () => EditorMode.EDIT,
      getDocument: () => document,
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getRequiredBindingKeys: () => [],
      getRuntimeDatasetVariableNames: () => [],
    });

    const runPromise = session.runAudit("检查画布");
    await Promise.resolve();

    expect(session.status.value).toBe("streaming");
    expect(session.currentAnswer.value).toBe("partial");

    pending.resolve(finalResponse);
    await runPromise;

    expect(session.status.value).toBe("success");
    expect(session.currentAnswer.value).toBe("ok");
  });

  it("新的 proposal 请求会清掉上一条待应用建议", async () => {
    const document = buildDocument();
    const candidate = buildDocument({ nodes: [buildNode({ id: "node-1", name: "Next" })] });
    const runtime: EditorAgentRuntime = {
      run: vi
        .fn()
        .mockResolvedValueOnce(
          successResponse("propose", buildProposal({ candidateDocument: candidate })),
        )
        .mockResolvedValueOnce(successResponse("propose")),
    };
    const session = useEditorAgentSession({
      getRuntime: () => runtime,
      getMode: () => EditorMode.EDIT,
      getDocument: () => document,
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getRequiredBindingKeys: () => [],
      getRuntimeDatasetVariableNames: () => [],
    });

    await session.runProposal("first");
    expect(session.pendingProposal.value?.id).toBe("proposal-1");

    await session.runProposal("second");
    expect(session.pendingProposal.value).toBeNull();
  });

  it("approval response 在 runtime.stream 存在时仍走非流式 run fallback", async () => {
    const document = buildDocument();
    const candidate = buildDocument({ nodes: [buildNode({ id: "node-1", name: "Next" })] });
    const runtime: EditorAgentRuntime = {
      run: vi.fn(async () => successResponse("approval_response")),
      stream: vi.fn(async () =>
        successResponse("propose", buildProposal({ candidateDocument: candidate })),
      ),
    };
    const session = useEditorAgentSession({
      getRuntime: () => runtime,
      getMode: () => EditorMode.EDIT,
      getDocument: () => document,
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getRequiredBindingKeys: () => [],
      getRuntimeDatasetVariableNames: () => [],
    });

    await session.runProposal("change");
    await session.rejectProposal("not now");

    expect(runtime.stream).toHaveBeenCalledTimes(1);
    expect(runtime.run).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runtime.run).mock.calls[0]?.[0].kind).toBe("approval_response");
  });

  it("rejectProposal 记录 denied 状态并只调用 runtime hook", async () => {
    const document = buildDocument();
    const candidate = buildDocument({ nodes: [buildNode({ id: "node-1", name: "Next" })] });
    const runtime: EditorAgentRuntime = {
      run: vi.fn(async () =>
        successResponse("propose", buildProposal({ candidateDocument: candidate })),
      ),
      respondToApproval: vi.fn(async () => successResponse("approval_response")),
    };
    const session = useEditorAgentSession({
      getRuntime: () => runtime,
      getMode: () => EditorMode.EDIT,
      getDocument: () => document,
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getRequiredBindingKeys: () => [],
      getRuntimeDatasetVariableNames: () => [],
      createRequestId: () => "approval-request",
    });

    await session.runProposal("change");
    const event = await session.rejectProposal("not now");

    expect(event).toMatchObject({ proposalId: "proposal-1", status: "denied" });
    expect(session.pendingProposal.value?.status).toBe("denied");
    const approvalHook = runtime.respondToApproval;
    if (!approvalHook) throw new Error("approval hook missing");
    expect(approvalHook).toHaveBeenCalledTimes(1);
    const approvalRequest = vi.mocked(approvalHook).mock.calls[0]?.[0];
    expect(approvalRequest).toBeDefined();
    expect(approvalRequest).toMatchObject({
      kind: "approval_response",
      requestId: "approval-request",
      approval: { proposalId: "proposal-1", status: "denied", reason: "not now" },
    });
    expect(runtime.run).toHaveBeenCalledTimes(1);
  });

  it("buildEditorAgentContext 只输出物料摘要和变量名", () => {
    const document = buildDocumentWithDataset();
    const context = buildEditorAgentContext({
      document,
      selectedNodeIds: ["node-1"],
      mode: EditorMode.PREVIEW,
      materials: [
        {
          type: "brand_pump",
          name: "Brand Pump",
          category: "hvac",
          thumbnail: "data:image/svg+xml,secret-thumbnail",
          defaultVisual: { width: 160, height: 120, renderType: "svg", src: "secret-src" },
        },
      ],
      requiredBindingKeys: ["b", "a", "a"],
      runtimeDatasetVariableNames: ["token", "tenant"],
    });

    expect(context.materials).toEqual([
      {
        type: "brand_pump",
        name: "Brand Pump",
        category: "hvac",
        renderType: "svg",
        defaultSize: { width: 160, height: 120 },
      },
    ]);
    expect(context.creationCatalog.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "brand_pump",
          creationMode: "material_drag",
        }),
        expect.objectContaining({
          type: "pipe_path",
          creationMode: "point_path",
          tools: ["draw-pipe", "edit-pipe"],
          geometryKind: "pipe_path",
        }),
      ]),
    );
    expect(context.requiredBindingKeys).toEqual(["a", "b"]);
    expect(JSON.stringify(context)).not.toContain("secret-src");
    expect(JSON.stringify(context)).not.toContain("secret-thumbnail");
  });
});
