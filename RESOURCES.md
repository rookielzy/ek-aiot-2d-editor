# Teaching Resources

## Lessons

- `lessons/0001-agent-action-surface-u1-core-contracts.html`：U1 provider-neutral 安全合同。
- `lessons/0002-agent-action-surface-u2-proposal-compiler.html`：U2 proposal compiler、domain diff、stale check、draft executor。

## References

- `reference/agent-action-surface-u1-reference.html`：U1 速查表。
- `reference/agent-action-surface-u2-reference.html`：U2 速查表。

## Source Plans

- `docs/plans/2026-07-09-001-feat-agent-action-surface-u1-detailed-plan.md`
- `docs/plans/2026-07-09-002-feat-agent-action-surface-u2-detailed-plan.md`
- `docs/agent-action-surface-architecture.md`

## Implementation Entry Points

- `packages/editor-core/src/agent/types.ts`：`CanvasIntent` 和 unknown candidate shape validation。
- `packages/editor-core/src/agent/proposal.ts`：`AgentProposal` 类型、semantic validation、step 编译。
- `packages/editor-core/src/agent/diff.ts`：面向审核 UI 的 domain diff 分组。
- `packages/editor-core/src/agent/fingerprint.ts`：target snapshot、fingerprint、stale check。
- `packages/editor-core/src/agent/apply.ts`：headless draft executor。
- `packages/editor-core/src/agent/deviceInfoValidation.ts`：设备 ID/名称业务校验。
- `packages/editor-core/src/headless/node.ts`：editor-owned node actions，包括 `patchNodeName`。

## Test Entry Points

- `packages/editor-core/src/agent/__tests__/agent-proposal-compiler.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-proposal-apply.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-proposal-stale.test.ts`
- `packages/editor-core/src/agent/__tests__/agent-intent-validation.test.ts`
- `packages/editor-core/src/headless/__tests__/node-business-actions.test.ts`
- `packages/editor-core/src/__tests__/public-api-exports.test.ts`
