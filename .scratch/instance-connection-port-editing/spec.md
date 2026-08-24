# 实例连接端口编辑

Status: ready-for-agent

## Problem Statement

编辑器已经能够从物料定义向对象实例快照连接端口，并使用这些端口创建、重连和维护拓扑连接，但文档作者不能在编辑器中新增、移动、修改或删除实例端口。没有预置端口的自定义图形无法成为可连接对象，物料端口与实际图像不一致时也无法在当前文档中纠正；文档作者只能修改外部物料目录或放弃拓扑连接。

把实例端口编辑混入普通选择、对象变换或连接重连还会造成手势歧义。端口位置、向外方向、语义、稳定身份、占用状态和关联路线具有不同约束，若由 Vue、React、stage 或属性面板分别处理，容易产生不同的文档结果、无效拓扑或无法可靠撤销的修改。

## Solution

在主画布中增加绑定单个对象的显式端口编辑模式，而不是建设独立端点编辑器或物料创作应用。文档作者可以为当前文档内的有界视觉对象新增端口，在对象局部坐标中拖动位置和方向，并通过右侧属性区修改名称、描述、角色、连接类别与介质；所有修改只作用于实例快照，不反向改变物料目录。

共享 `editor-core` 通过可序列化领域命令统一维护端口身份、名称约束、文档历史、端口占用和关联路线。共享 stage 能力只负责模式、命中、草稿和预览，并向调用方提交稳定意图；Vue 与 React 壳层提供相同的入口、表单和受控目录适配，不重复实现领域规则。已连接端口的几何变化与关联路线原子提交，语义变化和删除则要求先显式断开。

## User Stories

