# Teaching Resources

## Lessons

- `lessons/0001-agent-action-surface-u1-core-contracts.html`：U1 provider-neutral 安全合同。
- `lessons/0002-agent-action-surface-u2-proposal-compiler.html`：U2 proposal compiler、domain diff、stale check、draft executor。
- `lessons/0003-agent-action-surface-u3-vue-review-entry.html`：U3 Vue shell 审查入口、review 状态机、drawer、store apply。
- `lessons/0004-agent-action-surface-u4-react-review-entry.html`：U4 React shell 审查入口、React hook 状态机、drawer、controller checkpoint apply。
- `lessons/0005-agent-action-surface-u5-runtime-deepseek-demo.html`：U5 runtime package、browser-safe client、server handler、DeepSeek adapter、Vue/React playground demo host。
- `lessons/0006-agent-action-surface-u6-docs-api-guardrails.html`：U6 文档合同、typed examples、docs guard、public API 与 dependency boundary 护栏。

## References

- `reference/agent-action-surface-u1-reference.html`：U1 速查表。
- `reference/agent-action-surface-u2-reference.html`：U2 速查表。
- `reference/agent-action-surface-u3-reference.html`：U3 速查表。
- `reference/agent-action-surface-u4-reference.html`：U4 速查表。
- `reference/agent-action-surface-u5-reference.html`：U5 速查表。
- `reference/agent-action-surface-u6-reference.html`：U6 速查表。

## Source Plans

- `docs/plans/2026-07-09-001-feat-agent-action-surface-u1-detailed-plan.md`
- `docs/plans/2026-07-09-002-feat-agent-action-surface-u2-detailed-plan.md`
- `docs/plans/2026-07-09-003-feat-agent-action-surface-u3-detailed-plan.md`
- `docs/plans/2026-07-10-001-feat-agent-action-surface-u4-react-review-entry-plan.md`
- `docs/plans/2026-07-10-002-feat-agent-action-surface-u5-runtime-deepseek-demo-plan.md`
- `docs/plans/2026-07-12-001-feat-agent-action-surface-u6-docs-api-cleanup-plan.md`
- `docs/agent-action-surface-architecture.md`
- `docs/agent-integration.md`
- `docs/agent-runtime-package.md`
- `docs/agent-release-guardrails.md`
- `docs/examples/agent/README.md`
- `docs/examples/agent-runtime/README.md`

## Implementation Entry Points

