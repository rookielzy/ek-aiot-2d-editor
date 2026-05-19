---
title: "feat: Detail MCP server adapter unit"
type: feat
status: completed
date: 2026-05-18
origin: docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md
---

# feat: Detail MCP server adapter unit

## Summary

本文档细化父计划 Unit 5：新增 `apps/editor-mcp-server`，把稳定后的
`@ek-aiot/2d-editor-agent` 工具核心导出为本地 MCP server，使外部 Agent client 可以读取、检查、diff
并生成 `EditorDocument` 候选变更。

Unit 5 的边界是 transport/server adapter，不是第二套编辑器业务逻辑，也不是模型 runtime。MCP server
必须复用 Unit 1 的 context、validation、diff 和 tool catalog；它只负责 document target 管理、MCP
tool schema 映射、stdio transport、可选写入保护、结构化日志和本地调试入口。

---

## Problem Frame

父计划要求对外 Agent 生态能通过标准接口使用编辑器能力，避免每个宿主、每个 LLM client 重新适配
`EditorDocument` 协议。Unit 1 已计划提供模型无关的 `@ek-aiot/2d-editor-agent`，Unit 2/3/4 则面向应用内
runtime 和 Vue/React UI。Unit 5 要把同一套领域工具暴露给 MCP client，但不能把 MCP server 做成另一个
会修改文档、解释 schema、校验绑定 key 的平行实现。

MCP server 与应用内 Agent 的风险不同：外部 client 通常通过本地进程访问文件路径，且 stdio transport
要求 stdout 只输出协议消息。若 document store 没有明确 target/allow-root 规则，server 可能被用来读写
任意本地文件；若日志写 stdout，会污染 MCP JSON-RPC；若工具返回 raw document/prompt/log dump，则可能把
runtime secret、token-like 字段或候选文档全量倾倒给 client。

因此 Unit 5 的核心目标是：

1. `apps/editor-mcp-server` 是一个 Node-only app，默认使用 local stdio transport 供 MCP Inspector 和
   desktop clients 调试。
2. 所有 editor 语义都委托给 `@ek-aiot/2d-editor-agent`；MCP 层只做 schema/transport/document target
   glue。
3. document storage 显式化：工具调用必须带 `documentPath` 或 `sessionId`；默认没有隐藏全局当前文档。
4. 读/validate/diff/proposal 默认不写源文件；任何文件写入必须显式 opt-in，并有 allow-root、baseline 和
   atomic write 保护。
5. stdio 模式日志只写 stderr，且所有日志、错误、tool responses 都要脱敏。

---

## Parent Unit Analysis

- 父计划 Unit 5 文件列表只有 `server.ts`、`editorToolsAdapter.ts` 和 `documentStore.ts`。细化后需要拆出
  config、transport factory、tool modules、logger/redaction、fixtures 和 integration tests，否则 MCP
  server 容易把协议、文件 IO 和 editor tool logic 混在一起。
- 父计划说“Start with local stdio transport; design so Streamable HTTP can be added”。本计划将 stdio 作为
  MVP 必做；Streamable HTTP 只保留 transport abstraction 和 deferred docs，不在 Unit 5 MVP 中实现远程
  HTTP service。
- 父计划说“Write/apply tools require explicit document target and return a candidate document unless caller
  opted into mutation”。本计划将 proposal/diff 作为默认能力，把真正写文件放到 `--allow-write` / config
  保护下，且写入工具必须校验 baseline。
- 父计划的 docs 修改范围包括 `docs/integration.md` 和 `docs/integration-react.md`。Unit 5 应只补充外部
  MCP 模式的最小入口和安全边界；完整 Agent 集成文档仍留给 Unit 6。
- Unit 5 依赖 Unit 1，但不依赖 Unit 2 的 AI SDK runtime，也不依赖 Unit 3/4 的 UI。它可以复用 Unit 2 的
  redaction/audit 决策，但不得 import playground server code。

---

## Requirements

- R1. 新增 `apps/editor-mcp-server` 作为 private Node-only workspace app，可 build、typecheck、test。
- R2. MCP server 依赖 `@ek-aiot/2d-editor-agent` 作为唯一 editor 领域工具来源，不复制 context、
  validation、diff、proposal 业务逻辑。
- R3. MCP SDK 依赖只存在于 `apps/editor-mcp-server`，不得进入 `packages/editor-core`、
  `packages/editor-agent`、`packages/editor` 或 `packages/editor-react`。
- R4. 默认 transport 是 stdio；stdout 只能承载 MCP protocol messages，所有日志和诊断输出走 stderr。
- R5. document target 必须显式：工具调用使用 `documentPath` 或 `sessionId`；没有隐藏全局当前文档。
- R6. file-backed `documentPath` 必须解析到配置的 allowed roots 内，拒绝越界路径、目录、过大文件和非 JSON
  输入。
- R7. read tools 支持读取完整文档、上下文摘要、节点列表、required binding keys 和 capability metadata。
- R8. validate tools 支持对目标文档运行 Unit 1 deterministic validation，并返回结构化 issues 与 severity
  counts。
