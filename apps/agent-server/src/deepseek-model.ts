import {
  agentEditorToolCallSchema,
  agentPlanToolCallSchema,
  isPersistentCanvasToolName,
  parseAgentEditorToolCall,
  parseAgentPlanToolCall,
  type AgentEditorToolCall,
  type AgentPlanToolCall,
} from "@ek-aiot/agent-protocol";

import type {
  AgentModel,
  AgentModelInput,
  AgentModelEditorToolCall,
  AgentModelStream,
  AgentModelUsage,
} from "./turn-worker.js";
import { AgentModelError } from "./model-error.js";

const DEFAULT_BASE_URL = "https://api.deepseek.com";
const DEFAULT_MODEL = "deepseek-v4-pro";
const PROTOCOL_ERROR_MESSAGE = "The model returned a malformed streaming response.";

type JsonRecord = Record<string, unknown>;

interface DomainToolSchema {
  properties: {
    name: { const: string };
    arguments: JsonRecord;
  };
}

interface AccumulatedToolCall {
  id: string;
  type: string;
  name: string;
  arguments: string;
}

const DOMAIN_TOOL_SCHEMAS = [
  ...agentPlanToolCallSchema.anyOf,
  ...agentEditorToolCallSchema.anyOf,
] as unknown as readonly DomainToolSchema[];

const DOMAIN_TOOL_SCHEMA_BY_NAME = new Map(
  DOMAIN_TOOL_SCHEMAS.map((schema) => [schema.properties.name.const, schema]),
);

function providerToolName(domainName: string): string {
  return domainName.replaceAll(".", "__");
}

const DOMAIN_TOOL_NAME_BY_PROVIDER_NAME = new Map(
  DOMAIN_TOOL_SCHEMAS.map((schema) => [
    providerToolName(schema.properties.name.const),
    schema.properties.name.const,
  ]),
);