- `packages/editor/src/app/EditorShell.vue`：Vue shell Agent props、toolbar/drawer wiring、runtime null reset。
- `packages/editor/src/app/components/EditorToolbar.vue`：Agent toolbar 入口按钮。
- `packages/editor/src/app/composables/useAgentReview.ts`：U3 review run/proposal/apply 状态机。
- `packages/editor/src/app/components/AgentDrawer.vue`：sanitized timeline/domain diff/unresolved/warning/error 审查 UI。
- `packages/editor/src/stores/editor/actions/agent.actions.ts`：一次 checkpoint + apply document 的 store action。
- `packages/editor-react/src/ReactEditorShell.tsx`：React shell Agent props、toolbar/drawer wiring、runtime null reset、mode 只读处理。
- `packages/editor-react/src/components/EditorToolbar.tsx`：React Agent toolbar 入口按钮。
- `packages/editor-react/src/hooks/useAgentReview.ts`：React review run/proposal/apply 状态机。
- `packages/editor-react/src/components/AgentDrawer.tsx`：React sanitized timeline/domain diff/unresolved/warning/error 审查 UI。
- `packages/editor-react/src/controller/editorController.ts`：React `applyDocument` 和 `ApplyDocumentHistoryPolicy.CHECKPOINT`。
- `packages/editor-agent-runtime/package.json`：U5 runtime package 子路径 export 边界，无 root export。
- `packages/editor-agent-runtime/src/client/createAgentRuntimeClient.ts`：browser-safe runtime HTTP client。
- `packages/editor-agent-runtime/src/protocol.ts`：runtime package 对 core Agent protocol/type 的 re-export。
- `packages/editor-agent-runtime/src/server/agentHandler.ts`：framework-neutral Web Request/Response handler，provider 前的 guard/authorization/redaction/sanitization。
- `packages/editor-agent-runtime/src/server/requestGuards.ts`：method/content/body/host/origin/rate-limit/authorization/context metadata/protocol request guards。
- `packages/editor-agent-runtime/src/server/promptRedaction.ts`：server-side prompt redaction 默认实现。
- `packages/editor-agent-runtime/src/server/safeLogger.ts`：closed-schema safe diagnostics/logger。
- `packages/editor-agent-runtime/src/server/nodeAgentHandler.ts`：Node HTTP stream 到 Web handler 的桥接。
- `packages/editor-agent-runtime/src/server/viteAgentPlugin.ts`：Vite dev endpoint plugin，默认 `/api/agent/propose`。
- `packages/editor-agent-runtime/src/provider/deepseekAdapter.ts`：DeepSeek Chat Completions adapter、server config、provider response normalization。
- `packages/editor-agent-runtime/src/provider/deepseekSchemaProfile.ts`：JSON mode 与 strict_tool schema profile。
- `packages/editor-agent-runtime/src/providers/deepseek.ts`：public DeepSeek provider subpath export。
- `docs/agent-integration.md`：U6 host-facing Agent 集成姿势、browser-safe rules、review workflow、runtime errors。
- `docs/agent-runtime-package.md`：U6 runtime package subpath API、server-only env、DeepSeek demo 约束。
- `docs/agent-release-guardrails.md`：U6 发布前 public API、dependency、redaction、authorization、docs/env 检查清单。
- `docs/examples/agent/snippets.typecheck.ts`：U6 browser Agent typed example，验证 Vue/React shell props 与 provider-neutral policy types。
- `docs/examples/agent-runtime/snippets.typecheck.ts`：U6 server/runtime typed example，验证 runtime protocol/server/provider subpath imports。
- `docs/scripts/check-agent-docs.mjs`：U6 docs guard，检查必需文件、链接、env 名称、旧术语、敏感 raw 字段、runtime contract coverage。
- `apps/playground/vite.config.ts`：Vue playground dev-server runtime host wiring。
- `apps/playground/src/App.vue`：Vue playground browser client injection 和 demo target。
- `apps/react-playground/vite.config.ts`：React playground dev-server runtime host wiring。
- `apps/react-playground/src/App.tsx`：React playground browser client injection 和 demo target。
- `packages/editor-core/src/agent/types.ts`：`CanvasIntent` 和 unknown candidate shape validation。
- `packages/editor-core/src/agent/proposal.ts`：`AgentProposal` 类型、semantic validation、step 编译。
- `packages/editor-core/src/agent/diff.ts`：面向审核 UI 的 domain diff 分组。
- `packages/editor-core/src/agent/fingerprint.ts`：target snapshot、fingerprint、stale check。
- `packages/editor-core/src/agent/apply.ts`：headless draft executor。
- `packages/editor-core/src/agent/deviceInfoValidation.ts`：设备 ID/名称业务校验。
- `packages/editor-core/src/headless/node.ts`：editor-owned node actions，包括 `patchNodeName`。

## Test Entry Points

- `packages/editor/src/__tests__/editor-agent-review.test.ts`
- `packages/editor/src/__tests__/editor-store-headless-panel-parity.test.ts`
- `packages/editor/src/__tests__/editor-public-api-compat.test.ts`
- `packages/editor/src/__tests__/editor-bundle-externalization.test.ts`
- `packages/editor-react/src/__tests__/editor-agent-review.test.tsx`
- `packages/editor-react/src/__tests__/editor-controller.test.ts`
- `packages/editor-react/src/__tests__/editor-react-public-api.test.ts`
- `packages/editor-react/src/__tests__/editor-react-bundle-externalization.test.ts`
- `packages/editor-react/src/__tests__/toolbar-hotkeys-export.test.tsx`
- `packages/editor-agent-runtime/src/__tests__/package-exports-boundary.test.ts`
- `packages/editor-agent-runtime/src/__tests__/client-entry-boundary.test.ts`
- `packages/editor-agent-runtime/src/__tests__/agentHandler.test.ts`
- `packages/editor-agent-runtime/src/__tests__/nodeAgentHandler.test.ts`
- `packages/editor-agent-runtime/src/__tests__/viteAgentPlugin.test.ts`
- `packages/editor-agent-runtime/src/__tests__/deepseekAdapter.test.ts`
- `packages/editor-agent-runtime/src/__tests__/deepseekSchemaProfile.test.ts`
- `packages/editor-agent-runtime/src/__tests__/promptRedaction.test.ts`
- `packages/editor-agent-runtime/src/__tests__/safeLogger.test.ts`
- `packages/editor-agent-runtime/src/__tests__/package-exports-boundary.test.ts`
- `docs/scripts/check-agent-docs.mjs`
- `apps/playground/src/__tests__/playground-agent-host.test.ts`
- `apps/react-playground/src/__tests__/app-host-wiring.test.tsx`
- `apps/react-playground/src/__tests__/dependency-boundary.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-proposal-compiler.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-proposal-apply.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-proposal-stale.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-intent-validation.test.ts`
- `packages/editor-core/src/headless/__tests__/node-business-actions.test.ts`
- `packages/editor-core/src/__tests__/public-api-exports.test.ts`
