# 拓扑管道连接

Status: ready-for-agent

## Problem Statement

用户希望通过直接操作或对话式 Agent 在设备之间绘制工艺管道，但当前管道只是由世界坐标点组成的视觉折线。设备和物料没有连接端口，文档不保存设备之间的拓扑连接，Agent 只能查询节点边界后猜测起终点与完整路径；Agent 创建管道时也没有自动路由、避障、端口吸附或绘制后视觉核验。因此，管道可能接错设备位置、选错入口或出口、穿过设备，且设备移动后不会跟随，画面上的相接也无法证明真实连接关系。

## Solution

建立一个先于 Agent 的连接端口与拓扑连接系统。可连接物料显式定义带语义和几何信息的连接端口，设备实例在创建时把端口快照进文档；拓扑连接独立保存两个端口之间的连接事实，连接路径作为一对一、可重新生成的视觉投影。编辑器负责兼容性校验、端口占用、自动路由、避障、重连和文档完整性，用户先通过直接操作获得完整可用的连接体验，之后 Agent 再通过端口 ID 和专用领域工具表达连接意图，而不再生成完整坐标点数组。

现有管道继续作为视觉连接存在并保持兼容。视觉连接只能通过明确解析两端端口的显式连接升级变成拓扑连接，系统不得依据坐标接近、图片外观或模型猜测自动生成拓扑事实。

## User Stories