- R9. diff/proposal tools 支持比较当前 document 与 candidate document/path/session，并返回 proposal
  summary、risk、affected ids 和 domain diff；默认不写源文件。
- R10. 可选 mutation tool 只有在 server config 显式 `allowWrite` 时注册或启用；写入必须要求
  `documentPath`、baseline hash、candidate document，并执行原子写入。
- R11. tool inputs、tool outputs、logs 和 tests 不得泄漏 `bindingValues`、runtime dataset variable
  values、Authorization/Cookie/token/API key/password/secret-like values。
- R12. 错误必须是 MCP client 可理解的 typed errors 或 structured tool results；不能输出 raw stack/env dump。
- R13. `docs/integration.md` 和 `docs/integration-react.md` 补充外部 MCP 集成模式、安全边界和最小调试入口。
- R14. 自动化测试覆盖 package boundary、document store、MCP tool adapter、stdio/logging、proposal/diff、
  optional write guard 和 docs smoke。

**Parent trace:** 本计划推进父计划 R7、R8、R9，来源为
`docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`。

---

## Scope Boundaries

- 不实现模型调用、AI SDK runtime、prompt loop、provider API key 配置或 `/api/agent` endpoint。
- 不把 MCP SDK 或 transport dependency 加入任何发布编辑器包。
- 不实现 Vue/React Agent panel、approval UI 或 controller/store live apply。
- 不连接真实业务系统、设备台账、资产树、告警规则库或生产数据源。
- 不把 runtime `bindingValues`、dataset polling values、test session values 或 host token 写入
  `EditorDocument`、日志、tool output 或 fixture。
- 不让 MCP client 执行 arbitrary JavaScript 或任意 JSON patch；所有候选变更仍必须经 Unit 1 类型/校验/diff
  边界。
- 不默认写入本地文件；file mutation 是显式 opt-in，且必须有 baseline guard。
- 不在 Unit 5 MVP 实现 Streamable HTTP transport、auth、multi-tenant remote deployment 或 long-running
  server persistence。

### Deferred to Follow-Up Work

- Streamable HTTP transport、auth/session、remote deployment hardening。
- MCP prompts/resources/completion/capabilities beyond tools。
- 外部业务 catalog/resource tools，例如设备目录查询、点位搜索、资产树浏览。
- 与 Unit 3/4 approval UI 的跨进程联动。
- 长期审计日志持久化和 trace export。
- MCP server 发布策略：独立 npm package、example app，还是只保留 workspace app。

---

## Context & Research

### Relevant Code and Patterns

- `docs/plans/2026-05-17-001-feat-agent-native-editor-plan.md`: 父计划，定义 MCP adapter 初始目标。
- `docs/plans/2026-05-18-001-feat-agent-tool-core-unit1-plan.md`: Unit 1 细化计划，定义
  `@ek-aiot/2d-editor-agent` 的 provider-neutral context、validation、diff 和 tool catalog。
- `docs/plans/2026-05-18-002-feat-agent-runtime-adapter-unit2-plan.md`: Unit 2 细化计划，提供 host runtime
  redaction、proposal 和审计边界参考；Unit 5 不 import playground runtime。
- `docs/integration.md`: Vue 集成文档，需补充“外部 MCP server 是可选集成模式，不在 editor package 内置
  模型/runtime”。
- `docs/integration-react.md`: React 集成文档，需补充 React host 可独立使用 MCP server 读取/校验 JSON
  文档，但 React package 本身不依赖 MCP。
- `apps/http-dataset-server/package.json`: 当前 apps 下 lightweight private Node app 的 package pattern。
- `apps/http-dataset-server/src/server.mjs`: Node HTTP server 的 explicit config、JSON response 和测试式
  dependency injection 可参考；MCP server 不应复用 HTTP runtime route。
- `apps/playground/vite.config.ts`: local dev app config 可作为 workspace alias 参考，但 Unit 5 是 Node
  server app，不需要 Vue/Vite UI build。
- `packages/editor-core/src/utils/editorDocumentCodec.ts`: document parse/normalize/validation source of truth；
  `documentStore` 不应 ad hoc 解析 schema。
- `packages/editor-core/src/headless/document.ts`: export/normalize 语义来源。
- `packages/editor-core/src/runtime/requiredBindingKeys.ts`: MCP read tool 的 binding key 聚合来源，通过
  Unit 1 wrapper 使用。
- `packages/editor-core/src/runtime/datasets/conflicts.ts`: dataset conflict 语义来源，通过 Unit 1 wrapper
  使用。

### Institutional Learnings

- `docs/solutions/` 当前不存在；本计划没有可引用的历史 learnings。

### External References

- MCP TypeScript SDK docs describe server creation, tool registration and transports. See
  `https://modelcontextprotocol.io/docs/sdk` and `https://ts.sdk.modelcontextprotocol.io/documents/server.html`.
- MCP docs describe stdio transport as the local process transport and Streamable HTTP as the remote-capable
  transport. See `https://modelcontextprotocol.io/docs/concepts/transports`.
- MCP debugging docs recommend Inspector-based testing and keeping logs separate from protocol output. See
  `https://modelcontextprotocol.io/docs/tools/debugging`.