1. As a 文档作者, I want to edit connection ports on the selected object in the main canvas, so that I can work against the object's actual document appearance and transform.
2. As a 文档作者, I want port editing to be an explicit mode, so that port gestures cannot be confused with ordinary selection, object transforms, pipe editing, or topology reconnecting.
3. As a 文档作者, I want to enter port editing from the selected object's property panel, so that the mode is discoverable and clearly scoped to one object.
4. As a 文档作者, I want to leave port editing with a Done command or Escape, so that I can return to ordinary canvas work predictably.
5. As a 文档作者, I want changing the selected object to end the current port-edit session, so that a draft cannot silently move between objects.
6. As a 文档作者, I want unfinished placement drafts discarded when I cancel or leave the mode, so that incomplete ports never enter the document.
7. As a 文档作者, I want already committed port edits to remain when I leave the mode, so that exiting does not behave like a hidden global cancel.
8. As a 文档作者, I want SVG material instances to support instance-port editing, so that catalog equipment can be corrected for the current document.
9. As a 文档作者, I want bounded basic shapes such as rectangles, circles, and polygons to support ports, so that custom diagram equipment can become a connectable object.
10. As a 文档作者, I want objects without material-defined ports to accept new instance ports, so that the material catalog is not the only source of connectability.
11. As a 文档作者, I want text, visual pipes, and connection routes excluded from port editing, so that annotations and route geometry cannot be mistaken for equipment.
12. As a 文档作者, I want port editing to require one eligible selected object, so that edits always have an unambiguous owner.
13. As a 文档作者, I want every port on the edited object visible as a stable-size canvas handle, so that zoom does not make handles unusably small or large.
14. As a 文档作者, I want the selected port to show its name and direction handle, so that I know exactly what I am editing.
15. As a 文档作者, I want unselected port names to appear only on hover, so that dense objects remain readable.
16. As a 文档作者, I want occupied ports to have a visible connection state, so that I understand which edits are restricted.
17. As a 文档作者, I want connected routes to remain visible but non-selectable in port-edit mode, so that I retain topology context without entering route editing accidentally.
18. As a 文档作者, I want to start one-time port placement from an Add command in the port property section, so that adding a port is deliberate.
19. As a 文档作者, I want to click inside the edited object's local bounds to place a port draft, so that the initial position matches the visible interface.
20. As a 文档作者, I want a newly placed port to receive an initial outward direction from its nearest object edge, so that most ports start with a useful route direction.
21. As a 文档作者, I want new ports to remain transient until required semantics are complete, so that partial definitions cannot make the document invalid.
22. As a 文档作者, I want a new port to receive a system-generated object-local stable ID, so that later renaming cannot break topology references.
23. As a 文档作者, I want the generated port ID to be immutable, so that an existing endpoint reference cannot be redirected by editing identity.
24. As a 文档作者, I want to edit a non-empty user-facing port name, so that people can identify the port without reading its ID.
25. As a 文档作者, I want port names to be unique within the owning object after trimming, so that selectors and clarification views do not contain indistinguishable labels.
26. As a 文档作者, I want ports on different objects to reuse the same name, so that common domain names such as inlet and outlet remain natural.
27. As a 文档作者, I want to provide an optional description, so that unusual ports can carry additional semantic guidance.
28. As a 文档作者, I want to explicitly choose inlet, outlet, or bidirectional before creating a port, so that design direction is intentional.
29. As a 文档作者, I want the first enabled connection category fixed to process piping, so that the editor does not imply unsupported electrical or data behavior.
30. As a 文档作者, I want to choose an optional medium from a controlled catalog, so that spelling variants cannot create accidental incompatibility.
31. As a 文档作者, I want an unspecified medium option, so that a port can express category-level generic compatibility.
32. As a 文档作者, I want the built-in fallback catalog to contain only unspecified and water, so that unsupported media are not invented by the editor.
33. As a 宿主集成者, I want to provide stable medium IDs with localized labels, so that business vocabulary remains controlled by the host while documents remain language-independent.
34. As a 文档作者, I want a historical medium ID preserved when the host removes it from the current catalog, so that reopening a document cannot silently change connectivity.
35. As a 文档作者, I want removed catalog values marked as unavailable and excluded from new choices, so that I can deliberately migrate an old port without losing its current value first.
36. As a 文档作者, I want to place a port freely anywhere within the object's local rectangle, so that the port can match image content that does not touch the outer boundary.
37. As a 文档作者, I want port position stored as normalized local coordinates, so that it follows object move, resize, mirror, and rotation.
38. As a 文档作者, I want precise X and Y inputs displayed as local percentages, so that I can reproduce an exact port position without using unstable world coordinates.
39. As a 文档作者, I want dragging constrained to the object's local bounds, so that a port cannot be persisted outside the valid normalized range.
40. As a 文档作者, I want position changes to preserve the current outward direction, so that moving a port does not silently change route intent.
41. As a 文档作者, I want to edit outward direction with a separate direction handle, so that location and route direction remain independent concepts.
42. As a 文档作者, I want the direction handle to snap to eight common directions by default and support an explicit free-angle gesture, so that common layouts are fast without losing arbitrary-angle capability.
43. As a 文档作者, I want a precise local angle input where zero points right and positive angles follow screen-clockwise rotation, so that numeric editing matches canvas behavior.
44. As a 文档作者, I want each completed drag or property change to create one history entry, so that undo follows the actions I perceive.
45. As a 文档作者, I want text inputs committed only on an explicit terminal such as blur or Enter, so that typing does not create one history entry per character.
46. As a 文档作者, I want invalid or cancelled controls to restore canonical values, so that temporary UI state cannot leak into the document.
47. As a 文档作者, I want to rename or redescribe an occupied port, so that documentation changes do not require disconnection.
48. As a 文档作者, I want to move or redirect an occupied port while seeing a live route preview, so that I understand the effect before committing.
49. As a 文档作者, I want a valid occupied-port geometry edit and its regenerated route committed atomically, so that topology and its visual projection remain consistent.
50. As a 文档作者, I want an unroutable occupied-port edit to restore the original port and route without a revision or history change, so that invalid topology cannot be committed.
51. As a 文档作者, I want role, category, and medium changes blocked while a port is occupied, so that a local property edit cannot invalidate an existing connection.
52. As a 文档作者, I want deletion blocked while a port is occupied, so that deleting a port cannot hide a destructive disconnect.
53. As a 文档作者, I want to delete any unoccupied instance port regardless of whether it came from a material, so that the instance snapshot is genuinely document-owned.
54. As a 文档作者, I want deleting the last port to make the object non-connectable, so that connectability reflects the current document state.
55. As a 文档作者, I want deleted material ports to remain deleted after reload, so that the current material catalog cannot repair or overwrite my explicit document edit.
56. As a 文档作者, I want undo and redo to restore port collections, route geometry, revision, selection, and notifications consistently, so that history never reconstructs an invalid intermediate state.
57. As a 文档作者, I want copying an object to preserve its object-local port IDs while generating a new object ID, so that corresponding ports remain recognizable and complete endpoint identities remain distinct.
58. As a 文档作者, I want copied internal topology to remap object references while retaining local port IDs, so that duplicated subgraphs stay connected to the correct copied ports.
59. As a 文档作者, I want instance-port changes to round-trip through document export and import, so that customized equipment remains durable.
60. As a 文档作者, I want legacy documents with duplicate port names to open without silent renaming, so that adding this editor does not rewrite historical content.
61. As a 文档作者, I want legacy duplicate names visibly identified and resolvable through renaming, so that the document can move toward the new authoring rule deliberately.
62. As a Vue editor user, I want the complete port-edit workflow in the Vue shell, so that it is not limited to headless commands.
63. As a React editor user, I want the same port-edit workflow and document results in the React shell, so that framework choice does not change capabilities.
64. As a display-mode user, I want port editing hidden or disabled, so that read-only views cannot mutate the document.
65. As an Agent user, I want customized instance ports to remain observable with their stable endpoint identity and semantics, so that existing connection reasoning continues to work.
66. As an Agent user, I want the Agent prevented from authoring instance ports in this delivery, so that uncertain visual placement cannot create false connection facts.

