# Teaching Resources

## Lessons

- `lessons/0001-agent-action-surface-u1-core-contracts.html`：U1 provider-neutral 安全合同。
- `lessons/0002-agent-action-surface-u2-proposal-compiler.html`：U2 proposal compiler、domain diff、stale check、draft executor。
- `lessons/0003-agent-action-surface-u3-vue-review-entry.html`：U3 Vue shell 审查入口、review 状态机、drawer、store apply。
- `lessons/0004-agent-action-surface-u4-react-review-entry.html`：U4 React shell 审查入口、React hook 状态机、drawer、controller checkpoint apply。

## References

- `reference/agent-action-surface-u1-reference.html`：U1 速查表。
- `reference/agent-action-surface-u2-reference.html`：U2 速查表。
- `reference/agent-action-surface-u3-reference.html`：U3 速查表。
- `reference/agent-action-surface-u4-reference.html`：U4 速查表。

## Source Plans

- `docs/plans/2026-07-09-001-feat-agent-action-surface-u1-detailed-plan.md`
- `docs/plans/2026-07-09-002-feat-agent-action-surface-u2-detailed-plan.md`
- `docs/plans/2026-07-09-003-feat-agent-action-surface-u3-detailed-plan.md`
- `docs/plans/2026-07-10-001-feat-agent-action-surface-u4-react-review-entry-plan.md`
- `docs/agent-action-surface-architecture.md`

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
- `packages/editor-core/src/agent/__tests__/agent-proposal-compiler.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-proposal-apply.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-proposal-stale.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-intent-validation.test.ts`
- `packages/editor-core/src/headless/__tests__/node-business-actions.test.ts`
- `packages/editor-core/src/__tests__/public-api-exports.test.ts`