- MCP TypeScript SDK repository currently documents v2 split packages as pre-alpha and points production users to
  v1.x until the stable v2 release. See `https://github.com/modelcontextprotocol/typescript-sdk`.
- 2026-05-18 package check: stable `@modelcontextprotocol/sdk` is `1.29.0`; split packages
  `@modelcontextprotocol/server` and `@modelcontextprotocol/node` are `2.0.0-alpha.2`. Unit 5 should default to
  stable SDK unless implementation-time research explicitly chooses the alpha API.

---

## Key Technical Decisions

- **Create a private app, not a publishable editor package.** `apps/editor-mcp-server` can own MCP SDK and Node
  dependencies without polluting published Vue/React/core packages.
- **Default to stable MCP SDK for MVP.** Use `@modelcontextprotocol/sdk` unless implementation-time verification
  shows the split `@modelcontextprotocol/server` / `@modelcontextprotocol/node` packages are stable.
- **Transport boundary from day one.** `server.ts` should be thin CLI bootstrap; transport creation lives behind a
  small factory so Streamable HTTP can be added later without changing tool modules.
- **Explicit document targets.** Tools must receive `documentPath` or `sessionId`; the server never assumes the
  user's current editor state or cwd document.
- **Allowed roots for file access.** File IO defaults to the process cwd or configured workspace roots and rejects
  path traversal/out-of-root access.
- **Unit 1 owns editor semantics.** MCP adapter maps request schemas and results; it does not implement validation,
  binding key collection, document diff, risk classification or proposal semantics itself.
- **No model/provider dependencies.** External MCP clients provide the model loop. The server provides editor tools.
- **Stdio logging discipline.** stdout is protocol-only; logger writes JSON/text diagnostics to stderr and redacts
  sensitive fields.
- **Mutation is opt-in and guarded.** Default server exposes read/validate/diff/proposal only; write tools require
  explicit config, baseline hash and atomic file write.
- **Structured responses first.** Tool results should carry machine-readable JSON fields plus concise text summary,
  so MCP clients do not parse prose to inspect issues/diffs.

---

## Open Questions

### Resolved During Planning

- Unit 5 是否调用 AI SDK 或模型 provider？A：不调用。外部 MCP client 负责模型；server 只暴露 editor tools。
- Unit 5 是否复制 `@ek-aiot/2d-editor-agent` 校验/diff 逻辑？A：不复制。所有 editor 语义委托给 Unit 1。
- Unit 5 是否默认写入文档文件？A：不默认写。默认只读/validate/diff/proposal；写入必须显式 opt-in。
- Unit 5 是否实现 Streamable HTTP？A：MVP 不实现，只保留 transport abstraction；远程 HTTP/auth 后续处理。
- Unit 5 是否需要依赖 Vue/React packages？A：不需要。它处理 `EditorDocument` JSON 和 Unit 1 工具。

### Deferred to Implementation

- MCP SDK API 选择：实现前再次核验官方 docs/npm。若 split packages 已稳定，可采用新 API；否则使用
  `@modelcontextprotocol/sdk` stable API，并把 imports 隔离在 transport/server adapter 文件。
- Tool response 是否使用 SDK 的 `structuredContent`：若所选 SDK 版本支持，优先使用；否则返回 concise text
  + JSON content，同时在 adapter 内保留 typed result。
- Candidate document validation 函数来源：优先使用 Unit 1 public validator；若需要 schema-level parse，
  使用 core public codec，不在 MCP app 内写 schema parser。
- Optional write tool 是否作为注册时隐藏还是运行时返回 disabled result：以 MCP client discoverability 和
  safety 取舍决定，默认不可写必须清楚可见。
- Inspector smoke 的 exact command：跟随所选 MCP SDK/Inspector 当前版本，文档中避免写死过时命令。

---

## Output Structure

    apps/editor-mcp-server/
      package.json
      README.md
      tsconfig.json
      tsconfig.build.json
      vitest.config.ts
      src/
        index.ts
        server.ts
        config.ts
        logger.ts
        redaction.ts
        transports/
          createStdioTransport.ts
          createTransport.ts
        store/
          documentStore.ts
          documentTargets.ts
          documentHash.ts
        tools/
          editorToolsAdapter.ts
          readTools.ts
          validateTools.ts
          proposalTools.ts
          writeTools.ts
        __fixtures__/
          valid-document.json
          invalid-document.json
        __tests__/
          mcp-package-boundary.test.ts
          document-store.test.ts
          editor-tools-adapter.test.ts
          mcp-read-validate-tools.test.ts
          mcp-proposal-tools.test.ts
          mcp-write-guard.test.ts
          stdio-logging.test.ts
          mcp-server-smoke.test.ts

The tree is explicit for planning. Implementation may merge small files if readability improves, but package
boundary, document store, tool adapter, transport, redaction and write guard must remain separate concerns.

---

## High-Level Technical Design

