import {
  agentEditorToolCallSchema,
  agentPlanToolCallSchema,
  isPersistentCanvasToolName,
  type AgentEditorToolCall,
  type AgentEditorToolResult,
  type AgentEvent,
  type AgentPlanToolCall,
  type CanvasUnderlaySummary,
  type PersistentCanvasToolCall,
} from "@ek-aiot/agent-protocol";

export const DEFAULT_MODEL_CONTEXT_BUDGET = 12_000;

const DEFAULT_RECENT_MESSAGE_LIMIT = 2;
const DEFAULT_ROLLING_SUMMARY_MAX_CHARACTERS = 2_000;
const DEFAULT_RELEVANT_FACT_LIMIT = 6;

const DEFAULT_SYSTEM_CONSTRAINTS =
  "Use only the curated Agent Tool Catalog. Observe before writing, use stable target IDs, " +
  "respect document revisions, and request at most one state-changing editor tool per model " +
  "continuation. Wait for its result before requesting the next state change. Never request " +
  "arbitrary document replacement or Konva access.";

const DEFAULT_AGENT_TOOL_CATALOG = [
  ...agentPlanToolCallSchema.anyOf.map((schema) => schema.properties.name.const),
  ...agentEditorToolCallSchema.anyOf.map((schema) => schema.properties.name.const),
] as const;

export interface ModelContextEvent {
  cursor: string;
  eventType: AgentEvent["eventType"];
  turnId: string | null;
  payload: Record<string, unknown>;
}

export interface ModelContextToolCall {
  internalToolCallId: string;
  turnId: string;
  attemptId?: string;
  call: AgentEditorToolCall | AgentPlanToolCall;
  status: "requested" | "awaiting_clarification" | "completed" | "failed";
  result: ModelContextToolResult | null;
  sequence?: number;
}

type WithoutFencingToken<T extends { arguments: object }> = T extends unknown
  ? Omit<T, "arguments"> & {
      arguments: Omit<T["arguments"], "fencingToken"> & { fencingToken?: number };
    }
  : never;

export type AgentModelEditorToolCall =
  | Exclude<AgentEditorToolCall, PersistentCanvasToolCall>
  | WithoutFencingToken<PersistentCanvasToolCall>;

export interface ModelContextPlanToolResult {
  toolCallId: string;
  name: AgentPlanToolCall["name"];
  status: "noop";
  summary: string;
  data: { planVersion: number };
}

export type ModelContextToolResult = AgentEditorToolResult | ModelContextPlanToolResult;

export interface ModelContextContentBlock {
  turnId: string;
  attemptId: string;
  kind: "reasoning" | "assistant";
  status: "active" | "completed" | "interrupted";
  text: string;
}

export interface ModelContextProjectionSource {
  currentTurnId: string;
  currentUserMessage: string;
  events: readonly ModelContextEvent[];
  toolCalls: readonly ModelContextToolCall[];
  contentBlocks: readonly ModelContextContentBlock[];
}

export interface ModelContextProjectionOptions {
  maxCharacters?: number;
  recentMessageLimit?: number;
  rollingSummaryMaxCharacters?: number;
  relevantFactLimit?: number;
  systemConstraints?: string;
  toolCatalog?: readonly string[];
}

export interface ModelContextMessage {
  role: "user" | "assistant";
  content: string;
  eventCursor: string;
}

export interface ModelContextFact {
  toolCallId: string;
  toolName: string;
  status: ModelContextToolResult["status"];
  summary: string;
  documentRevision?: number;
}

export interface WorkspaceSummaryContext {
  sourceToolCallId: string;
  documentRevision: number;
  snapshotRevision: number;
  nodeCount: number;
  selectedCount: number;
  materialCount: number;
  underlay?: CanvasUnderlaySummary | null;
}

export interface ActiveModelToolLoop {
  reasoning?: string;
  assistantContent?: string;
  assistantToolCalls: Array<AgentModelEditorToolCall | AgentPlanToolCall>;
  toolResults: ModelContextToolResult[];
}

function modelToolCall(
  call: AgentEditorToolCall | AgentPlanToolCall,
): AgentModelEditorToolCall | AgentPlanToolCall {
  const clone = structuredClone(call);
  if (isPersistentCanvasToolName(clone.name as AgentEditorToolCall["name"])) {
    delete (clone.arguments as Record<string, unknown>).fencingToken;
  }
  return clone as AgentModelEditorToolCall | AgentPlanToolCall;
}