1. As a 物料提供方, I want to define stable connection ports on a material, so that every instance exposes the same intended connection points.
2. As a 物料提供方, I want each connection port to have a stable ID, name, and description, so that users and Agents can refer to it unambiguously.
3. As a 物料提供方, I want to classify a connection port as inlet, outlet, or bidirectional, so that design direction can be validated.
4. As a 物料提供方, I want to assign a structured connection category and optional medium to a port, so that incompatible connections can be rejected deterministically.
5. As a 物料提供方, I want to define an exact normalized local position and outward direction for a port, so that it remains correct when an instance is resized, mirrored, or rotated.
6. As a 文档作者, I want an instance to snapshot its effective port definitions when created, so that later material catalog changes do not silently alter an existing document.
7. As a 文档作者, I want material port changes to require an explicit migration for existing instances, so that saved topology remains stable.
8. As a 文档作者, I want materials without explicit ports to remain non-connectable, so that the editor never turns guessed geometry into topology.
9. As a 文档作者, I want visual pipes and topological connections to coexist, so that I can keep sketches and annotations alongside real connectivity.
10. As a 文档作者, I want the visual-pipe and topology-connection creation modes to be clearly distinct, so that I know whether I am creating appearance or a connection fact.
11. As a 文档作者, I want ports to appear while connecting, reconnecting, selecting relevant objects, or resolving an Agent clarification, so that the canvas remains quiet at other times.
12. As a 文档作者, I want visible ports to show their name, role, compatibility, and occupancy state, so that I can choose correctly.
13. As a 文档作者, I want to start a topology connection from an available port and finish it only on a compatible available port, so that invalid topology cannot be committed.
14. As a 文档作者, I want each port to participate in at most one topology connection, so that a branch cannot be hidden inside a shared endpoint.
15. As a 文档作者, I want branches and merges to use explicit fittings such as tees or manifolds, so that branching is visible and queryable.
16. As a 文档作者, I want a topology connection to relate exactly two ports, so that connection validation remains deterministic.
17. As a 文档作者, I want design direction to follow port roles while runtime flow direction remains separately reversible, so that changing operating conditions do not rewrite topology.
18. As a 文档作者, I want an incompatible or occupied endpoint to reject a create operation without changing the document, so that existing connections remain intact.
19. As a 文档作者, I want a failed connection attempt to explain the incompatibility or occupancy conflict, so that I can correct it.
20. As a 文档作者, I want a topology connection and its visible connection route to be stored as distinct but one-to-one entities, so that route regeneration never changes the connection fact.
21. As a 文档作者, I want a topology connection to be created only when a valid connection route can also be generated, so that invisible connections cannot enter the document.
22. As a 文档作者, I want connection routes to use orthogonal routing by default, so that process diagrams remain readable.
23. As a 文档作者, I want to switch an individual connection route to free routing explicitly, so that unusual layouts remain expressible.
24. As a 文档作者, I want the lead segment to leave each port along its transformed outward direction, so that a route does not cut through its own device.
25. As a 文档作者, I want arbitrarily rotated devices to retain their true port direction while the middle of an orthogonal route stays aligned to world axes, so that rotation does not corrupt connection geometry.
26. As a 文档作者, I want devices and fittings plus a safety clearance to be hard routing obstacles, so that connection routes do not cross them.
27. As a 文档作者, I want other connection routes to be soft obstacles, so that the router minimizes crossings without making dense diagrams impossible.
28. As a 文档作者, I want unavoidable route crossings to render a bridge or gap, so that an intersection is not mistaken for a branch.
29. As a 文档作者, I want route crossings to remain topologically disconnected, so that visual intersection never creates a connection fact.
30. As a 文档作者, I want to place explicit routing waypoints, so that I can express requirements such as routing above a machine.
31. As a 文档作者, I want the router to preserve valid user waypoints while regenerating ordinary bends, so that automatic maintenance respects my intent.
32. As a 文档作者, I want moving, resizing, mirroring, or rotating an endpoint object to update its port pose and affected routes, so that the visual projection continues to match topology.
33. As a 文档作者, I want object changes and all affected route changes to commit atomically, so that a failed reroute cannot leave a partially invalid document.
34. As a 文档作者, I want an object transformation to roll back with a structured explanation when any affected connection has no route, so that I can choose a different layout.
35. As a 文档作者, I want dragging a connection endpoint onto a compatible available port to reconnect and reroute atomically, so that rewiring feels like direct manipulation.
36. As a 文档作者, I want an endpoint dropped on empty space, an incompatible port, or an occupied port to return to its original port, so that dangling connections cannot be committed.
37. As a 文档作者, I want deleting a connection route to delete the corresponding topology connection, so that no invisible relationship remains.
38. As a 文档作者, I want a dedicated reroute action to replace only the connection route, so that rerouting cannot disconnect equipment.
39. As a 文档作者, I want deleting a device or fitting to cascade to its topology connections and connection routes, so that no references to missing ports remain.
40. As a 文档作者, I want cascading effects to be included in the operation impact and confirmation policy, so that large deletes are transparent.
41. As a 文档作者, I want undo and redo to restore endpoint objects, topology connections, routes, and port occupancy together, so that history never reconstructs an invalid intermediate state.
42. As a 文档作者, I want copying a selected subgraph to copy only connections whose two endpoints are selected, so that a duplicate does not reconnect to objects outside the selection.
43. As a 文档作者, I want copied instances, ports, connections, and routes to receive new stable IDs, so that the original and duplicate remain independent.
44. As a 文档作者, I want to explicitly promote a visual pipe after selecting or confirming both endpoint ports, so that useful existing drawings can become topology without guessing.
45. As a 文档作者, I want a connection promotion to create the topology and route and remove the old visual pipe as one atomic operation, so that failure preserves the original pipe.
46. As a 文档作者, I want legacy documents to load without automatic topology inference, so that opening an old document cannot change its meaning.
47. As a 文档作者, I want documents containing port snapshots, topology connections, and connection routes to round-trip through export and import, so that saved connectivity is durable.
48. As a 文档作者, I want malformed or dangling topology in imported JSON to be rejected with actionable validation errors, so that invalid documents do not reach the editor.
49. As an Agent user, I want the Agent to query a device's port names, roles, categories, media, geometry, and occupancy, so that it can reason about real connection choices.
50. As an Agent user, I want the Agent to query existing topology connections independently from visual pipes, so that it can answer connectivity questions accurately.
51. As an Agent user, I want the Agent to create topology by naming resolved object and port IDs instead of complete path coordinates, so that routing accuracy is owned by the editor.
52. As an Agent user, I want the Agent to optionally specify route mode and ordered waypoints, so that it can preserve intent without micromanaging bends.
53. As an Agent user, I want the Agent to connect automatically when exactly one compatible free port pair exists, so that simple requests remain efficient.
54. As an Agent user, I want multiple reasonable port pairs to be highlighted and numbered for clarification, so that scoring cannot silently choose a topology fact for me.
55. As an Agent user, I want incompatible, occupied, stale, or unroutable Agent operations to fail without persistent effects and return structured reasons, so that the Agent can replan safely.
56. As an Agent user, I want the Agent to promote a visual connection only after resolving both ports, so that spatial proximity is never treated as authorization.
57. As an Agent user, I want the Agent to insert a fitting when a branch request has exactly one compatible fitting solution, so that explicit topology does not add unnecessary manual work.
58. As an Agent user, I want multiple reasonable fitting solutions to require clarification, so that the Agent cannot choose a process component based only on geometry.
59. As an Agent user, I want fitting creation and all connections in one branch operation to validate and commit atomically, so that a single domain operation cannot leave half a branch.
60. As an Agent user, I want other successful operations in the same execution batch to remain when a later operation fails, so that compound topology integrity does not overturn the existing partial-completion model.
61. As an Agent user, I want topology operations to use document revision, execution batch, write lease, receipt, and document commit semantics, so that they have the same reliability guarantees as existing persistent tools.
62. As an Agent user, I want existing `pipes.create` behavior to remain available for visual pipes, so that topology support does not break visual drawing requests.
63. As a process-diagram user, I want the first delivered connection category to be process piping, so that the project solves the current need before expanding into electrical or data diagrams.
64. As a future integrator, I want the port and topology model to retain structured connection categories, so that electrical and data renderers can be added without replacing the document model.