```mermaid
flowchart TB
  Client["External MCP client / Inspector"]
  Transport["stdio transport"]
  Server["MCP server"]
  Adapter["editorToolsAdapter"]
  Store["documentStore"]
  AgentTools["@ek-aiot/2d-editor-agent"]
  Core["@ek-aiot/2d-editor-core codecs/helpers"]
  Logger["stderr redacted logger"]

  Client --> Transport
  Transport --> Server
  Server --> Adapter
  Adapter --> Store
  Adapter --> AgentTools
  Store --> Core
  Adapter --> Logger
  Server --> Logger
```

### MCP Tool Surface

| Tool | Mode | Purpose | Mutation |
|---|---|---|---|
| `read_editor_context` | read | Return Unit 1 compact context summary for a document target | No |
| `read_editor_document` | read | Return normalized full document when explicitly requested | No |
| `list_editor_nodes` | read | Return compact node inventory and selected/session metadata | No |
| `collect_required_binding_keys` | read | Return runtime keys derived by Unit 1/core helpers | No |
| `validate_editor_document` | read | Return deterministic issues and severity counts | No |
| `diff_editor_documents` | proposal | Compare current target and candidate target/document | No |
| `create_editor_change_proposal` | proposal | Package candidate document + diff + risk for client review | No |
| `save_editor_candidate_document` | write | Optional opt-in atomic file write with baseline guard | Yes, disabled by default |

### Document Target Policy

| Target | Allowed by default | Notes |
|---|---|---|
| `documentPath` under allowed root | Yes | Read JSON file, parse/normalize, return hash |
| `documentPath` outside allowed root | No | Return access denied error |
| Directory path | No | Return invalid target error |
| Non-JSON or oversized file | No | Return invalid target / file too large |
| `sessionId` created by tool call | Yes | Explicit in-memory session; server-lifetime only |
| Hidden global current document | No | Avoid ambiguous client state |

### Mutation Policy

| Server config | Tool registration / behavior |
|---|---|
| default `allowWrite=false` | write tool absent or returns disabled result; read/proposal tools available |
| `allowWrite=true` | write tool requires target path, baseline hash, candidate document and atomic write |
| baseline mismatch | reject write; include current hash and no partial output |
| candidate invalid | reject write; include validation summary |
| write success | return new hash, diff summary and redacted audit record id |

---

## Implementation Units

### U1. MCP App Scaffold and Dependency Boundary

**Goal:** Create `apps/editor-mcp-server` as a private Node-only MCP adapter app with strict dependency
boundaries.

**Requirements:** R1, R2, R3, R14

**Dependencies:** Parent Unit 1 package scaffold complete enough for `@ek-aiot/2d-editor-agent`.

**Files:**
- Create: `apps/editor-mcp-server/package.json`
- Create: `apps/editor-mcp-server/tsconfig.json`
- Create: `apps/editor-mcp-server/tsconfig.build.json`
- Create: `apps/editor-mcp-server/vitest.config.ts`
- Create: `apps/editor-mcp-server/src/index.ts`
- Create: `apps/editor-mcp-server/src/__tests__/mcp-package-boundary.test.ts`
- Modify: `package.json`
- Read: `apps/http-dataset-server/package.json`
- Read: `packages/editor-agent/package.json`
- Read: `packages/editor-core/package.json`

**Approach:**
- Mark package private and ESM-only. Add scripts for `build`, `typecheck`, `test`, `dev` and `start`.
- Add direct dependency on `@ek-aiot/2d-editor-agent`. Add direct dependency on `@ek-aiot/2d-editor-core` only if
  document parse/hash boundaries need public core helpers not re-exported by Unit 1.
- Add MCP SDK and schema dependency in this app only. Default plan is `@modelcontextprotocol/sdk` + `zod` unless
  implementation-time research selects stable split packages.
- Add local dev dependency on Node/TypeScript/Vitest tooling consistent with other workspace packages.
- Keep root script changes minimal: optional convenience script such as `dev:mcp` / `test:mcp`, not required for
  workspace discovery because `pnpm-workspace.yaml` already covers `apps/*`.
- Add boundary test scanning package metadata and source imports for forbidden dependencies in published packages
  and for forbidden imports inside MCP app itself.

**Test scenarios:**
- Happy path: package metadata is private, ESM-only and has build/typecheck/test scripts.
- Happy path: dependencies include MCP SDK, zod and `@ek-aiot/2d-editor-agent`.
- Boundary: MCP SDK dependency appears only in `apps/editor-mcp-server/package.json`.
- Boundary: app source does not import Vue, React, Pinia, Konva DOM APIs, AI SDK or provider SDKs.
- Boundary: `packages/editor-core`, `packages/editor-agent`, `packages/editor` and `packages/editor-react`
  package metadata do not gain MCP SDK dependencies.

**Verification:**
- `pnpm -C apps/editor-mcp-server typecheck`
- `pnpm -C apps/editor-mcp-server test -- src/__tests__/mcp-package-boundary.test.ts`

---

### U2. Server Config, CLI Boundary, and Transport Abstraction

**Goal:** Add a thin CLI/server bootstrap that defaults to stdio and keeps transport choices isolated.

**Requirements:** R1, R4, R6, R12, R14

**Dependencies:** U1

