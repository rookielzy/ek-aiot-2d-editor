# @ek-aiot/2d-editor-mcp-server

Private workspace app that exposes `EditorDocument` inspection and proposal tools over MCP.

This server does not call models, does not need provider API keys, and does not embed Vue, React, Pinia or Konva UI runtimes. External MCP clients provide the model loop; this process provides local editor tools.

Canonical Agent integration docs: `../../docs/agent-integration.md`

## Transport

The MVP transport is local stdio:

```bash
pnpm dev:mcp -- --allowed-root "$PWD"
```

For MCP Inspector smoke checks, run the server as a spawned stdio command:

```bash
npx @modelcontextprotocol/inspector -- pnpm -C apps/editor-mcp-server dev -- --allowed-root "$PWD"
```

Stdio stdout is protocol-only. Startup diagnostics, tool errors and debug logs must go to stderr, and the logger redacts secrets before writing.

## Document Targets

Every document tool requires an explicit `documentPath` or `sessionId`; there is no hidden global current document.

File-backed `documentPath` targets are restricted to configured allowed roots. The server rejects paths outside allowed roots, directories, oversized files and non-JSON files before parsing. In-memory sessions are process-local and must be referenced by explicit session id.

## Tool Categories

- Read: `read_editor_context`, `read_editor_document`, `list_editor_nodes`, `collect_required_binding_keys`, `read_editor_capabilities`
- Validate: `validate_editor_document`
- Proposal: `diff_editor_documents`, `create_editor_change_proposal`
- Write: `save_editor_candidate_document`, registered only when `--allow-write` or `EDITOR_MCP_ALLOW_WRITE=true` is set

Read and proposal tools do not mutate source files. Full document reads require `includeDocument: true` and return the sanitized Unit 1 document output.

## Write Guard

Write is disabled by default. When enabled, `save_editor_candidate_document` requires:

- source `documentPath`
- candidate document, candidate path or candidate session
- `baselineHash` from a previous read/proposal call
- optional `outputPath`, which must also be under an allowed root

Before writing, the server reloads the source file, compares the current hash to `baselineHash`, validates the candidate and writes JSON through a temporary file plus rename. Baseline mismatch, invalid candidate or write failure leaves the source unchanged.

## Privacy Boundary

Tool inputs, tool outputs and logs must not expose runtime `bindingValues`, runtime dataset variable values, cookies, Authorization headers, API keys, passwords or secret-like token values. The MCP app delegates editor semantics to `@ek-aiot/2d-editor-agent` and applies adapter-level redaction to logs and structured errors.

The server only sees explicit document targets. It does not read the current browser editor state and does not infer a hidden active document from Vue or React shells.

## Local Checks

```bash
pnpm -C apps/editor-mcp-server typecheck
pnpm -C apps/editor-mcp-server test
```