## Implementation Decisions

### 1. Delivery sequence

The work is delivered in three blocking phases. Phase 1 adds connection-port definitions, instance snapshots, transforms, contextual visualization, and document validation. Phase 2 adds topology storage, connection routes, compatibility, routing, manual interaction, history, copy/delete behavior, and visual-pipe promotion. Phase 3 exposes the stable domain capabilities to the Agent. Agent-specific changes must not begin by duplicating unfinished port or routing logic.

Phase 1 exits only when document v2 can parse and export port snapshots, material placement snapshots ports through the public HeadlessEditor flow, world port poses are available through a pure public projector, and contextual port overlays consume those same snapshots. Phase 2 starts from those exports and exits only when every manual topology workflow and document invariant passes through public commands plus the route engine. Phase 3 starts from the Phase 2 commands and errors without stubs; it exits when protocol, executor, clarification, runtime, and provider-projection tests pass without model-supplied topology geometry.

### 2. Existing visual pipes remain unchanged

The current `pipe_path` node and `pipes.create(points)` tool continue to represent visual connections defined by ordered world-coordinate points. A visual pipe has no endpoint references, does not follow equipment, and cannot become topology merely because its endpoints overlap a device.

### 3. Material port definitions

A material may declare an optional `connectionPorts` collection. Each port definition has a stable material-local `id`, user-facing `name` and optional `description`, an `inlet`/`outlet`/`bidirectional` role, a string connection category, an optional string medium, a normalized local position with finite `x` and `y` in the inclusive 0..1 range, and a finite non-zero local outward vector. The codec canonicalizes outward vectors to unit length. Port IDs are non-empty and unique within the material contract and cannot be derived from array position or display name.

### 4. Instance port snapshots