**Files:**
- Create: `apps/editor-mcp-server/src/server.ts`
- Create: `apps/editor-mcp-server/src/config.ts`
- Create: `apps/editor-mcp-server/src/transports/createTransport.ts`
- Create: `apps/editor-mcp-server/src/transports/createStdioTransport.ts`
- Create: `apps/editor-mcp-server/src/__tests__/mcp-server-smoke.test.ts`
- Read: MCP SDK docs for selected version

**Approach:**
- Parse a minimal config surface:
  - transport: `stdio` only for MVP
  - allowed roots: default process cwd, configurable via CLI/env
  - max document bytes
  - `allowWrite` default false
  - log level
- Keep `server.ts` responsible for config parse, dependency construction and `connect()`, not tool logic.
- Define transport factory interface so future Streamable HTTP can plug in without changing tool registration.
- In stdio mode, never print banners or diagnostics to stdout.
- Return startup errors through stderr and non-zero exit, not protocol stdout.
- Keep config values serializable and testable without spawning the real server where possible.

**Test scenarios:**
- Happy path: default config resolves stdio transport, cwd allowed root, write disabled and sane file size limit.
- Happy path: explicit allowed root resolves to normalized absolute path internally while docs/tests reference
  repo-relative fixture paths.
- Edge case: unsupported transport returns config error before server connect.
- Edge case: invalid allowed root returns startup error.
- Protocol: starting server with stdio config does not write startup banner to stdout.

**Verification:**
- `pnpm -C apps/editor-mcp-server test -- src/__tests__/mcp-server-smoke.test.ts`

---

### U3. Document Store, Target Resolution, and Hashing

**Goal:** Provide safe file/in-memory document target handling for all MCP tools.

**Requirements:** R5, R6, R10, R11, R12, R14

**Dependencies:** U1, U2

**Files:**
- Create: `apps/editor-mcp-server/src/store/documentStore.ts`
- Create: `apps/editor-mcp-server/src/store/documentTargets.ts`
- Create: `apps/editor-mcp-server/src/store/documentHash.ts`
- Create: `apps/editor-mcp-server/src/__fixtures__/valid-document.json`
- Create: `apps/editor-mcp-server/src/__fixtures__/invalid-document.json`
- Create: `apps/editor-mcp-server/src/__tests__/document-store.test.ts`
- Read: `packages/editor-core/src/utils/editorDocumentCodec.ts`
- Read: `packages/editor-core/src/headless/document.ts`
- Read: `docs/schema.md`

**Approach:**
- Implement a `DocumentStore` abstraction with:
  - `load(target)` returning normalized document, source metadata and hash
  - `createSession(document)` returning explicit session id and hash
  - `loadCandidate(input)` for candidate document/path/session
  - optional `write(target, candidate, baselineHash)` behind config
- Resolve `documentPath` against allowed roots. Reject traversal/out-of-root paths after realpath or normalized
  path checks.
- Enforce max file size before parsing.
- Parse JSON and validate/normalize through core/Unit 1 public helpers, not ad hoc schema checks.
- Compute stable document hash from normalized exported document, not raw file bytes.
- In-memory sessions are server-lifetime only and require explicit ids; no implicit active document.
- Keep candidate documents as values until an explicit write tool calls `write`.

**Test scenarios:**
- Happy path: valid fixture document loads, normalizes and returns stable hash.
- Happy path: in-memory session can be created and loaded by explicit session id.
- Happy path: candidate document object can be parsed and hashed without writing a file.
- Edge case: missing path returns typed not-found error.
- Edge case: path outside allowed root is rejected.
- Edge case: directory path and oversized file are rejected before parse.
- Edge case: invalid JSON returns parse error with no raw payload dump.
- Edge case: invalid editor document returns validation/parse error and no partial document.
- Security: target errors and metadata do not expose token-like field values embedded in a malformed document.

**Verification:**
- `pnpm -C apps/editor-mcp-server test -- src/__tests__/document-store.test.ts`

---

### U4. Redacted Logger and Stdio Safety

**Goal:** Add logging and redaction utilities that keep stdio protocol clean and prevent sensitive value leaks.

**Requirements:** R4, R11, R12, R14

**Dependencies:** U2

**Files:**
- Create: `apps/editor-mcp-server/src/logger.ts`
- Create: `apps/editor-mcp-server/src/redaction.ts`
- Create: `apps/editor-mcp-server/src/__tests__/stdio-logging.test.ts`
- Read: `docs/data-protocol.md`
- Read: `docs/plans/2026-05-18-002-feat-agent-runtime-adapter-unit2-plan.md`

**Approach:**
- Logger writes to stderr only. Do not use `console.log` in server/runtime paths.
- Redact by key name and value shape:
  - authorization, cookie, token, apiKey, key, password, secret
  - bearer tokens and long opaque strings
  - runtime variable maps and `bindingValues` if they appear in unexpected input
- Error normalizer returns safe `code`, `message`, optional `details` and internal log summary.
- Tool results may contain document metadata/diff summaries, but not raw stack traces or env dumps.
- Tests should spy on stdout/stderr or logger sinks without requiring real MCP client process.

