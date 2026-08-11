# 独立 Ant Design Pro 宿主与 React Agent 内部演示

Status: ready-for-agent

## Problem Statement

当前 2D Editor 已经提供框架无关的画布核心、Vue 壳层、React 壳层、共享 Agent 协议和可部署形态的参考 Agent 服务，但它们尚未组成一个可供内部人员通过浏览器访问的 React Agent 演示产品。

用户希望新建一个独立、长期维护的 Ant Design Pro 宿主应用，通过公开 npm 包消费编辑器，而不是把具体宿主加入组件仓库。该宿主首先用于内部受限演示：访问者应能登录、完成真实的二维拖放编辑，并通过具有完整执行过程的 AI Agent 修改画布。当前 React 壳层没有 Agent 工作区，Agent 客户端状态与工具执行仍归属 Vue 包；现有 Agent 服务也没有宿主用户授权、演示数据清理、并发限制、容器健康检查和发布镜像。

本阶段不需要正式画布文档服务。若因此完全跳过文档提交边界，Agent 写工具将无法可靠生成执行回执；若把临时演示状态误当成正式持久化，又会破坏现有文档提交和恢复语义。方案必须明确提供一个短命、受限且可替换的演示文档会话，同时保持未来接入宿主文档服务的接口边界。

## Solution

创建一个独立私有的 Ant Design Pro V6 / React 19 宿主仓库，作为未来产品宿主的长期基础，但把首个里程碑限定为内部桌面演示。宿主通过 npm 官方公开 `@ek-aiot` scope 消费同步版本的编辑器包，通过 Nginx 接入现有 Cookie 登录体系，并通过 Docker Compose 运行 Nginx、Agent Server 和 PostgreSQL。

在 2D Editor 仓库中建立独立的 `@ek-aiot/2d-editor-agent` 包，将框架无关的 Agent 状态机、风险策略和工具协调从 Vue 壳层中抽出。Vue 与 React 壳层分别提供响应式绑定、工具端口和界面，并完整实现同一个 Agent 工具目录版本 3。React 壳层新增显式启用的 Agent 能力，未配置时保持现有行为。

演示画布使用演示文档会话：稳定 `documentRef`、`EditorDocument`、revision、提交结果和 `toolCallId` 幂等记录保存在当前浏览器标签页的 `sessionStorage`。刷新可以恢复，退出登录时销毁，不承诺跨标签页、跨设备或并发编辑。Agent 会话、事件流、执行回执和任务继续由 PostgreSQL 保存，并在终止 24 小时后清理。

宿主身份服务继续负责登录、登出和用户信息。Nginx 使用鉴权子请求校验同源 HttpOnly Cookie，从用户信息响应头取得稳定 `userId`，覆盖浏览器可伪造的身份头后再代理 Agent HTTP/SSE。Agent Server 把首次出现的演示 `documentRef` 绑定到该 Agent 授权主体，并拒绝其他用户访问。

本仓库通过 Git tag 同步发布版本化公开 npm 包和私有 GHCR Agent Server 镜像。宿主仓库固定 npm 版本与镜像 digest，拥有最终 Nginx、Docker Compose、证书、认证接入和手动部署工作流。

## User Stories