## Implementation Decisions

### 1. Domain and scope

The canonical term is Connection Port, not endpoint, anchor, or snap point. A Connectable Object is a bounded visual object instance with at least one persisted connection port. A Connectable Material only provides initial port definitions; it is not the sole way an instance becomes connectable.

Port editing is instance-local. The document snapshot remains authoritative, edits never write back to the material catalog, and the ordinary editor does not synchronize or restore ports from the current catalog. Material-provided and document-authored ports follow the same instance rules after placement.

### 2. Eligible objects

The domain commands and both UI shells apply the same eligibility rule. Material-rendered SVG/image objects and bounded basic shapes are eligible even when their current port collection is empty. Text nodes, visual-pipe nodes, connection-route nodes, and any future unbounded geometry are ineligible. Group ownership is not inferred before an explicit group domain model exists.

Eligibility is enforced in `editor-core`, not only by disabled UI, so headless callers cannot create ports on excluded node kinds.

### 3. Existing schema and compatibility

The existing document v2 connection-port shape already contains every persistent field required by this feature: object-local ID, name, optional description, role, category, optional medium, normalized position, and outward vector. No source/provenance field, draft field, catalog label, angle, occupancy flag, or editor-mode state is serialized, so this feature does not require a schema-version increment.

The codec continues accepting existing v2 documents whose port IDs and geometry are otherwise valid. Name uniqueness is an authoring invariant enforced by add and rename commands, not a new import rejection that would break historical documents. Existing duplicate names are preserved and surfaced as conflicts; unrelated geometry or description edits do not silently rename them, while a rename cannot create or worsen a conflict.

### 4. Port identity and copying

A topology endpoint remains identified by the pair of object ID and object-local port ID. Material-provided ports retain their material-local IDs in the instance snapshot. A document-authored port receives a collision-free ID when the add command is issued; callers cannot supply or update that identity through the public mutation interface.

Copying an object allocates a new object ID but preserves its local port IDs. Copied topology remaps endpoint object IDs and keeps port IDs, matching the existing compound identity model. The feature must not add a global port-ID namespace or a second identity-remapping system.

### 5. Controlled connection taxonomy

Both shells accept one shared connection-port catalog configuration containing stable category and medium IDs plus user-facing localized labels. Document data stores only stable IDs. The first enabled authoring category is `process-piping`; other historical categories remain readable but cannot be newly selected until their compatibility and interaction rules are enabled.

The medium selection includes an explicit unspecified value represented by an omitted document field. Without host configuration, the shared fallback exposes only unspecified and `water`. A persisted value missing from the current catalog is shown as an unavailable historical value, remains unchanged until the user explicitly edits the field, and is never offered for new ports.

Catalog configuration controls authoring choices but does not participate in document parsing or rewrite existing port snapshots. Core compatibility continues to compare persisted category and medium IDs deterministically.

### 6. Domain mutation interface

The shared command interface gains three public factories: add an instance connection port, update one instance connection port, and delete one instance connection port. All accept serializable intent, execute through the existing `HeadlessEditor` command path, and return affected object/port/route identifiers plus existing selection hints where useful.

The add factory allocates and freezes the new port ID before execution, accepts the complete validated port definition without an ID, and returns the generated ID. The update factory requires object ID and port ID plus an explicit patch of editable fields; ID is not patchable. The delete factory requires the complete endpoint identity and never performs an implicit disconnect.