**Test scenarios:**
- Happy path: info/error logs go to stderr sink, not stdout sink.
- Security: nested `Authorization`, `cookie`, `token`, `apiKey`, `password` and `secret` fields are redacted.
- Security: accidental `bindingValues` and `runtimeDatasetVariables` maps are redacted in logs.
- Error path: thrown Error with stack becomes safe client error plus redacted internal log event.
- Protocol: server bootstrap and tool registration produce no stdout diagnostic text.

**Verification:**
- `pnpm -C apps/editor-mcp-server test -- src/__tests__/stdio-logging.test.ts`

---

### U5. MCP Tool Adapter Around Unit 1 Catalog

**Goal:** Convert provider-neutral Unit 1 tools into MCP tool registrations without duplicating editor logic.

**Requirements:** R2, R3, R7, R8, R9, R11, R12, R14

**Dependencies:** U1, U3, U4

**Files:**
- Create: `apps/editor-mcp-server/src/tools/editorToolsAdapter.ts`
- Create: `apps/editor-mcp-server/src/tools/readTools.ts`
- Create: `apps/editor-mcp-server/src/tools/validateTools.ts`
- Create: `apps/editor-mcp-server/src/tools/proposalTools.ts`
- Create: `apps/editor-mcp-server/src/__tests__/editor-tools-adapter.test.ts`
- Read: `packages/editor-agent/src/tools/createEditorAgentTools.ts`
- Read: `packages/editor-agent/src/types.ts`

**Approach:**
- Build `createEditorMcpTools({ documentStore, agentToolFactory, logger, config })`.
- Register MCP tools using selected SDK APIs. Keep SDK imports in adapter/transport modules, not document store or
  domain helper files.
- Map MCP input schemas to target-aware tool inputs:
  - `documentPath` or `sessionId`
  - optional selected ids/material summary/mode/runtime dataset variable names
  - candidate document/path/session for diff/proposal
- Delegate execution to Unit 1 functions/tool catalog after loading document targets.
- Return structured JSON-safe results with concise summary text.
- Preserve Unit 1 tool names where possible; when MCP naming needs adjustment, keep a mapping table in adapter tests.
- Normalize all adapter errors through redacted error helper.

**Test scenarios:**
- Happy path: adapter registers expected read/validate/proposal tool names.
- Happy path: each registered tool has schema, description and stable metadata.
- Happy path: adapter delegates validation/diff to injected Unit 1 tool factory.
- Edge case: missing `documentPath` and `sessionId` returns typed invalid target error.
- Edge case: Unit 1 tool throws; adapter returns safe tool error and redacted log.
- Boundary: adapter source does not reimplement validation issue codes or diff classification tables.

**Verification:**
- `pnpm -C apps/editor-mcp-server test -- src/__tests__/editor-tools-adapter.test.ts`

---

### U6. Read and Validate MCP Tools

**Goal:** Expose safe read-only MCP tools for document context, node inventory, required binding keys and
validation.

**Requirements:** R7, R8, R11, R12, R14

**Dependencies:** U3, U5

**Files:**
- Create or extend: `apps/editor-mcp-server/src/tools/readTools.ts`
- Create or extend: `apps/editor-mcp-server/src/tools/validateTools.ts`
- Create: `apps/editor-mcp-server/src/__tests__/mcp-read-validate-tools.test.ts`
- Read: `docs/plans/2026-05-18-001-feat-agent-tool-core-unit1-plan.md`

**Approach:**
- Implement read tools:
  - context summary
  - full normalized document read when explicitly requested
  - node inventory
  - required binding keys
  - capability metadata
- Implement validate tool returning Unit 1 issues with severity counts and affected ids.
- For full document read, require explicit tool input such as `includeDocument: true` if the tool normally returns
  summary; avoid accidental document dumps in context/list tools.
- Include document hash and source metadata in responses so clients can use baseline guard for later proposal/write.
- Do not include runtime values; document files should not contain them, and any unexpected runtime-only fields must be
  ignored or redacted.

**Test scenarios:**
- Happy path: `read_editor_context` on valid fixture returns document summary, node counts and hash.
- Happy path: `list_editor_nodes` returns compact node inventory without full document payload.
- Happy path: `collect_required_binding_keys` returns Unit 1/core-derived keys.
- Happy path: `validate_editor_document` returns deterministic issue list and severity counts for invalid fixture.
- Edge case: full document read requires explicit opt-in and returns normalized document.
- Security: read/validate responses exclude `bindingValues`, runtime dataset variable values and token-like fields.
- Error path: invalid target returns typed tool error and no partial document content.

**Verification:**
- `pnpm -C apps/editor-mcp-server test -- src/__tests__/mcp-read-validate-tools.test.ts`

---

### U7. Diff and Proposal MCP Tools

**Goal:** Let MCP clients package candidate document changes into reviewable proposals without mutating source
documents.

**Requirements:** R9, R11, R12, R14

**Dependencies:** U3, U5, U6

**Files:**
- Create or extend: `apps/editor-mcp-server/src/tools/proposalTools.ts`
- Create: `apps/editor-mcp-server/src/__tests__/mcp-proposal-tools.test.ts`
- Read: `packages/editor-agent/src/validation/diffEditorDocuments.ts`
- Read: `docs/plans/2026-05-18-001-feat-agent-tool-core-unit1-plan.md`