1. As an internal visitor, I want to sign in with the existing identity service, so that only authorized people can access the demonstration.
2. As an internal visitor, I want an expired or invalid login session to redirect me to sign-in, so that the editor and Agent are not exposed anonymously.
3. As an internal visitor, I want to see my current authenticated identity in the host application, so that I know which account owns the demonstration session.
4. As an internal visitor, I want to sign out explicitly, so that my Agent connection and temporary canvas state are destroyed.
5. As an internal visitor, I want the application to open directly into a usable editor workspace after sign-in, so that the product demonstrates editing rather than a marketing landing page.
6. As an internal visitor, I want to drag materials onto the canvas, so that I can demonstrate direct 2D composition.
7. As an internal visitor, I want to select, move, resize and rotate nodes, so that I can demonstrate normal canvas manipulation.
8. As an internal visitor, I want to edit names, text, appearance and visibility, so that I can demonstrate property editing.
9. As an internal visitor, I want to use undo and redo for my own edits, so that mistakes are recoverable during a demonstration.
10. As an internal visitor, I want the editor to occupy a stable desktop workspace without zero-size or shifting canvas layout, so that interactions remain predictable.
11. As an internal visitor, I want to open an Agent workspace from the React editor, so that AI assistance is part of the editor rather than a separate application.
12. As an internal visitor, I want to create, select, rename, archive and delete Agent conversations, so that React exposes the same conversation lifecycle as Vue.
13. As an internal visitor, I want to send a natural-language editing intent, so that the Agent can change the canvas on my behalf.
14. As an internal visitor, I want to see the model's actual raw reasoning trace, so that the demonstration shows the configured complete Agent experience.
15. As an internal visitor, I want to see execution plans for complex work, so that I understand what the Agent intends to do.
16. As an internal visitor, I want to see tool calls and their outcomes in one execution trace, so that canvas changes are auditable.
17. As an internal visitor, I want formatted final replies, so that completed work is easy to understand.
18. As an internal visitor, I want the Agent to inspect the current workspace, nodes, selection, materials, canvas settings and history, so that actions use current evidence.
19. As an internal visitor, I want the Agent to create nodes from available materials, so that it can build visible compositions.
20. As an internal visitor, I want the Agent to move, transform, rename, restyle and hide existing nodes, so that it can refine a composition.
21. As an internal visitor, I want the Agent to duplicate, delete, align, distribute and reorder nodes, so that common multi-object operations are supported.
22. As an internal visitor, I want the Agent to create a visual pipe from ordered points, so that the demonstration can show connected equipment layouts.
23. As an internal visitor, I want the Agent to operate on resolved stable targets, so that descriptions do not silently affect the wrong node.
24. As an internal visitor, I want ambiguous targets highlighted and presented for clarification, so that I can choose instead of allowing the model to guess.
25. As an internal visitor, I want high-risk and large changes to stop at a confirmation gate, so that I retain control over destructive work.
26. As an internal visitor, I want approval to apply only to the exact proposal and document revision I saw, so that stale approval cannot authorize different work.
27. As an internal visitor, I want to stop an active Agent turn, so that it does not continue unwanted work.
28. As an internal visitor, I want already completed effects to remain after stopping, so that stopping does not unexpectedly roll back visible progress.
29. As an internal visitor, I want partial completion to be reported distinctly from complete failure, so that I know which canvas changes remain.
30. As an internal visitor, I want repeated delivery of the same tool call to avoid duplicate canvas effects, so that reconnects are safe.
31. As an internal visitor, I want an uncertain commit outcome to enter a reconciliation state, so that the system does not guess whether an edit happened.
32. As an internal visitor, I want external canvas changes to interrupt stale Agent execution, so that the Agent does not continue against an obsolete revision.
33. As an internal visitor, I want to refresh the current tab and recover the current canvas, revision, conversation and Agent timeline, so that an accidental refresh does not end the demo.
34. As an internal visitor, I want closing the tab or signing out to end the demonstration document session, so that temporary state is not presented as permanent storage.
35. As an internal visitor, I want another signed-in user to be unable to subscribe to my `documentRef`, so that internal access still has user isolation.
36. As an internal visitor, I want Agent streaming to reconnect after temporary network interruption, so that responses and tool execution can continue from the last cursor.
37. As an internal visitor, I want an expired login to prevent future Agent commands and reconnects, so that a stale browser cannot continue using the service.
38. As an internal demonstrator, I want up to ten people to keep the application open at once, so that a small internal audience can use it.
39. As an internal demonstrator, I want at most three Agent turns to call the model concurrently, so that model usage and server load remain bounded.
40. As an internal demonstrator, I want additional Agent turns to wait rather than fail under the concurrency limit, so that short bursts remain understandable.
41. As an internal demonstrator, I want a deterministic fake model available for automated acceptance, so that CI does not depend on model availability or cost.
42. As an internal demonstrator, I want an explicit real DeepSeek smoke test, so that credentials and provider compatibility can be checked before a presentation.
43. As an editor maintainer, I want React and Vue to use one Agent client core, so that recovery, approval and execution semantics do not diverge.
44. As an editor maintainer, I want React and Vue to advertise only fully implemented Agent tool catalog versions, so that capability negotiation is truthful.
45. As an editor maintainer, I want the React Agent capability to remain opt-in, so that existing React consumers are not affected by an upgrade.
46. As an editor maintainer, I want canvas core to remain independent of Agent code, so that non-Agent consumers keep a focused dependency graph.
47. As an editor maintainer, I want the Agent protocol package to remain free of UI, framework and server implementation dependencies, so that it stays a shared contract.
48. As an editor maintainer, I want all related npm packages to share one pre-1.0 version, so that a compatible release set is obvious.
49. As an application host developer, I want to install released public npm packages rather than workspace or Git dependencies, so that the independent application consumes production-like artifacts.
50. As an application host developer, I want React, ReactDOM and Konva to remain peer dependencies, so that the host controls framework instances and avoids duplicates.
51. As an application host developer, I want to configure Agent transport and document commit adapters without knowing the Agent state machine internals, so that host integration stays small.
52. As an application host developer, I want the user information endpoint to continue returning JSON while also providing a trusted user ID response header, so that both the browser and Nginx can consume it.
53. As an operations engineer, I want the Agent Server to run as a versioned private OCI image, so that the demonstration server does not build application source during deployment.
54. As an operations engineer, I want health and readiness checks, so that Compose and deployment automation can distinguish startup from a usable service.
55. As an operations engineer, I want Agent Server shutdown to drain HTTP, worker and database resources, so that redeployment does not leave ambiguous turns.
56. As an operations engineer, I want PostgreSQL data in a persistent volume, so that container recreation does not immediately destroy active Agent history.
57. As an operations engineer, I want terminated demonstration Agent data deleted after 24 hours, so that orphaned sessions do not grow indefinitely.
58. As an operations engineer, I want TLS terminated for the demonstration domain, so that secure login cookies and Agent transport work correctly.
59. As an operations engineer, I want Nginx to disable buffering and use appropriate timeouts for SSE, so that streamed events arrive promptly.
60. As an operations engineer, I want model credentials and npm/GHCR credentials excluded from frontend builds and repository files, so that secrets remain server-side.
61. As an artifact releaser, I want Git tags to publish synchronized npm packages and the matching Agent Server image, so that protocol-compatible artifacts are produced together.
62. As an artifact releaser, I want the host deployment to be manually promoted, so that a commit to `main` cannot automatically replace the demonstration.
63. As an artifact releaser, I want the host to pin the Agent image by digest, so that a mutable image tag cannot change a deployed release unexpectedly.
64. As an eventual product developer, I want to replace the demonstration document adapter with a host document service without changing Agent protocol semantics, so that the demo can evolve into a persistent product.