Commands use the existing changed/no-op/failed contract, revision increment, notification, history, execution-batch, freeze, and re-entry semantics. UI stores and React controllers are thin adapters over these commands and do not patch `connectionPorts` directly.

### 7. Validation and structured failures

Commands validate object existence and eligibility, endpoint existence, finite normalized geometry, non-zero outward direction, valid role, enabled category, medium value, non-empty trimmed name, and object-local name uniqueness. Outward vectors are canonicalized with the existing unit-vector rule.

Failures use the existing optional serializable domain-error channel with stable codes for missing object, ineligible object, missing port, duplicate name, occupied-port restriction, unsupported category or medium, invalid port input, and route failure. A rejected command changes neither document identity nor revision, history, selection, clipboard, notifications, or current topology.

### 8. Occupied-port edit policy

Name and description changes are allowed on an occupied port because they do not affect compatibility or geometry. Position and outward-direction changes are allowed only through topology-aware update resolution that recomputes the incident route and commits the port plus route in one command.

Role, category, and medium changes are rejected whenever the port is occupied, even if a proposed value happens to remain compatible. Deletion is also rejected. The user must explicitly disconnect before those operations; port mutation never cascades or hides a disconnect.

Because port capacity remains one, a geometry update affects at most one incident topology connection. An unroutable update returns the existing route-domain failure and leaves both the port and route unchanged.

### 9. Local geometry contract

Persisted position remains normalized to the inclusive local `0..1` rectangle and may lie anywhere inside it, not only on its perimeter. Canvas pointer placement and dragging use the inverse object transform to derive local coordinates under resize, mirror, and rotation. Canvas dragging clamps to the valid rectangle; invalid numeric input is not committed.

Outward direction remains an independent normalized local vector. Moving a port preserves its direction. A new draft derives only its initial direction from the nearest rectangle edge, using a deterministic tie rule at corners and equal-distance positions.

The property interface exposes X and Y as `0%` through `100%`. Direction angle uses local screen coordinates: `0` degrees points right, `90` down, `180` left, and `270` up, normalized into the displayed `0` to less-than-`360` range. The direction handle snaps to 45-degree increments by default and supports an explicit temporary free-angle gesture; persisted data remains a vector rather than an angle.

### 10. Shared port-edit session

`editor-core` owns a shared transient port-edit session behind a small public stage interface so Vue and React do not develop independent gesture state machines. The session is bound to one eligible object and owns the active port, one-time placement state, placement draft geometry, drag preview, direction preview, route preview, validation presentation, and cancellation cleanup.

Transient session state is not document state and never enters Pinia, React controller snapshots, import/export, undo history, or Agent observation. Shell adapters provide current canonical nodes, connection state, catalog choices, and terminal callbacks; they do not decide topology validity.

The stage interface accepts an active edit target and explicit placement start/cancel signals, and emits serializable placement proposals or port-update intents. It never emits generated route points as persistent intent and clears all transient graphics before invoking a terminal callback, preserving existing re-entrant callback and recovery rules.

### 11. Mode entry and lifetime

When exactly one eligible object is selected in edit mode, the right property panel shows a Connection Ports section with the current count and an Edit Ports command. Entering binds the shared session to that object. Main-toolbar space is not consumed by a global port tool because the mode cannot exist without a concrete target.

While active, ordinary object dragging, resizing, rotation, text editing, pipe drawing/editing, topology creation, route editing, and reconnect gestures are suspended. Associated routes remain rendered as context but are not selectable. Done or Escape exits; selection change, document replacement, shell unmount, display-mode transition, or loss of the target cancels pending previews and exits deterministically.

Leaving the mode does not roll back completed commands. Any unfinished new-port draft or active control projection is discarded and late pointer, blur, or callback terminals are ignored using the existing draft-cancellation discipline.

### 12. New-port draft lifecycle

The Connection Ports section exposes an Add icon command only while the mode is active and editable. It starts a one-time placement state with a precise pointer cursor. A click inside the selected object produces normalized local position and initial direction; clicks outside do nothing.

Placement opens a transient property draft with a generated default name that is unique for the object, no committed ID yet visible to callers, an explicitly unset required role, fixed process-piping category, and unspecified medium. The user may adjust position and direction before confirmation. Confirmation requires all authoring invariants, issues one add command, then leaves placement while keeping port-edit mode active. Cancel returns to port-edit mode with no document, revision, history, selection, or notification change.

### 13. Existing-port property lifecycle