Creating an instance of a connectable material copies the effective definitions into the node's optional serializable `connectionPorts` collection. The snapshot, not the current session material catalog, is authoritative for document topology and import compatibility checks. Updating a material catalog does not mutate existing instances; applying newer port definitions is an explicit migration outside ordinary material synchronization. Instances without a non-empty port snapshot are not topologically connectable.

### 5. Port world geometry

The editor derives a port's world position and outward direction from its normalized local geometry and the instance's position, size, scale, mirroring, and rotation. The transform is implemented as pure geometry usable by headless commands and canvas rendering; it must not depend on Konva state or DOM measurements.

### 6. Port identity, role, and capacity

A topology endpoint is addressed by both node ID and port ID. Each port participates in at most one topology connection. A source port may be `outlet` or `bidirectional`, and a target port may be `inlet` or `bidirectional`; every other ordered role pair is invalid. Runtime flow direction is separate from this design direction and may reverse without rewriting endpoints.

### 7. Structured compatibility

Endpoint validation is ordered and deterministic: both node/port references must exist, both ports must be unoccupied, and their roles must permit the requested design direction. Connection categories must match exactly. If both ports declare a medium, the values must match; an omitted medium is category-level generic and can connect to a specific medium, while conversion between two different explicit media requires a fitting with separately compatible ports. Names and descriptions help humans and the Agent rank or explain candidates but never override these checks. A create or reconnect request that fails any check returns its specific structured error and makes no document or history change.

### 8. Document topology entities

Document v2 adds a required top-level `topologicalConnections` collection, empty when no topology exists, separate from canvas nodes. A topology connection has a stable `id`, ordered `source` and `target` endpoint references containing `nodeId` and `portId`, and a `routeNodeId` that references its one connection-route node. IDs are non-empty and unique within their collections. Connections always contain exactly two endpoints; branched hyperedges and implicit shared endpoints are prohibited.

### 9. Connection-route nodes

A connection route is a serializable node with node type `connection_route` and geometry kind `connection_route`, both distinct from `pipe_path`; it is rendered by a dedicated non-material renderer. Its route geometry stores `connectionId`, `orthogonal` or `free` mode, ordered finite world-coordinate user waypoints, canonical node-local path points, safety clearance, and endpoint lead length; node visual position and bounds are derived from the router's world points through one shared projector. The connection references the route node and the route references the connection; the schema and codec reject missing, duplicate, or mismatched one-to-one references. Automatically generated bends are derived data and may be replaced, while user waypoints and route options are persistent constraints.

### 10. Schema evolution and import

The editor document schema version increments from 1 to 2. The parser accepts v1 input and migrates it to v2 with no instance port snapshots and an empty `topologicalConnections` collection, preserving every existing visual pipe; exports always emit canonical v2. V2 import validation uses only persisted instance snapshots, not the session material catalog, and rejects connections that reference missing nodes or ports, multiple connections that occupy one port, invalid design direction, incompatible category or medium, routes without matching connections, and connections without matching routes. Export followed by parse must preserve canonical topology and route state.

### 11. Explicit fittings and branches

Branches and merges are represented by connectable fitting materials with explicit ports. A topology connection never contains more than two endpoints, and route intersections never imply a fitting. A compound branch command may create one fitting instance and all requested connections as a single domain operation, but only after validating all material, endpoint, compatibility, placement, and routing inputs.

### 12. Route engine boundary

Routing is a deterministic, headless, pure module exposed as one public `ConnectionRouter` contract. It receives endpoint world poses, ordered user waypoints, route mode, hard obstacles with stable object IDs, soft routes with stable connection IDs, and routing options; it returns either canonical projected world points plus length, bend, and crossing diagnostics, or `route_not_found` with blocking object and waypoint IDs. Non-finite input, a zero outward vector, a waypoint inside a hard obstacle, or invalid routing options return `invalid_route_input`. Callers must not depend on the internal search algorithm, graph representation, or tie-breaking implementation beyond deterministic output for identical inputs.