## Implementation Decisions

- The work spans two private repositories. The existing 2D Editor repository owns reusable npm packages, the reference Agent Server and its OCI image. A new independent host repository owns the Ant Design Pro application, identity integration, Nginx, certificates, Docker Compose and deployment workflow.
- The new host is a long-lived product foundation. Its first milestone is deliberately limited to an internal, authenticated, desktop demonstration.
- The host uses Ant Design Pro V6, React 19 and Umi Max 4. The editor route uses a full-height client-rendered workspace and does not enable SSR for the browser-first editor.
- Published packages use the existing `@ek-aiot` npm scope with public access on the official npm registry.
- The synchronized `0.2.0` release contains the Agent protocol, editor core, shared Agent client core, Vue shell and React shell. Internal dependencies use exact versions. React, ReactDOM, Vue, Pinia and Konva remain peer dependencies of their applicable shells.
- The framework-neutral Agent client core is published as `@ek-aiot/2d-editor-agent`. It owns the Agent state machine, durable event projection, recovery behavior, risk policy, proposal validation, execution coordination and framework-neutral tool port contracts.
- The Agent protocol remains a pure Schema and transport contract package. Canvas core remains independent of Agent code.
- Vue and React each provide a tool port adapter, reactive subscription adapter and UI. Existing Vue public behavior must remain compatible after extraction.
- The shared client state uses a plain snapshot and subscription contract rather than Vue refs. Framework bindings adapt that contract to Vue and React.
- The shared tool executor depends on an `EditorToolPort` rather than a Pinia store type. The port exposes current document/revision/session state, targeted document commands, history batch behavior, document commit, and Agent highlighting.
- React `EditorController` is extended only where the tool port requires missing targeted commands, batch history, rollback or resolved-history behavior. The Agent client does not access Konva instances directly.
- React shell exposes an optional Agent configuration containing stable `documentRef`, Agent transport, compatible server capabilities, document commit adapter and diagnostic callback. Missing or incompatible configuration leaves the Agent UI disabled without changing existing editor behavior.
- React Agent UI has functional parity with the Vue Agent workspace for conversation management, timeline content, raw reasoning, formatted replies, plans, tools, clarification, approval, stopping, retrying, errors and reconciliation. Visual implementation follows the React shell design rather than copying Vue markup.
- This milestone accepts and tests desktop right-workspace behavior. Mobile Agent overlays and narrow-screen acceptance are deferred.
- Both shells implement the complete Agent tool catalog version 3. They do not advertise framework-specific subsets under the same catalog version.
- Tool catalog version 3 includes current bounded workspace, node, selection, material, canvas and history reads plus current node creation, pipe creation, targeted mutation, arrangement, deletion, canvas setting and history operations.
- Topological connections, routing, runtime data configuration, data binding and visual understanding are not silently exposed through version 3.
- A Demo Document Session implements the existing document commit adapter contract without creating a backend document service. It stores `documentRef`, document, revision, successful commit result and `toolCallId` deduplication records in `sessionStorage`.
- A new demonstration session receives a cryptographically random `documentRef`. Refreshing the same tab restores it. Signing out destroys it. The adapter supports one active browser tab and does not promise concurrent write coordination.
- A write tool is successful only after the Demo Document Session has accepted the expected revision, stored the resulting document, recorded the idempotency key and returned `commitId` plus the next revision.
- A repeated `toolCallId` returns its recorded result without applying the canvas command again. A revision mismatch rejects the commit and lets the Agent client enter the existing interruption or reconciliation path.
- The existing identity service owns login, logout and user information. It uses a same-origin Secure, HttpOnly, SameSite Cookie and returns `401` for an invalid session.
- A successful user-information response continues to return stable `userId` JSON and additionally returns the same ID in `X-Authenticated-User-Id` for Nginx authentication subrequests.
- Nginx authenticates all Agent command, capability and SSE endpoints before proxying. It discards any browser-provided internal identity header and sets the trusted Agent principal from the authentication subrequest result.
- Agent Server is reachable only on the Compose network. It receives authenticated identity through a request adapter outside the Agent protocol.
- Agent Server stores ownership linking each demonstration `documentRef` to one Agent principal. The first authorized command claims an unowned reference; later commands and event subscriptions from a different principal are forbidden without revealing whether the reference exists.
- The authorization context is passed into application operations; it is not stored in `EditorDocument`, included in model context or accepted from Agent command payloads.
- Signing out first requests stop for an active Agent turn, disposes the Agent client and SSE subscription, clears the Demo Document Session, then calls the host logout endpoint and navigates to sign-in.
- If the stop request cannot complete, loss of the active write lease prevents later client-side canvas effects. New commands and subscriptions fail after the host session is invalid.
- SSE connections are periodically re-established, with a target maximum connection age of 15 minutes, so that authentication is rechecked. Nginx disables proxy buffering and uses timeouts longer than the Agent turn budget.
- The demonstration uses the existing HTTP command and SSE event transport. Cursor replay, active content snapshots, deltas and caught-up signaling remain unchanged.
- The Agent Server continues to use Node.js 22, Fastify, PostgreSQL, Kysely, pg-boss and the existing native-fetch DeepSeek adapter.
- The demonstration enables one DeepSeek model configuration and does not expose model selection in the browser. The API key and base URL exist only in server-side secret configuration.
- The Docker Compose deployment contains the host web/Nginx image, one Agent Server instance and one PostgreSQL instance with a named persistent volume. An existing external identity service remains outside this Compose project.
- The Agent Server instance runs HTTP API and pg-boss worker together for this milestone. Kubernetes, separate worker processes and horizontal scaling are deferred.
- The deployment is sized for ten concurrently connected users and at most three concurrently running Agent turns. Extra runnable turns remain queued rather than starting additional model calls.
- Terminated demonstration Agent conversations, events, receipts, proposals, leases, model context and completed jobs are eligible for deletion 24 hours after their terminal timestamp. Active or waiting turns are never deleted by retention cleanup.
- Cleanup is restart-safe and idempotent. It runs from a persistent scheduled job or equivalent server-owned scheduler and reports deleted counts without logging message content.
- Agent Server provides liveness and readiness endpoints. Readiness verifies that the process has completed migrations and can reach PostgreSQL; model provider availability is tested separately and does not make ordinary readiness depend on an external model request.
- Agent Server emits structured operational logs for request correlation, principal-safe document identity, turn state, queue outcomes, provider latency and cleanup results. Raw prompts, API keys, Cookie values and raw reasoning are not written to ordinary logs.
- The demonstration domain uses HTTPS with the supplied certificate. Secure Cookies are never weakened for an HTTP-only deployment.
- The 2D Editor release workflow runs existing quality gates, validates consumer artifacts, publishes all synchronized public npm packages, builds the Agent Server image and publishes it to the repository owner's private GHCR namespace.
- GitHub Actions publishes GHCR with repository-scoped `GITHUB_TOKEN` package permission. The demonstration host uses a minimum-read deployment credential to pull the private image.
- The Agent image includes immutable version and source metadata. Host Compose references both the synchronized version tag and resolved image digest.
- The 2D Editor repository stores npm publishing credentials only in GitHub Actions secrets. The host repository stores only deployment secrets in GitHub Actions or server secret configuration. Neither repository commits npm tokens, GHCR credentials, model keys or authentication Cookies.
- A Git tag initiates artifact publication. Changes merged to `main` run CI but do not publish or deploy.
- Host deployment is a manually triggered workflow that selects an artifact version, builds the host image, validates configuration, updates the Compose deployment and verifies health before reporting success.
- The host repository owns the final deployment rollback procedure. Rollback selects the previous host image and previous compatible Agent image/npm build rather than rebuilding source on the server.