The active port's property panel exposes read-only local ID, editable name and description, role, fixed/enabled category state, controlled medium selection, local X/Y percentages, and direction angle. Disallowed occupied fields are disabled with state-specific presentation rather than allowed to fail after ordinary interaction; core enforcement remains authoritative.

Each completed interaction is an independent command. Text and numeric controls use the existing focus/input/Enter/blur/Escape projection lifecycle and commit at most once. Discrete role and medium changes commit immediately. Position and direction drag commit once at pointer termination. There is no mode-wide Save or Cancel transaction.

Legacy duplicate names are visibly marked. Renaming a conflicting port to a unique trimmed name resolves that port's conflict; the UI never generates silent suffixes for historical data. Automatically generated names for new drafts may use localized numeric suffixes solely to create a unique initial draft value.

### 14. Canvas presentation and hit testing

All ports of the edited object render with screen-stable handles using zoom compensation and touch-safe hit regions without changing their persisted geometry. The selected port shows its name and direction handle; other names appear on hover. Occupied state is visually distinct. Role, category, medium, and descriptions remain in the property panel rather than becoming persistent canvas labels.

Port-edit handles use dedicated hit metadata and sit above ordinary node content while the mode is active. They do not reuse pipe vertices, pipe boundary anchors, topology reconnect handles, selection, or Agent highlights. Overlapping port hits use deterministic visual ordering and allow cycling or list selection through the property panel without changing port identity.

### 15. Connected geometry preview and commit

Dragging the position or direction of an occupied port keeps canonical document geometry unchanged while the shared route engine continuously attempts a preview from the transient port pose. A routable preview displays the proposed route; an unroutable preview keeps the port handle under direct manipulation but marks the port and route state invalid.

Pointer termination commits only a routable intent through the topology-aware update command. Success changes the port and route in one revision and one history entry. Invalid termination, cancellation, no-op, callback failure, command failure, or external document mutation restores canonical port and route rendering and clears all preview nodes.

### 16. Deletion and loss of connectability

The property panel exposes Delete only for an active unoccupied port. The delete command removes that port in one history entry regardless of whether it originated in a material definition. Removing the last port removes the optional non-empty collection from canonical output and the object ceases to be a Connectable Object.

The material catalog is never consulted after deletion and cannot restore the port on synchronization or reload. Undo is the only ordinary restoration mechanism; applying a different material-port definition remains a future explicit migration.

### 17. Vue and React adapters

Vue and React expose the same catalog configuration, core command actions, stage synchronization, mode entry, form fields, disabled states, and recovery behavior. Both re-export the canonical core command and stage intent types instead of creating framework-specific payload variants.

The shells may use their established reactive draft adapters, but domain validation, port identity allocation, eligibility, occupancy, route regeneration, and failure codes remain single-sourced in `editor-core`. Display/read-only modes hide or disable every mutation entry and force the shared stage session inactive.

### 18. Agent behavior

Existing node observation continues projecting customized port snapshots, world poses, semantics, occupancy, and stable `(nodeId, portId)` identities. No create, update, move, or delete port tool is added to the Agent tool catalog in this delivery, and the catalog version does not change for this feature.

The new domain commands remain serializable and suitable for a future curated Agent interface, but future work must separately resolve visual placement, target ambiguity, risk confirmation, and model capability before exposing them.

## Testing Decisions