The first-version defaults are 8 world units of safety clearance and 16 world units of endpoint lead length, and these effective values are persisted on the connection route. Adjacent duplicate points and unpinned collinear automatic bends are removed from canonical output; endpoints and waypoints are never removed. Geometry comparisons use a shared epsilon of 0.001 world units.

### 13. Orthogonal and free route modes

Orthogonal mode is the default. Its first and last lead segments have the persisted lead length and follow the transformed port outward vectors; the middle body is world-axis orthogonal, allowing transition bends when a port is arbitrarily rotated. Free mode is an explicit per-connection choice; it still fixes the endpoints and lead segments, visits ordered waypoints, and may add arbitrary-angle detours around hard obstacles. Switching modes reroutes while preserving waypoints that remain valid.

### 14. Obstacles and crossings

Visible endpoint devices and explicit fittings, expanded by the route's safety clearance, are hard obstacles. The prescribed lead segment may leave its own endpoint object's expanded boundary, but every later segment must remain outside every hard-obstacle interior; touching the expanded boundary within the shared epsilon is valid. Candidates that enter a hard-obstacle interior are infeasible and excluded before scoring. Among feasible routes, the router minimizes soft-route crossings, then total world length, then automatic bend count, and finally applies stable ID and coordinate ordering for deterministic ties.

### 15. Crossing presentation

When two connection routes cross without a fitting, the renderer produces a bridge or gap as derived visual output. This presentation is not serialized as a topology entity and never changes endpoint relationships. Rerouting recomputes crossing diagnostics and the derived presentation.

### 16. Waypoints and manual route editing

User-authored waypoints are ordered hard constraints for route generation. A valid waypoint is finite and does not lie inside an expanded hard-obstacle interior. Dragging or inserting a persistent interior route control creates or updates a waypoint; ordinary router bends are not promoted to waypoints unless the user explicitly manipulates them. Rerouting preserves valid waypoints and includes the conflicting waypoint ID in `invalid_route_input` or `route_not_found` details when no legal route exists.

### 17. Atomic connection creation and promotion

Creating a topology connection validates both endpoints, compatibility, occupancy, and a valid route before one history command writes the connection and route together. Promoting a visual pipe additionally requires an explicitly resolved endpoint pair; success atomically creates the topology and route and removes the visual pipe, while failure preserves the original pipe unchanged. Endpoint proximity may order candidates for presentation but cannot resolve them.

### 18. Reconnect behavior

Dragging a connection endpoint starts a preview-only reconnect. Dropping on an available compatible port validates and atomically replaces the endpoint plus route; dropping elsewhere restores the original endpoint and route without revision or history change. Reconnect never produces a dangling state and never implicitly disconnects another connection.

### 19. Object transformation behavior

Moving, resizing, mirroring, or rotating an object recomputes its port poses and all incident routes. Valid user waypoints and unaffected route portions are retained when possible, but persisted output is judged only by the resulting valid route. The object transformation and every affected route change form one atomic history command; if any route has no solution, all previews are discarded and the committed document remains unchanged.

### 20. Delete, reroute, copy, and history

Deleting a connection-route node is interpreted as disconnecting and removes the matching topology connection in the same command; direct deletion of only one side of the pair is not a public operation. A dedicated reroute operation replaces only projected route geometry. Deleting an endpoint object cascades to every incident topology connection and route, and command output reports removed node, connection, and route IDs so affected-count and risk policy include every persistent entity. Copy and paste duplicate a connection only when both endpoint objects are in the copied selection; one ID-remapping table rewrites new node IDs, endpoint node references, connection IDs, route-node IDs, and route back-references, while persisted waypoint IDs and coordinates are copied within the new route. Undo, redo, batch undo, revision, no-op, and selection behavior use existing command-history semantics.

### 21. Canvas interaction