export interface ModelContextProjection {
  systemConstraints: string;
  toolCatalog: readonly string[];
  rollingSummary: { text: string; coveredEventCursor: string | null };
  recentMessages: ModelContextMessage[];
  relevantFacts: ModelContextFact[];
  workspaceSummary: WorkspaceSummaryContext | null;
  currentIntent: string;
  activeToolLoop: ActiveModelToolLoop[];
  audit: {
    maxCharacters: number;
    usedCharacters: number;
    requiredStateExceedsBudget: boolean;
    coveredEventCursor: string | null;
    workspaceRevision: number | null;
    includedEventCursors: string[];
    rollingSummarySourceEventCount: number;
    rollingSummaryOmittedLineCount: number;
    trimmedCategories: Array<"recent_messages" | "relevant_facts" | "rolling_summary">;
  };
}

function serializedSize(value: unknown): number {
  return JSON.stringify(value).length;
}

function compareCursor(left: string, right: string): number {
  const leftCursor = BigInt(left);
  const rightCursor = BigInt(right);
  return leftCursor < rightCursor ? -1 : leftCursor > rightCursor ? 1 : 0;
}

function messageFromEvent(event: ModelContextEvent): ModelContextMessage | null {
  if (
    event.eventType === "user_message.created" ||
    event.eventType === "steering_message.created"
  ) {
    return typeof event.payload.content === "string"
      ? { role: "user", content: event.payload.content, eventCursor: event.cursor }
      : null;
  }
  if (event.eventType !== "content_block.completed" || event.payload.kind !== "assistant") {
    return null;
  }
  return typeof event.payload.text === "string"
    ? { role: "assistant", content: event.payload.text, eventCursor: event.cursor }
    : null;
}

function rollingSummaryLine(event: ModelContextEvent): string | null {
  const message = messageFromEvent(event);
  if (message) return `${message.role === "user" ? "User" : "Agent"}: ${message.content}`;
  if (
    (event.eventType === "tool_call.completed" || event.eventType === "tool_call.failed") &&
    typeof event.payload.summary === "string"
  ) {
    return `Tool fact: ${event.payload.summary}`;
  }
  if (
    (event.eventType === "turn.completed" ||
      event.eventType === "turn.partially_completed" ||
      event.eventType === "turn.reconciliation_required" ||
      event.eventType === "turn.failed") &&
    typeof event.payload.status === "string"
  ) {
    return `Turn ${event.turnId ?? "unknown"}: ${event.payload.status}`;
  }
  return null;
}

function boundedRollingSummary(
  lines: readonly string[],
  maxCharacters: number,
): {
  text: string;
  trimmed: boolean;
  omittedLineCount: number;
} {
  if (lines.length === 0) return { text: "", trimmed: false, omittedLineCount: 0 };
  const selected: string[] = [];
  let used = 0;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index] as string;
    const added = line.length + (selected.length > 0 ? 1 : 0);
    if (used + added > maxCharacters) break;
    selected.unshift(line);
    used += added;
  }
  let omittedLineCount = lines.length - selected.length;
  if (omittedLineCount > 0) {
    let marker = `[${omittedLineCount} earlier summary facts omitted by the size limit]`;
    while (selected.length > 0 && `${marker}\n${selected.join("\n")}`.length > maxCharacters) {
      selected.shift();
      omittedLineCount += 1;
      marker = `[${omittedLineCount} earlier summary facts omitted by the size limit]`;
    }
    const text = selected.length > 0 ? `${marker}\n${selected.join("\n")}` : marker;
    return {
      text: text.slice(0, maxCharacters),
      trimmed: true,
      omittedLineCount,
    };
  }
  return { text: selected.join("\n"), trimmed: false, omittedLineCount: 0 };
}

function intentTerms(text: string): Set<string> {
  const terms = new Set<string>();
  for (const match of text.toLocaleLowerCase().matchAll(/[a-z0-9_.-]+|[\p{Script=Han}]/gu)) {
    const value = match[0];
    if (value.length > 1 || /[\p{Script=Han}]/u.test(value)) terms.add(value);
  }
  return terms;
}

function factRelevance(fact: ModelContextFact, terms: ReadonlySet<string>): number {
  if (terms.size === 0) return 1;
  const factTerms = intentTerms(`${fact.toolName} ${fact.summary}`);
  let score = 0;
  for (const term of terms) if (factTerms.has(term)) score += 1;
  return score;
}

function documentRevision(result: ModelContextToolResult): number | undefined {
  const data: unknown = result.data;
  if (!data || typeof data !== "object" || !("documentRevision" in data)) return undefined;
  return typeof data.documentRevision === "number" ? data.documentRevision : undefined;
}

function historicalFacts(source: ModelContextProjectionSource, limit: number): ModelContextFact[] {
  const terms = intentTerms(source.currentUserMessage);
  return source.toolCalls
    .filter((toolCall) => toolCall.turnId !== source.currentTurnId && toolCall.result !== null)
    .map((toolCall) => {
      const result = toolCall.result as ModelContextToolResult;
      const fact: ModelContextFact = {
        toolCallId: toolCall.internalToolCallId,
        toolName: toolCall.call.name,
        status: result.status,
        summary: result.summary,
        ...(documentRevision(result) === undefined
          ? {}
          : { documentRevision: documentRevision(result) }),
      };
      return { fact, score: factRelevance(fact, terms), sequence: toolCall.sequence ?? 0 };
    })
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score || right.sequence - left.sequence)
    .slice(0, limit)
    .map(({ fact }) => fact);
}