- Tests assert public document results, command results, rendered interaction state, callbacks, and user-visible controls rather than private arrays, Konva node structure, draft coordinators, or the chosen routing algorithm.
- The primary acceptance seam is the public `HeadlessEditor` facade. Tests add, update, and delete ports through exported command factories and assert canonical snapshots, revision, history, undo/redo, selection hints, notifications, freeze/isolation, no-op identity, and structured failures.
- Headless acceptance covers adding the first port to an eligible plain shape; rejecting text and route nodes; generated local identity; trimmed unique names; optional description; role/category/medium validation; arbitrary normalized position; unit direction; deleting the last port; and export/import round trips without a schema bump.
- Headless compatibility cases load a v2 document with duplicate port names, preserve it unchanged, reject newly introduced conflicts, allow unrelated valid edits, and allow explicit renames to resolve conflicts without silent suffixing.
- Headless topology cases update an occupied port's name without rerouting, reroute a connected position or direction change in one history entry, reject occupied role/category/medium changes and deletion, and prove an unroutable geometry edit leaves document, revision, history, selection, clipboard, and notifications unchanged.
- Headless copy/paste cases prove that copied nodes receive new node IDs while local port IDs are retained, and that copied internal topology references the copied node/port pairs without links back to unselected originals.
- The existing public port-pose projector and connection router tests remain the pure geometry prior art. New pure tests are added only for genuinely new deterministic conversions such as angle/vector normalization or nearest-edge initial direction; they do not duplicate HeadlessEditor behavior.
- The second acceptance seam is public `createStage` with the real Konva input harness. Tests cover eligible-target activation, screen-stable handles, hover/selection presentation, transformed-object hit testing, one-time placement, local-coordinate inversion, direction snapping/free angle, occupied-state presentation, and suppression of competing canvas gestures.
- Stage tests cover transient draft cleanup on Escape, Done, selection change, tool/mode change, document replacement, wheel or viewport changes where applicable, unmount, callback exception, rejected command, and late input. Stable callback payloads contain object/port identity and user-authored port intent, never generated route points.
- Stage connected-geometry cases cover routable and unroutable previews, canonical rendering restoration, one terminal callback per drag, and keeping associated routes visible but non-interactive.
- The third acceptance seam is the Vue and React shell interface. Each shell has a small parity suite for the property-panel entry, mode lifetime, add draft, field terminal behavior, controlled catalog labels and historical values, occupied-field disabling, read-only/display behavior, and bridge dispatch into the canonical core commands.
- Shell tests do not repeat compatibility, routing, history, copy, or codec assertions already owned by HeadlessEditor. Cross-framework export tests ensure both packages expose the same core commands, stage intents, and catalog contract without importing the other framework.
- Existing HeadlessEditor port snapshot and topology-connection suites are prior art for domain acceptance. Existing connection-port overlay, topology input protocol, connection-route input protocol, CanvasHost stage bridge, control-draft lifecycle, panel lifecycle, and React public-interface suites are prior art for the two interaction adapters.
- Playground smoke testing covers adding ports to an unconnectable rectangle, editing a material-provided port, creating topology with the customized port, moving a connected port through both valid and blocked route previews, undo/redo, deleting an unoccupied port, copying a connected subgraph, and verifying equal behavior in the available Vue and React demonstrations.
- No new browser end-to-end framework is introduced solely for this feature. Existing deterministic HeadlessEditor, Konva input, and shell tests carry the automated acceptance contract.
- No Agent write-tool tests are added because Agent port authoring is out of scope. Existing observation tests are extended only enough to prove document-authored ports remain visible through the unchanged observation interface.

## Out of Scope

- A standalone endpoint editor, full visual material-port authoring application, or editing and publishing reusable material definitions.
- Writing instance-port changes back to the material catalog, automatically synchronizing instances with catalog changes, restoring material defaults, or migrating instances to a newer material definition.
- Persisting whether a port originated from a material or from document editing.
- Automatically inferring ports, names, roles, categories, media, position, or direction from node bounds, SVG/image pixels, screenshots, existing pipes, proximity, or model guesses.
- Editing ports on text, visual pipes, connection routes, groups, multi-selection, or unbounded future geometry.
- Batch port operations, port duplication as a separate command, templates for repeated port layouts, or bulk migration of legacy objects.
- Enabling electrical, data-link, or other connection categories for creation; the document schema may retain historical structured identifiers, but first-delivery authoring remains process piping.
- Free-text category or medium values in the document-authoring UI.
- Changing topology capacity, allowing one port to participate in multiple connections, implicit disconnects, dangling connections, hyperedges, or implicit branches.
- Replacing the existing connection router, topology commands, object-transform rerouting, copy/paste subgraph rules, document history, or schema v2 topology model.
- Agent tools for creating, moving, updating, or deleting instance ports, Agent vision placement, or a tool-catalog version change.
- A new browser automation framework or screenshot-based visual regression system introduced only for this feature.

## Further Notes

- ADR-0058 remains authoritative that topology is an explicit fact, instance port snapshots are document-owned, and visual proximity cannot create connectivity.
- ADR-0059 remains authoritative for regenerable routes and atomic topology/route validity.
- ADR-0060 remains authoritative that stable manual port and topology capabilities precede Agent tools.
- ADR-0067 authorizes document authors to customize instance connection ports and records why this is distinct from material-port authoring.
- The existing topology-connection specification excludes a full visual material-port authoring application. This feature does not reverse that exclusion; it adds a document-instance editing capability at a different domain scope.
- The desired module shape is one deep core mutation and interaction capability with thin Vue and React adapters. Tests should cross the same public interfaces used by callers rather than exposing internal seams solely for test convenience.
