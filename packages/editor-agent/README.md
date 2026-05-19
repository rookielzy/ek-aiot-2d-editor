# @ek-aiot/2d-editor-agent

Model-neutral, UI-neutral agent core for `@ek-aiot/2d-editor`.

This package provides deterministic editor document summaries, validation issues, domain diff records and a provider-neutral tool catalog. It does not call model providers, does not depend on Vue/React/Pinia/Konva runtime APIs, and does not mutate live editor state.

完整 Agent 集成说明见：`../../docs/agent-integration.md`

## Boundary

- Depends only on `@ek-aiot/2d-editor-core`.
- Accepts `EditorDocument` values and safe host summaries.
- Keeps runtime-only values out of context and tool output.
- Redacts runtime dataset headers/query values that look like token, cookie, authorization, password, secret or API key material.
- Leaves AI SDK, MCP transport, approval UI and Vue/React apply wiring to adapter packages.
- Produces candidate proposal metadata only; the host must preview and approve before applying.

## Usage

```ts
import {
  buildEditorAgentContext,
  createEditorAgentTools,
  validateEditorDocumentForAgent,
} from "@ek-aiot/2d-editor-agent";

const context = buildEditorAgentContext({
  document,
  selectedNodeIds,
  runtimeDatasetVariableNames: ["tenant"],
});

const validation = validateEditorDocumentForAgent({ document });

const catalog = createEditorAgentTools({
  getDocument: () => document,
  getSelectedNodeIds: () => selectedNodeIds,
});
```

Tool definitions are plain TypeScript objects with stable names, descriptions, modes, risk labels and approval metadata. Proposal tools can describe a candidate document and its diff, but they cannot apply changes. Any live apply boundary must be implemented by a host controller or store and require explicit approval.

## Release boundary

Before publishing, run the package tests and the Agent docs guardrails:

```bash
pnpm -C packages/editor-agent test
pnpm typecheck:docs
```

The package must remain free of AI SDK, MCP SDK, provider SDK and UI framework dependencies.