function projectWorkspaceUnderlay(value: unknown): CanvasUnderlaySummary | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  const candidate = value as Record<string, unknown>;
  if (
    candidate.kind === "pdf" &&
    typeof candidate.width === "number" &&
    Number.isInteger(candidate.width) &&
    candidate.width >= 1 &&
    candidate.width <= 16384 &&
    typeof candidate.height === "number" &&
    Number.isInteger(candidate.height) &&
    candidate.height >= 1 &&
    candidate.height <= 16384 &&
    typeof candidate.page === "number" &&
    Number.isInteger(candidate.page) &&
    candidate.page >= 1 &&
    typeof candidate.visible === "boolean"
  ) {
    return {
      kind: "pdf",
      width: candidate.width,
      height: candidate.height,
      page: candidate.page,
      visible: candidate.visible,
    };
  }
  return undefined;
}

function workspaceSummary(source: ModelContextProjectionSource): WorkspaceSummaryContext | null {
  const candidates = source.toolCalls
    .filter(
      (toolCall) =>
        toolCall.call.name === "workspace.get_summary" &&
        toolCall.status === "completed" &&
        toolCall.result !== null,
    )
    .sort((left, right) => (right.sequence ?? 0) - (left.sequence ?? 0));
  for (const candidate of candidates) {
    const data = candidate.result?.data as Record<string, unknown> | undefined;
    if (
      data &&
      typeof data.documentRevision === "number" &&
      typeof data.snapshotRevision === "number" &&
      typeof data.nodeCount === "number" &&
      typeof data.selectedCount === "number" &&
      typeof data.materialCount === "number"
    ) {
      const underlay = projectWorkspaceUnderlay(data.underlay);
      return {
        sourceToolCallId: candidate.internalToolCallId,
        documentRevision: data.documentRevision,
        snapshotRevision: data.snapshotRevision,
        nodeCount: data.nodeCount,
        selectedCount: data.selectedCount,
        materialCount: data.materialCount,
        ...(underlay === undefined ? {} : { underlay }),
      };
    }
  }
  return null;
}

function activeToolLoop(source: ModelContextProjectionSource): ActiveModelToolLoop[] {
  const toolCalls = source.toolCalls
    .filter((toolCall) => toolCall.turnId === source.currentTurnId)
    .sort((left, right) => (left.sequence ?? 0) - (right.sequence ?? 0));
  if (toolCalls.length === 0) return [];
  const grouped = new Map<string, ModelContextToolCall[]>();
  for (const toolCall of toolCalls) {
    const key = toolCall.attemptId ?? "legacy";
    const group = grouped.get(key) ?? [];
    group.push(toolCall);
    grouped.set(key, group);
  }
  return [...grouped.values()].map((group) => {
    const modelAttemptId = group[0]?.attemptId;
    const contentBlocks = source.contentBlocks.filter(
      (block) =>
        block.turnId === source.currentTurnId &&
        (modelAttemptId === undefined || block.attemptId === modelAttemptId),
    );
    const reasoning = contentBlocks.filter((block) => block.kind === "reasoning").at(-1)?.text;
    const assistantContent = contentBlocks
      .filter((block) => block.kind === "assistant")
      .at(-1)?.text;
    return {
      ...(reasoning ? { reasoning } : {}),
      ...(assistantContent ? { assistantContent } : {}),
      assistantToolCalls: group.map((toolCall) => modelToolCall(toolCall.call)),
      toolResults: group.flatMap((toolCall) => {
        if (!toolCall.result) return [];
        return [
          {
            ...structuredClone(toolCall.result),
            toolCallId: toolCall.call.toolCallId,
          },
        ];
      }),
    };
  });
}