const TOOL_DESCRIPTIONS: Readonly<Record<string, string>> = Object.freeze({
  "connections.find":
    "Find topological connections and inspect explicit nodeId and portId endpoints, route references, route mode, and user waypoints. Visual pipes are excluded. Failures use structured domain errors.",
  "connections.get":
    "Get topological connections by stable connection IDs, including explicit nodeId and portId endpoints and requested route intent fields. Visual pipes are excluded. Failures use structured domain errors.",
  "connections.create":
    "Create one process-piping topological connection between resolved nodeId and portId endpoints. Supply only route intent through routeMode and optional waypoints; the editor owns routing. Occupancy, compatibility, stale revision, and routing failures return a structured domain error without effects.",
  "connections.promote":
    "Atomically replace one resolved visual pipe with a process-piping topological connection between explicit nodeId and portId endpoints. Supply route intent, never generated bends. A structured domain error leaves the visual pipe unchanged.",
  "connections.reconnect":
    "Reconnect one source or target of a stable topological connection to a resolved nodeId and portId. Optional route intent is rerouted by the editor. A structured domain error preserves the existing endpoint and route.",
  "connections.reroute":
    "Change only the route intent of a stable topological connection using routeMode and optional ordered waypoints. Design nodeId and portId endpoints never change. Invalid or impossible routes return a structured domain error without effects.",
  "connections.create_branch":
    "Atomically create one resolved process-piping fitting and all binary connections to explicit external nodeId and portId endpoints. Each connection carries only route intent. Any structured domain error leaves the entire branch with zero effects.",
  "motion.inspect":
    "Read-only motion diagnostic inspection for one object. Resolves duplicate names via clarification, returns parts, effective sources, rules, actual diagnostic reasons (missing speed, overridden, paused, etc.), and repair suggestions. Never exposes credentials or unauthorized raw values and never performs writes or device commands.",
  "motion.rules.find":
    "Read-only search of motion rules across the canvas by node, rule kind, connection, device, property field, status, or template ID. Never modifies the document or reads credentials.",
  "motion.fields.list":
    "Read-only listing of bindable device fields, effective sources, and safe connection summaries (no credentials) for a resolved object or explicit device. Redacts raw values when unauthorized.",
  "motion.templates.list":
    "Read-only listing of motion presets and shared templates, including reference counts, version mismatches, and missing template references.",
  "motion.rotation.set":
    "Create, replace, or update one node's rotation rule (impeller/valve/marker/body, feedback, conditions with safe arithmetic calculations, temporal trigger, parameter mappings, directionInput, timing, and fallback). Inspect real parts, fields, units, and enums first; never guess missing items. Uses formal commands, write lease, and host document commit.",
  "motion.style.upsert":
    "Create or update one style rule by rule.id on a colorable or state-capable node. Verify real devices, field types, and enum entries first; never guess missing fields.",
  "motion.preset.apply":
    "Apply a verified builtin motion preset, apply an existing document library preset or shared template (preserving or adapting real inputs), or detach a node from a shared template.",
  "motion.rule.delete":
    "Delete one specific motion rule on a node (requires ruleId for styles, events, and transform; omits ruleId for singleton rules). Always requires explicit user confirmation bound to target, arguments, and document revision.",
  "motion.batch.preview":
    "Read-only preflight preview for batch adapting motion rules from a node, applying a library preset or shared template, or publishing a shared template update. Lists compatible targets with adapted inputs, needsRepair items with issues and repair hints, template reference changes, external/connection references, and confirmation impact scope. Never mutates the document or exposes credentials or raw readings.",
  "motion.preset.save":
    "Save an existing configured node's motion/flow rules into the document library as an independent custom preset (preset) or a linked shared template (template). Uses formal commands, write lease, and host document commit.",
  "motion.batch.apply":
    "Atomically batch-adapt and apply motion rules from a node, custom preset, or shared template (or publish a shared template update) onto an explicit list of verified compatible targetIds. Preview with motion.batch.preview first; incompatible targets reject the entire batch with zero writes. Large changes (>= 10 objects, or >= 3 objects and >= 25% of document objects) require explicit user confirmation bound to targets, arguments, and document revision.",
  "motion.scenario.preview":
    "Read-only preflight preview for replayable demo sequences (kind: sequence) and artificial multi-device fault-recovery simulation scenarios (kind: scenario). Returns explicit simulationMarker, chronological timeline, and specific reasons for missing targets, dependency cycles (with cyclePath), unreachable waits, contradictory nested group parents, non-monotonic frames, invalid inputs, and approval impact. Never saves live snapshots, exposes credentials, or controls devices.",
  "motion.sequence.apply":
    "Atomically apply a validated, replayable artificial demo sequence (with optional nested groups, keyframes/easing, waits, timeouts, and optional clearTargetIds) onto resolved targets using a single undoable formal command. Preview with motion.scenario.preview first. Clearing existing steps or large changes (>= 10 objects, or >= 3 objects and >= 25% of document objects) require explicit user confirmation. Never saves live snapshots or controls devices.",
  "motion.scenario.save":
    "Save a validated, deterministic artificial multi-device simulation scenario (including fault/recovery kinds) into canvas.motion.scenarios. Preview with motion.scenario.preview first. Never copies live readings or controls devices; overwriting an existing scenario requires overwriteExisting: true and explicit user confirmation.",
  "motion.audit":
    "Read-only project risk audit combining global motion manager evidence, default publish checks (never relaxed), project package preflight (missing resources, parts, extensions, unsafe SVG/underlay/connection URLs, size budget), and live frame-time metrics when available. Always labels unmeasured performance as an estimate without claiming compliance, omits unauthorized raw values and credentials, and never mutates the document or publish policy. When the user requests fixes, invoke the appropriate controlled write tool separately.",
});