The editor keeps visual-pipe drawing and topology-connection creation as separate explicit modes. The stage public options gain `onTopologyConnectionCreateCommit`, `onTopologyReconnectCommit`, `onConnectionRouteWaypointsCommit`, and `onConnectionRerouteRequest` callbacks; payloads contain stable node/port or connection IDs, route mode, and user waypoints, never generated route points. During connection creation, reconnect, relevant selection, or Agent target clarification, port overlays expose name, role, occupancy, and compatibility; otherwise they remain hidden. Invalid targets are visibly unavailable, route previews are disposable, and cancellation or callback failure clears all overlays and geometry previews before returning to the prior stable state.

### 22. Primary domain APIs

Headless editor commands are the single mutation boundary. The editor-core public surface exports `createTopologyConnectionCommand`, `createPromoteVisualConnectionCommand`, `createReconnectTopologyConnectionCommand`, `createRerouteConnectionCommand`, and `createTopologyBranchCommand`; existing object-transform, delete, and copy/paste commands become topology-aware rather than gaining parallel store-only implementations. UI stores and stage callbacks translate user interaction into these commands and do not implement a second compatibility or routing model.

The factories accept serializable intent objects and return branded commands executable through the existing HeadlessEditor `execute` method. Successful outputs report created, updated, and removed node/connection/route IDs plus selection hints where relevant. The existing failed command result gains an optional serializable domain error with `code`, `message`, and structured `details`; its existing generic failure reason remains backward compatible. Topology commands use these domain codes: `endpoint_not_found`, `port_occupied`, `invalid_port_direction`, `incompatible_connection_category`, `incompatible_medium`, `invalid_route_input`, `route_not_found`, `connection_not_found`, `route_not_found_for_connection`, and `invalid_topology_document`. A failed topology command never changes revision, history, selection, clipboard, or notifications.

### 23. Agent observation capabilities

Agent observation can retrieve port snapshots with stable node and port IDs, names, descriptions, roles, categories, media, world poses, occupancy, and the current document revision. It can also query topology connections independently from visual pipes and inspect connection-route mode and waypoints when needed. Field projection, pagination, spatial queries, stable target resolution, and stale-revision behavior continue to follow the existing bounded-context rules.

### 24. Agent write capabilities

The Agent tool catalog gains `connections.create`, `connections.promote`, `connections.reconnect`, `connections.reroute`, and `connections.create_branch`. All persistent tools require `expectedRevision`; server-side execution supplies the write-lease fencing token as it does for existing tools. Endpoint arguments contain explicit `nodeId` and `portId`; route configuration contains only optional `routeMode` and ordered waypoints, while the editor supplies persisted clearance and lead-length defaults. `connections.promote` additionally requires a resolved visual-pipe node ID; `connections.reconnect` requires a resolved connection ID, the `source` or `target` endpoint selector, and the replacement endpoint; `connections.reroute` requires a resolved connection ID.

`connections.create_branch` requires one fitting material type, a world placement, the fitting's material-local port IDs, every resolved external endpoint, and the set of two-ended connections to create. Its successful result reports the fitting node ID and all connection and route-node IDs. Other successful topology results report current and previous document revision plus affected node, connection, and route IDs. The model never supplies generated bends or a complete point list for topology. Persistent tools reuse execution batches, write leases, fencing, receipts, document commit, risk policy, and stable-target requirements.

### 25. Agent clarification and failure behavior

Device targets are first resolved through read-only observation. When exactly one compatible unoccupied endpoint pair remains, observation returns its stable node and port IDs and the Agent may use those explicit IDs in the write call; write tools never resolve a fuzzy device target or choose a port. Multiple reasonable endpoint pairs or fitting choices trigger the existing clarification lifecycle with temporary port highlights and numbers; ranking may order candidates but cannot authorize a choice.