export function projectModelContext(
  source: ModelContextProjectionSource,
  options: ModelContextProjectionOptions = {},
): ModelContextProjection {
  const maxCharacters = options.maxCharacters ?? DEFAULT_MODEL_CONTEXT_BUDGET;
  const recentMessageLimit = options.recentMessageLimit ?? DEFAULT_RECENT_MESSAGE_LIMIT;
  const rollingSummaryMaxCharacters =
    options.rollingSummaryMaxCharacters ?? DEFAULT_ROLLING_SUMMARY_MAX_CHARACTERS;
  const relevantFactLimit = options.relevantFactLimit ?? DEFAULT_RELEVANT_FACT_LIMIT;
  if (!Number.isInteger(maxCharacters) || maxCharacters < 1) {
    throw new Error("maxCharacters must be a positive integer.");
  }
  if (!Number.isInteger(recentMessageLimit) || recentMessageLimit < 1) {
    throw new Error("recentMessageLimit must be a positive integer.");
  }
  if (!Number.isInteger(rollingSummaryMaxCharacters) || rollingSummaryMaxCharacters < 1) {
    throw new Error("rollingSummaryMaxCharacters must be a positive integer.");
  }

  const systemConstraints = options.systemConstraints ?? DEFAULT_SYSTEM_CONSTRAINTS;
  const toolCatalog = options.toolCatalog ?? DEFAULT_AGENT_TOOL_CATALOG;
  const orderedEvents = [...source.events].sort((left, right) =>
    compareCursor(left.cursor, right.cursor),
  );
  const allMessages = orderedEvents.flatMap((candidate) => {
    const message = messageFromEvent(candidate);
    return message ? [message] : [];
  });
  const recentMessages = allMessages.slice(-recentMessageLimit);
  const oldestRecentCursor = recentMessages[0]?.eventCursor;
  const summaryEvents = oldestRecentCursor
    ? orderedEvents.filter((candidate) => compareCursor(candidate.cursor, oldestRecentCursor) < 0)
    : [];
  const coveredEventCursor = summaryEvents.at(-1)?.cursor ?? null;
  const summary = boundedRollingSummary(
    summaryEvents.flatMap((candidate) => {
      const line = rollingSummaryLine(candidate);
      return line ? [line] : [];
    }),
    rollingSummaryMaxCharacters,
  );
  const facts = historicalFacts(source, relevantFactLimit);
  const latestWorkspaceSummary = workspaceSummary(source);
  const currentToolLoop = activeToolLoop(source);
  const trimmedCategories = new Set<"recent_messages" | "relevant_facts" | "rolling_summary">();
  if (summary.trimmed) trimmedCategories.add("rolling_summary");

  const modelPayloadSize = (
    includedRecentMessages: readonly ModelContextMessage[],
    includedFacts: readonly ModelContextFact[],
    rollingSummaryText: string,
  ) =>
    serializedSize({
      systemConstraints,
      toolCatalog,
      rollingSummary: { text: rollingSummaryText, coveredEventCursor },
      recentMessages: includedRecentMessages,
      relevantFacts: includedFacts,
      workspaceSummary: latestWorkspaceSummary,
      currentIntent: source.currentUserMessage,
      activeToolLoop: currentToolLoop,
    });
  let usedCharacters = modelPayloadSize([], [], "");
  const requiredStateExceedsBudget = usedCharacters > maxCharacters;

  const includedRecentMessages: ModelContextMessage[] = [];
  for (const message of [...recentMessages].reverse()) {
    const candidate = [message, ...includedRecentMessages];
    const candidateSize = modelPayloadSize(candidate, [], "");
    if (!requiredStateExceedsBudget && candidateSize <= maxCharacters) {
      includedRecentMessages.unshift(message);
      usedCharacters = candidateSize;
    } else {
      trimmedCategories.add("recent_messages");
    }
  }

  const includedFacts: ModelContextFact[] = [];
  for (const fact of facts) {
    const candidate = [...includedFacts, fact];
    const candidateSize = modelPayloadSize(includedRecentMessages, candidate, "");
    if (!requiredStateExceedsBudget && candidateSize <= maxCharacters) {
      includedFacts.push(fact);
      usedCharacters = candidateSize;
    } else {
      trimmedCategories.add("relevant_facts");
    }
  }

  let rollingSummaryText = "";
  const summaryPayloadSize = modelPayloadSize(includedRecentMessages, includedFacts, summary.text);
  if (summary.text && !requiredStateExceedsBudget && summaryPayloadSize <= maxCharacters) {
    rollingSummaryText = summary.text;
    usedCharacters = summaryPayloadSize;
  } else if (summary.text) {
    trimmedCategories.add("rolling_summary");
  }

  return {
    systemConstraints,
    toolCatalog,
    rollingSummary: { text: rollingSummaryText, coveredEventCursor },
    recentMessages: includedRecentMessages,
    relevantFacts: includedFacts,
    workspaceSummary: latestWorkspaceSummary,
    currentIntent: source.currentUserMessage,
    activeToolLoop: currentToolLoop,
    audit: {
      maxCharacters,
      usedCharacters,
      requiredStateExceedsBudget,
      coveredEventCursor,
      workspaceRevision: latestWorkspaceSummary?.documentRevision ?? null,
      includedEventCursors: includedRecentMessages.map((message) => message.eventCursor),
      rollingSummarySourceEventCount: summaryEvents.length,
      rollingSummaryOmittedLineCount: summary.omittedLineCount,
      trimmedCategories: [...trimmedCategories],
    },
  };
}