export interface CreateDeepSeekModelOptions {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  requestTimeoutMs?: number;
  fetch?: typeof globalThis.fetch;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function protocolError(): AgentModelError {
  return new AgentModelError("model_protocol_error", PROTOCOL_ERROR_MESSAGE, false);
}

function streamInterruptedError(): AgentModelError {
  return new AgentModelError(
    "model_stream_interrupted",
    "The model stream ended before completion.",
    true,
  );
}

function httpError(status: number): AgentModelError {
  if (status === 429) {
    return new AgentModelError("model_rate_limited", "The model service is rate limited.", true);
  }
  if (status >= 500) {
    return new AgentModelError(
      "model_service_unavailable",
      "The model service is temporarily unavailable.",
      true,
    );
  }
  if (status === 400) {
    return new AgentModelError("model_invalid_request", "The model request was rejected.", false);
  }
  if (status === 401) {
    return new AgentModelError(
      "model_authentication_failed",
      "The model service credentials were rejected.",
      false,
    );
  }
  if (status === 402) {
    return new AgentModelError(
      "model_quota_exhausted",
      "The model service account has insufficient balance.",
      false,
    );
  }
  if (status === 422) {
    return new AgentModelError(
      "model_invalid_parameters",
      "The model request parameters were rejected.",
      false,
    );
  }
  return new AgentModelError("model_request_failed", "The model request failed.", false);
}

function requiredNonNegativeInteger(record: JsonRecord, key: string): number {
  const value = record[key];
  if (!Number.isInteger(value) || (value as number) < 0) {
    throw protocolError();
  }
  return value as number;
}

function usageFrom(value: unknown): AgentModelUsage {
  if (!isRecord(value)) throw protocolError();
  const completionDetails = value.completion_tokens_details;
  const promptDetails = value.prompt_tokens_details;
  const usage: AgentModelUsage = {
    promptTokens: requiredNonNegativeInteger(value, "prompt_tokens"),
    completionTokens: requiredNonNegativeInteger(value, "completion_tokens"),
    totalTokens: requiredNonNegativeInteger(value, "total_tokens"),
  };
  if (isRecord(completionDetails) && completionDetails.reasoning_tokens !== undefined) {
    usage.reasoningTokens = requiredNonNegativeInteger(completionDetails, "reasoning_tokens");
  }
  if (isRecord(promptDetails) && promptDetails.cached_tokens !== undefined) {
    usage.cachedPromptTokens = requiredNonNegativeInteger(promptDetails, "cached_tokens");
  }
  return usage;
}

function systemMessage(input: AgentModelInput): string {
  const context = input.context;
  return `${context.systemConstraints}\n\nModel context projection:\n${JSON.stringify({
    rollingSummary: context.rollingSummary,
    relevantFacts: context.relevantFacts,
    workspaceSummary: context.workspaceSummary,
  })}`;
}

function requestMessages(input: AgentModelInput): JsonRecord[] {
  const messages: JsonRecord[] = [{ role: "system", content: systemMessage(input) }];
  for (const message of input.context.recentMessages) {
    messages.push({ role: message.role, content: message.content });
  }
  const last = messages.at(-1);
  if (last?.role !== "user" || last.content !== input.userMessage) {
    messages.push({ role: "user", content: input.userMessage });
  }
  for (const loop of input.context.activeToolLoop) {
    messages.push({
      role: "assistant",
      content: loop.assistantContent ?? "",
      ...(input.thinkingSettings.thinkingMode === "enabled"
        ? { reasoning_content: loop.reasoning ?? "" }
        : {}),
      tool_calls: loop.assistantToolCalls.map((toolCall) => ({
        id: toolCall.toolCallId,
        type: "function",
        function: {
          name: providerToolName(toolCall.name),
          arguments: JSON.stringify(modelToolArguments(toolCall)),
        },
      })),
    });
    for (const toolCall of loop.assistantToolCalls) {
      const result = loop.toolResults.find(
        (candidate) => candidate.toolCallId === toolCall.toolCallId,
      );
      if (result) {
        messages.push({
          role: "tool",
          tool_call_id: toolCall.toolCallId,
          content: JSON.stringify(result),
        });
      }
    }
  }
  return messages;
}

function modelToolArguments(toolCall: { name: string; arguments: object }): object {
  const argumentsValue = structuredClone(toolCall.arguments) as Record<string, unknown>;
  if (isPersistentCanvasToolName(toolCall.name as AgentEditorToolCall["name"])) {
    delete argumentsValue.fencingToken;
  }
  return argumentsValue;
}

function modelToolParameters(name: string, schema: DomainToolSchema): JsonRecord {
  const parameters = structuredClone(schema.properties.arguments);
  if (
    !name.startsWith("plan.") &&
    isPersistentCanvasToolName(name as AgentEditorToolCall["name"])
  ) {
    if (isRecord(parameters.properties)) delete parameters.properties.fencingToken;
    if (Array.isArray(parameters.required)) {
      parameters.required = parameters.required.filter((key) => key !== "fencingToken");
    }
  }
  return parameters;
}

function requestTools(toolCatalog: readonly string[]): JsonRecord[] {
  return toolCatalog.flatMap((name) => {
    const schema = DOMAIN_TOOL_SCHEMA_BY_NAME.get(name);
    if (!schema) return [];
    return [
      {
        type: "function",
        function: {
          name: providerToolName(name),
          description: TOOL_DESCRIPTIONS[name] ?? `Agent tool ${name}`,
          parameters: modelToolParameters(name, schema),
        },
      },
    ];
  });
}

function appendToolCallDeltas(value: unknown, toolCalls: Map<number, AccumulatedToolCall>): void {
  if (!Array.isArray(value)) throw protocolError();
  for (const candidate of value) {
    if (
      !isRecord(candidate) ||
      !Number.isInteger(candidate.index) ||
      (candidate.index as number) < 0
    ) {
      throw protocolError();
    }
    const index = candidate.index as number;
    const accumulated = toolCalls.get(index) ?? { id: "", type: "", name: "", arguments: "" };
    if (candidate.id !== undefined) {
      if (typeof candidate.id !== "string") throw protocolError();
      accumulated.id += candidate.id;
    }
    if (candidate.type !== undefined) {
      if (typeof candidate.type !== "string") {
        throw protocolError();
      }
      accumulated.type += candidate.type;
    }
    if (candidate.function !== undefined) {
      if (!isRecord(candidate.function)) {
        throw protocolError();
      }
      if (candidate.function.name !== undefined) {
        if (typeof candidate.function.name !== "string") {
          throw protocolError();
        }
        accumulated.name += candidate.function.name;
      }
      if (candidate.function.arguments !== undefined) {
        if (typeof candidate.function.arguments !== "string") {
          throw protocolError();
        }
        accumulated.arguments += candidate.function.arguments;
      }
    }
    toolCalls.set(index, accumulated);
  }
}

function completedToolCalls(
  accumulated: ReadonlyMap<number, AccumulatedToolCall>,
): Array<AgentModelEditorToolCall | AgentPlanToolCall> {
  return [...accumulated.entries()]
    .sort(([left], [right]) => left - right)
    .map(([, toolCall]) => {
      if (!toolCall.id || toolCall.type !== "function" || !toolCall.name) {
        throw protocolError();
      }
      const domainName = DOMAIN_TOOL_NAME_BY_PROVIDER_NAME.get(toolCall.name);
      if (!domainName) throw protocolError();
      let argumentsValue: unknown;
      try {
        argumentsValue = JSON.parse(toolCall.arguments);
      } catch {
        throw protocolError();
      }
      const value = { toolCallId: toolCall.id, name: domainName, arguments: argumentsValue };
      try {
        if (domainName.startsWith("plan.")) return parseAgentPlanToolCall(value);
        if (!isRecord(argumentsValue)) throw protocolError();
        if (!isPersistentCanvasToolName(domainName as AgentEditorToolCall["name"])) {
          return parseAgentEditorToolCall(value);
        }
        const parsed = parseAgentEditorToolCall({
          ...value,
          arguments: { ...argumentsValue, fencingToken: 1 },
        });
        return { ...parsed, arguments: modelToolArguments(parsed) } as AgentModelEditorToolCall;
      } catch {
        throw protocolError();
      }
    });
}

async function readSse(
  body: ReadableStream<Uint8Array>,
  onData: (data: string) => Promise<void>,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const consumeFrames = async (finished: boolean): Promise<void> => {
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() ?? "";
    if (finished && buffer) {
      parts.push(buffer);
      buffer = "";
    }
    for (const frame of parts) {
      const data = frame
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (data) await onData(data);
    }
  };
  while (true) {
    const read = await (async () => {
      try {
        return await reader.read();
      } catch {
        throw streamInterruptedError();
      }
    })();
    const { done, value } = read;
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    await consumeFrames(false);
  }
  buffer += decoder.decode();
  await consumeFrames(true);
}

export function createDeepSeekModel(options: CreateDeepSeekModelOptions): AgentModel {
  const apiKey = options.apiKey.trim();
  if (!apiKey) throw new Error("DeepSeek apiKey is required.");
  const baseUrl = (options.baseUrl?.trim() || DEFAULT_BASE_URL).replace(/\/$/, "");
  const model = options.model?.trim() || DEFAULT_MODEL;
  const requestTimeoutMs = options.requestTimeoutMs ?? 120_000;
  const fetch = options.fetch ?? globalThis.fetch;
  if (!Number.isInteger(requestTimeoutMs) || requestTimeoutMs < 1) {
    throw new Error("DeepSeek requestTimeoutMs must be a positive integer.");
  }

  return {
    async generate(input: AgentModelInput, stream: AgentModelStream) {
      const requestController = new AbortController();
      const abortFromCaller = (): void => requestController.abort(input.signal.reason);
      if (input.signal.aborted) abortFromCaller();
      else input.signal.addEventListener("abort", abortFromCaller, { once: true });
      const timeoutError = new AgentModelError(
        "model_timeout",
        "The model request timed out.",
        true,
      );
      const timeout = setTimeout(() => requestController.abort(timeoutError), requestTimeoutMs);
      try {
        let response: Response;
        try {
          response = await fetch(`${baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
              authorization: `Bearer ${apiKey}`,
              "content-type": "application/json",
              "x-agent-attempt-id": input.attemptId,
            },
            body: JSON.stringify({
              model,
              messages: requestMessages(input),
              tools: requestTools(input.context.toolCatalog),
              stream: true,
              stream_options: { include_usage: true },
              thinking: { type: input.thinkingSettings.thinkingMode },
              ...(input.thinkingSettings.thinkingMode === "enabled"
                ? { reasoning_effort: input.thinkingSettings.reasoningEffort }
                : {}),
            }),
            signal: requestController.signal,
          });
        } catch (error) {
          if (input.signal.aborted) throw input.signal.reason;
          if (requestController.signal.reason === timeoutError) throw timeoutError;
          if (error instanceof AgentModelError) throw error;
          throw new AgentModelError(
            "model_transport_error",
            "The model service could not be reached.",
            true,
          );
        }
        if (!response.ok) throw httpError(response.status);
        const contentType = response.headers
          .get("content-type")
          ?.split(";", 1)[0]
          ?.trim()
          .toLowerCase();
        if (contentType !== "text/event-stream" || !response.body) throw protocolError();

        let reasoning = "";
        let receivedReasoningContent = false;
        let reply = "";
        let finishReason: string | undefined;
        let usage: AgentModelUsage | undefined;
        let done = false;
        const toolCalls = new Map<number, AccumulatedToolCall>();
        try {
          await readSse(response.body, async (data) => {
            if (data === "[DONE]") {
              done = true;
              return;
            }
            let payload: unknown;
            try {
              payload = JSON.parse(data);
            } catch {
              throw protocolError();
            }
            if (!isRecord(payload) || !Array.isArray(payload.choices)) {
              throw protocolError();
            }
            if (payload.usage !== undefined && payload.usage !== null) {
              usage = usageFrom(payload.usage);
            }
            if (payload.choices.length === 0) return;
            const choice = payload.choices[0];
            if (!isRecord(choice) || !isRecord(choice.delta)) {
              throw protocolError();
            }
            const reasoningDelta = choice.delta.reasoning_content;
            if (reasoningDelta !== undefined && reasoningDelta !== null) {
              if (typeof reasoningDelta !== "string") throw protocolError();
              if (input.thinkingSettings.thinkingMode === "disabled") throw protocolError();
              receivedReasoningContent = true;
              reasoning += reasoningDelta;
              await stream.emit({ kind: "reasoning", text: reasoningDelta });
            }
            const contentDelta = choice.delta.content;
            if (contentDelta !== undefined && contentDelta !== null) {
              if (typeof contentDelta !== "string") throw protocolError();
              reply += contentDelta;
              await stream.emit({ kind: "assistant", text: contentDelta });
            }
            if (choice.delta.tool_calls !== undefined) {
              appendToolCallDeltas(choice.delta.tool_calls, toolCalls);
            }
            if (choice.finish_reason !== undefined && choice.finish_reason !== null) {
              if (typeof choice.finish_reason !== "string") throw protocolError();
              finishReason = choice.finish_reason;
            }
          });
        } catch (error) {
          if (input.signal.aborted) throw input.signal.reason;
          if (requestController.signal.reason === timeoutError) throw timeoutError;
          throw error;
        }
        if (!done) {
          throw streamInterruptedError();
        }
        if (finishReason === "tool_calls") {
          if (input.thinkingSettings.thinkingMode === "enabled" && !receivedReasoningContent) {
            throw protocolError();
          }
          return {
            status: "continue",
            ...(reasoning ? { reasoning } : {}),
            reply,
            toolCalls: completedToolCalls(toolCalls),
            ...(usage ? { usage } : {}),
          };
        }
        if (finishReason === "length") {
          return {
            status: "failed",
            error: {
              code: "model_output_limit",
              message: "The model response exceeded its output limit.",
            },
          };
        }
        if (finishReason === "content_filter") {
          return {
            status: "failed",
            error: {
              code: "model_content_filtered",
              message: "The model response was blocked by content filtering.",
            },
          };
        }
        if (finishReason === "insufficient_system_resource") {
          throw new AgentModelError(
            "model_service_unavailable",
            "The model service is temporarily unavailable.",
            true,
          );
        }
        if (finishReason !== "stop") throw protocolError();
        return {
          status: "completed",
          ...(reasoning ? { reasoning } : {}),
          reply,
          ...(usage ? { usage } : {}),
        };
      } finally {
        clearTimeout(timeout);
        input.signal.removeEventListener("abort", abortFromCaller);
      }
    },
  };
}