Clarification candidates retain the existing opaque `candidateId` and stable node `targetId`, and add `portId`, label, role, category, optional medium, occupancy, and world position. The result carries the document revision, and the existing clarification-resolution command selects one candidate for the original tool call. A revision change expires the candidate set and requires re-observation. Occupied, incompatible, stale, missing, or unroutable write requests fail with structured codes, relevant IDs, and candidate, waypoint, or obstacle details without changing the document.

### 26. Compound operations and partial completion

A compound branch operation validates and commits its fitting and all requested connections atomically because they form one topology change. This does not make an Agent execution batch transactional: earlier successful operations in the same batch remain committed if a later operation fails, and the batch can still become Partially Completed and use existing batch undo rules.

### 27. Protocol and tool-catalog evolution

Native JSON Schema remains the sole protocol source of truth. Adding the five topology tools increments the Agent tool-catalog version from 3 to 4 while protocol version 1 remains unchanged because the transport envelope does not change. The existing node detail projection adds `connectionPorts`; new `connections.find` and `connections.get` read tools expose connection endpoints and route references with field projection and pagination. Provider projections expose meaningful domain descriptions and argument semantics instead of generic tool-name descriptions, while server-owned fencing values remain hidden from the model as they are today.

### 28. First enabled connection category

The port and topology schema supports structured categories from the beginning, but the first implementation enables only process piping. Unsupported categories remain non-creatable until they have explicit compatibility, routing presentation, and interaction rules. Existing runtime flow animation may visually represent current flow, but this work does not merge runtime flow direction with topology design direction.

## Testing Decisions

- Tests assert externally observable behavior rather than private data structures or a chosen routing algorithm. A good test starts from a public document, material, command, stage gesture, or Agent tool call and asserts the exported document, route result, revision/history effect, callback, or structured error.
- The primary acceptance seam is the public HeadlessEditor facade. End-to-end domain tests parse or construct a document, provide materials, execute commands, and assert canonical snapshots and exports, including undo, redo, batch undo, no-op behavior, selection hints, revision changes, and notification counts.
- HeadlessEditor tests cover material-to-instance port snapshots; world port transforms under resize, mirror, and rotation; compatibility and occupancy; create, promote, reconnect, reroute, compound branch creation, cascade delete, topology-aware copy/paste, object-transform rollback, and import/export round trips.
- The route engine is the only new pure test seam. Table-driven tests cover deterministic output, arbitrary port directions, orthogonal and free modes, waypoint ordering, expanded hard obstacles, soft-route costs, crossing diagnostics, no-route results, duplicate or non-finite input rejection, and stable canonical point normalization. Tests assert route invariants, not internal graph nodes or search steps.
- Geometry property cases exercise that every returned segment is finite, ordered, honors endpoint poses and waypoints, avoids hard obstacles and is repeatable for identical input. Orthogonal-body cases assert axis alignment outside the endpoint transition segments.
- Canvas tests use the existing real Konva/createStage input harness for behavior that cannot be observed through HeadlessEditor: contextual port overlays, pointer hit testing, compatible-target feedback, connect and reconnect previews, invalid-drop restoration, cancellation, re-entrant callbacks, and preview cleanup on exceptions.
- Canvas tests stop at emitted domain intents and committed render synchronization. They do not duplicate compatibility, route validity, history, or cascade assertions already covered through HeadlessEditor.
- Native protocol tests validate topology tool names, arguments, required resolved IDs, optional route mode and waypoints, bounds, additional-property rejection, result error codes, affected-target semantics, and the incremented tool-catalog version.
- Editor Tool Executor tests exercise topology tools against the real editor store boundary, including revision conflict, missing execution batch, unique endpoint resolution, clarification candidates, successful batch undo, no-effect failures, visual-pipe promotion, and atomic branch behavior.
- Agent runtime tests are limited to cross-operation behavior: Partially Completed batches preserve earlier committed operations, compound topology operations remain internally atomic, clarification resumes against the same revision, and stale clarification requires reconciliation.
- Model-adapter tests verify that only catalogued topology tools are projected to the provider, server-owned fencing arguments are omitted, and tool descriptions expose the intended endpoint-based contract. They do not test model quality.
- Existing pipe-command, HeadlessEditor session, document codec, createStage input-preview, pipe draft/edit preview, Agent protocol, Editor Tool Executor, and Agent runtime suites are the prior art for these tests.
- Shared deterministic acceptance fixtures are used across the relevant seams:
  - A right-facing pump outlet and left-facing tank inlet with no obstacle produces one connection and route, one document revision, one undo entry, occupied endpoints, and a route whose lead and body invariants pass.
  - The same endpoints with a rotated device and an intervening fitting prove transformed lead direction, expanded-obstacle avoidance, deterministic reroute, and unchanged topology IDs.
  - A target enclosed by hard obstacles produces `route_not_found`, identifies the blockers, and leaves document, revision, history, selection, clipboard, and notifications unchanged.
  - A pump, tee, and two tanks prove compound-branch atomicity; copying only pump/tee/tank A duplicates internal edges but creates no edge back to unselected tank B.
  - Two compatible port pairs prove that observation returns stable candidates, clarification preserves the document revision, and only the selected node/port pair reaches the write tool.
  - A v1 document containing visual pipes migrates to v2 with no port snapshots or topology and round-trips without changing those pipes.