## Testing Decisions

- Tests assert externally visible contracts and state transitions. They do not assert private hook layout, internal reducer branches, generated CSS class names, SQL statement shape or implementation-specific component trees.
- The primary acceptance seam is the independent host in a real browser. It runs through Nginx, an authentication fixture with the production response contract, the real Agent Server, PostgreSQL and the real React editor. CI uses a deterministic fake model so results are stable and free from provider cost.
- Browser acceptance covers sign-in protection, editor layout, manual drag/drop and editing, Agent workspace enablement, a multi-step canvas modification, visible execution trace, a confirmation-gated delete, stopping a running turn, refresh recovery and logout destruction.
- Browser acceptance verifies that a second authenticated user cannot read or command the first user's `documentRef`.
- Browser acceptance checks rendered canvas pixels or equivalent visible stage evidence after manual and Agent edits, rather than relying only on DOM text around the canvas.
- The Agent client core seam uses a fake Agent transport with real protocol items and a real tool port adapter. It covers capability negotiation, cursor recovery, conversation lifecycle, turn lifecycle, steering, stopping, approval, clarification, write lease behavior, stale revision interruption, idempotent receipts, partial completion, reconciliation and disposal.
- Existing Agent runtime tests are migrated or adapted to the shared client core rather than copied into both shell packages.
- The React shell seam injects a controlled Agent client and validates capability gating, timeline rendering, user action dispatch, Agent highlighting and lifecycle cleanup. It does not repeat every client core state-machine case.
- Vue shell integration retains focused tests proving that shared client extraction preserves enablement, revision notification, tool execution and disposal behavior.
- The tool catalog contract seam runs the same parameterized version 3 cases against Vue and React tool ports. It verifies tool names, read/write classification, bounded projections, stable target rules, clarification, expected revisions, command effects, batch history and unknown-tool rejection.
- Demo Document Session tests use a controllable storage implementation and real document commands. They cover stable same-tab restoration, revision increments, idempotent `toolCallId`, rejected stale commits and sign-out destruction.
- Agent Server HTTP tests exercise real command and SSE endpoints, including authorization failures, owner claiming, cross-user denial, cursor replay, active content snapshot, delta continuation, caught-up signaling and forced reconnection.
- Agent Server database tests use Testcontainers PostgreSQL and pg-boss. They cover ownership persistence, idempotency, write lease competition, restart recovery, three concurrent active turns, queued excess work and retention cleanup.
- Retention tests inject time, create terminal and non-terminal records around the 24-hour boundary, and verify that cleanup removes complete aggregates without deleting active dependencies.
- Health tests distinguish process liveness from database-backed readiness and verify graceful shutdown behavior.
- Release tests run `pnpm pack` for each publishable package and install the tarballs into disposable Vue and React consumers. They verify exact synchronized versions, ESM imports, declaration resolution, CSS subpath exports, peer boundaries and absence of unresolved workspace dependencies.
- The React consumer smoke uses React 19, ReactDOM 19 and Konva 10. The Vue consumer smoke uses the declared Vue, Pinia and Konva peer ranges.
- OCI tests build the production Agent image, start it with a temporary PostgreSQL container, wait for readiness, negotiate capabilities, execute an HTTP/SSE fake-model turn and inspect immutable image metadata.
- The normal CI suite never calls DeepSeek. A separate opt-in smoke test uses the configured real credential, verifies streaming reasoning and a bounded tool loop, and can be run immediately before a demonstration.
- Existing protocol schema tests remain the single source for parsing and version constants; shell and server tests consume valid protocol fixtures rather than duplicating schema assertions.
- Existing React controller, Vue Agent workspace, Agent runtime, tool executor, Fastify HTTP/SSE and PostgreSQL/Testcontainers suites are the prior art for the new tests.
- All repository quality gates remain required: formatting, linting, type checking, package builds, workspace tests and database-backed Agent tests.