**Approach:**
- Implement `diff_editor_documents` with current target + candidate target/document input.
- Implement `create_editor_change_proposal` that:
  - loads current document and candidate document
  - validates candidate
  - computes domain diff through Unit 1
  - returns proposal id, baseline hash, candidate hash, risk counts, affected ids and summary
  - optionally stores candidate in explicit in-memory session for a later write tool
- Do not write candidate document to source path in these tools.
- Reject malformed candidate document before diff/proposal packaging.
- If diff is empty, return no-change proposal status and mark write/apply unavailable.
- Keep response size bounded via Unit 1 truncation metadata or adapter-level max records.

**Test scenarios:**
- Happy path: changing node name/device binding returns proposal with baseline hash, candidate hash and diff records.
- Happy path: candidate from in-memory object and candidate from path both work.
- Happy path: proposal stores candidate session only when explicitly requested.
- Edge case: identical current/candidate returns no-change status and no destructive risk.
- Edge case: candidate parse/validation error returns typed error and no proposal id.
- Edge case: baseline source document is reloaded per call; no stale hidden cache is used.
- Security: proposal response summarizes candidate and diff without dumping entire document by default.

**Verification:**
- `pnpm -C apps/editor-mcp-server test -- src/__tests__/mcp-proposal-tools.test.ts`

---

### U8. Optional Write Guard and Atomic Candidate Save

**Goal:** Provide a guarded opt-in write path for local workflows while keeping read/proposal safe by default.

**Requirements:** R10, R11, R12, R14

**Dependencies:** U3, U4, U7

**Files:**
- Create: `apps/editor-mcp-server/src/tools/writeTools.ts`
- Create: `apps/editor-mcp-server/src/__tests__/mcp-write-guard.test.ts`
- Modify: `apps/editor-mcp-server/src/tools/editorToolsAdapter.ts`
- Modify: `apps/editor-mcp-server/src/store/documentStore.ts`

**Approach:**
- When `allowWrite=false`, either do not register `save_editor_candidate_document` or make it return a disabled
  result. Pick one behavior and test it.
- When `allowWrite=true`, require:
  - source `documentPath`
  - candidate document/session/path
  - expected baseline hash from a previous read/proposal
  - optional output path; default source overwrite only if explicitly requested
- Before writing, reload source document and compare current hash to baseline.
- Validate/normalize candidate and compute diff summary before write.
- Write atomically through temporary file + rename where supported.
- Return new hash, written path, diff summary and safe status. Do not log full document.
- If writing to a different output path, still require output path under allowed root.

**Test scenarios:**
- Happy path: with `allowWrite=true`, baseline match writes candidate atomically and returns new hash.
- Edge case: with `allowWrite=false`, write tool cannot mutate file.
- Edge case: baseline mismatch rejects write and leaves file unchanged.
- Edge case: output path outside allowed root is rejected.
- Edge case: invalid candidate rejects write and leaves file unchanged.
- Edge case: write failure cleans temporary file when possible.
- Security: write logs include paths/hashes/status only, not full document or token-like values.

**Verification:**
- `pnpm -C apps/editor-mcp-server test -- src/__tests__/mcp-write-guard.test.ts`

---

### U9. MCP Server Smoke and Inspector Readiness

**Goal:** Prove that a real MCP client can discover and invoke the server tools through stdio.

**Requirements:** R4, R7, R8, R9, R12, R14

**Dependencies:** U2, U5, U6, U7

**Files:**
- Create or extend: `apps/editor-mcp-server/src/__tests__/mcp-server-smoke.test.ts`
- Modify: `apps/editor-mcp-server/README.md`
- Read: MCP Inspector docs for selected SDK version

**Approach:**
- Add an integration-style test using the selected MCP SDK client test utilities or a spawned server process.
- Verify tool discovery returns the expected tool names.
- Invoke read/validate tools against fixtures through the same registered server path used by stdio runtime.
- Invoke proposal tool and confirm it does not mutate fixture file.
- Assert server diagnostics are stderr-only in stdio mode.
- README includes Inspector smoke instructions without requiring model provider keys.

**Test scenarios:**
- Happy path: client discovers read/validate/proposal tools.
- Happy path: client invokes `validate_editor_document` on fixture and receives structured issues.
- Happy path: client invokes proposal tool and source fixture hash stays unchanged.
- Edge case: invalid document path returns MCP/tool error without crashing server.
- Protocol: stdout contains only protocol traffic; diagnostics are stderr-only.

**Verification:**
- `pnpm -C apps/editor-mcp-server test -- src/__tests__/mcp-server-smoke.test.ts`
- Manual MCP Inspector smoke after implementation

---

### U10. Integration Docs and Operational Notes

**Goal:** Document the external MCP integration mode and safety boundaries without overstating production readiness.

**Requirements:** R13, R14

**Dependencies:** U1-U9