- Playground smoke testing covers creating and selecting ports, drawing a topology connection, moving and rotating endpoint devices, reconnecting, adding a waypoint, forcing and recovering from a no-route preview, crossing presentation, deleting with cascades, undo/redo, copying a selected subgraph, and confirming that visual pipes remain independent.
- No Playwright suite is introduced solely for this feature. Browser automation can be added later as a repository-wide testing capability; until then, deterministic domain, router, Konva input, and bridge tests carry the automated behavior contract.

## Out of Scope

- Automatically inferring ports or topology from node bounds, endpoint proximity, SVG/image pixels, screenshots, names alone, or existing visual-pipe geometry.
- Agent vision, canvas screenshot understanding, visual-model routing verification, or adding a second model provider.
- Automatically changing existing instance port snapshots when the session material catalog changes.
- A full visual material-port authoring application or automatic migration of legacy instances; hosts may supply port definitions, and any migration must be explicit.
- Topology connections with more than two endpoints, ports with capacity greater than one, implicit branches, or line intersections that create connectivity.
- Persisted dangling, incompatible, occupied, route-less, or hard-obstacle-crossing topology states.
- Electrical cable and data-link creation, rendering, validation, or Agent tools in the first enabled category.
- New device binding, runtime dataset, runtime visual-rule, or flow-binding configuration. Runtime flow direction remains separate from design topology.
- Automatic movement of unrelated canvas objects to make room for a route.
- Arbitrary whole-document topology inference or bulk visual-pipe promotion.
- Replacing the existing partial-completion, execution-batch, write-lease, receipt, document-commit, risk-policy, or target-resolution architecture.
- Long-lived material-version registry infrastructure; the document remains authoritative through instance port snapshots.
- A new browser end-to-end testing framework as part of this feature.

## Further Notes

- ADR-0058 defines topology connections as independent from visual pipes and records the material-port snapshot model.
- ADR-0059 defines connection routes as regenerable topology projections and records the document-validity invariants.
- ADR-0060 requires port and topology capabilities to precede Agent tools and limits the first implementation to process piping.
- ADR-0057 remains valid: `pipes.create(points)` creates real visual pipes and does not acquire topology semantics.
- ADR-0002 remains valid: compound domain operations are internally atomic, while an Agent execution batch still preserves earlier successful operations after a later failure.
- ADR-0016 and ADR-0017 remain valid: topology is exposed through a curated domain tool catalog, and persistent writes require resolved stable targets and revision checks.
- Ticketing should preserve the three phase boundaries and declare blocking edges so no Agent ticket reimplements port geometry, compatibility, or routing before the corresponding domain capability exists.