## Out of Scope

- Anonymous public access.
- Multi-tenant organizations, tenant administration or tenant-scoped billing.
- A production Host Document Service or any backend persistence of `EditorDocument`.
- Cross-device, cross-browser or multi-tab canvas recovery.
- Collaborative editing or concurrent human writes to one demonstration document.
- Permanent Agent history linked to a permanent canvas document.
- Mobile Agent UI, mobile navigation and narrow-screen acceptance.
- SSR rendering of the editor route.
- Kubernetes, multiple Agent Server replicas, separately scaled API/worker processes, managed queues or multi-region failover.
- PostgreSQL high availability, backups or long-term archival for demonstration data.
- Additional model providers, browser model selection, model fallback or model routing.
- Direct browser access to DeepSeek or exposure of model credentials.
- Image input, canvas screenshot understanding, visual model verification or multimodal reasoning.
- Topological connections, automatic routing, connection promotion, device data binding, runtime rules or runtime datasets as Agent tools.
- A framework-specific React tool catalog subset.
- A new generic host BFF; the existing identity service and Nginx authentication subrequest are used.
- Git-based package installation.
- Automatic deployment from every `main` branch commit.
- Full production observability, on-call policy, disaster recovery, compliance review or formal SLA.

## Further Notes

- The Demo Document Session is an explicit temporary adapter, not a weakened definition of Host Document Service or Document Commit. A future persistent product replaces the adapter while retaining `documentRef`, expected revision, `toolCallId`, `commitId` and reconciliation semantics.
- Agent Server authorization must be added outside the shared Agent protocol. Browser-supplied identity is never trusted, even for an internal demonstration.
- The existing service data model is keyed primarily by `documentRef`; implementation must add Agent principal ownership and apply it consistently to commands, event subscriptions, cleanup and recovery queries.
- The current React controller lacks some targeted commands and batch/history capabilities required by the existing Vue tool executor. The shared tool port should expose those domain capabilities rather than emulate them through selection-dependent UI actions.
- The current repository has no Dockerfile, Compose deployment, image publication workflow, release workflow, retention job or health endpoints. These are implementation work, not assumed existing facilities.
- The new host repository does not yet exist. Its creation, Ant Design Pro scaffold, identity integration and deployment pipeline belong to the same overall effort but remain owned by the host repository.
- The release and host deployment must preserve protocol/tool-catalog compatibility across npm and OCI artifacts. A host release must never combine independently chosen, unverified versions.
- The accepted demonstration script is: sign in; perform manual drag/drop and property editing; ask the Agent to create and style multiple devices and connect them with a visual pipe; inspect reasoning, plan and tools; trigger confirmation with bulk deletion; stop a running turn; refresh and recover; sign out and verify destruction.
- After this spec, use `/to-tickets` to split work into blocker-aware tracer bullets. At minimum, tickets should separate shared Agent client extraction, React tool-port parity, React Agent UI, Demo Document Session, server authorization/retention/concurrency, release artifacts, host scaffold/integration and end-to-end deployment acceptance.