**Files:**
- Create: `apps/editor-mcp-server/README.md`
- Modify: `docs/integration.md`
- Modify: `docs/integration-react.md`
- Create or extend: `apps/editor-mcp-server/src/__tests__/mcp-package-boundary.test.ts`

**Approach:**
- README should explain:
  - this app exposes editor tools over MCP
  - it does not call models and does not need provider API keys
  - default stdio transport and Inspector/dev-client usage
  - allowed roots and explicit document targets
  - read/validate/proposal default behavior
  - write opt-in and baseline guard
  - stdout/stderr logging rule
  - privacy boundary around runtime values and secrets
- `docs/integration.md` should add a concise Vue note: external MCP server can inspect/exported
  `EditorDocument` JSON, while `@ek-aiot/2d-editor` remains MCP-free.
- `docs/integration-react.md` should add a concise React note: React hosts can use MCP server out-of-process for
  document JSON workflows, while `@ek-aiot/2d-editor-react` remains MCP-free.
- Add doc smoke assertions for key safety phrases if local test style accepts raw-file checks.

**Test scenarios:**
- Happy path: README contains startup/config, tool categories and Inspector smoke sections.
- Boundary: docs state no model/provider key is needed by MCP server.
- Boundary: docs state stdio logs must not go to stdout.
- Boundary: docs state write is disabled by default and requires baseline guard.
- Security: docs examples do not include real token values, `bindingValues` payloads or provider env dumps.

**Verification:**
- `pnpm -C apps/editor-mcp-server test -- src/__tests__/mcp-package-boundary.test.ts`
- `pnpm format:check`

---

## Sequencing

1. U1 first: app package and dependency boundary must exist before MCP imports appear.
2. U2 next: config/transport boundary controls stdio behavior and future HTTP extension.
3. U3 before tools: document target safety is required for every MCP tool.
4. U4 can proceed with U3: logging/redaction is independent and should be ready before tool errors are exposed.
5. U5 registers the adapter once document store and logger exist.
6. U6 adds read/validate tools first, because they are safest and prove Unit 1 delegation.
7. U7 adds diff/proposal once read/validate baseline and hashes are stable.
8. U8 adds optional mutation only after proposal and baseline hash semantics are tested.
9. U9 verifies real MCP discover/invoke flow through stdio.
10. U10 closes docs and operational notes.

---

## System-Wide Impact

- Adds a new private workspace app under `apps/editor-mcp-server`.
- Published editor packages remain MCP-free, AI-free and provider-free.
- External agents gain a standards-based way to inspect exported editor documents and create reviewable candidate
  changes.
- File access becomes a new local risk surface, controlled by allowed roots, explicit targets, size limits and
  disabled-by-default writes.
- Existing Vue/React playgrounds and editor shells are unchanged unless users explicitly run the MCP server
  separately.
- Root recursive `pnpm -r build/typecheck/test` may include the new app if it defines matching scripts.

---

## Risks

| Risk | Mitigation |
|---|---|
| MCP adapter becomes a second editor implementation | Delegate to Unit 1 tool catalog; tests inject spies and scan for duplicated issue/diff tables |
| MCP SDK version/API churn | Isolate SDK imports in adapter/transport modules; verify npm/docs at implementation time |
| stdio protocol polluted by logs | Logger writes stderr only; tests assert no stdout diagnostics |
| Arbitrary local file read/write | Allowed roots, explicit document targets, size limits, JSON-only parse and write opt-in |
| Source file overwritten after external edits | Baseline hash check before optional write |
| Candidate proposal mutates file too early | Diff/proposal tools never write; mutation isolated to disabled-by-default write tool |
| Secrets leak through logs/tool errors | Shared redaction helper and tests for token-like/binding/runtime fields |
| Full document dumps overwhelm MCP client | Summary-first responses, explicit full-document opt-in and bounded diff records |
| Published packages gain MCP dependency | Package/source boundary tests across editor packages |

---

## Acceptance Checklist

- `apps/editor-mcp-server` builds, typechecks and tests as a private Node-only app.
- MCP SDK dependency is limited to `apps/editor-mcp-server`.
- MCP server starts in stdio mode without writing diagnostics to stdout.
- Tool discovery exposes read/validate/diff/proposal tools with stable names and descriptions.
- All editor semantics delegate to `@ek-aiot/2d-editor-agent`.
- `documentPath` access is restricted to allowed roots and rejects traversal/out-of-root paths.
- Document store supports explicit file targets and explicit in-memory sessions.
- Read/context/list/key tools return structured, JSON-safe summaries.
- Validation tool returns Unit 1 deterministic issues and severity counts.
- Diff/proposal tools return baseline hash, candidate hash, summary, risk and affected ids without writing source.
- Optional write path is disabled by default.
- When enabled, write path requires baseline hash and uses atomic write.
- Logs and client errors redact token/API key/cookie/password/secret-like values.
- Tool outputs/logs exclude runtime `bindingValues` and runtime dataset variable values.
- `docs/integration.md`, `docs/integration-react.md` and `apps/editor-mcp-server/README.md` describe MCP mode and
  safety boundaries.
- `pnpm -C apps/editor-mcp-server test`, `pnpm -C apps/editor-mcp-server typecheck` and format checks pass.
