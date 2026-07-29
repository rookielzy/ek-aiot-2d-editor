import type {
  CanvasPlanningProjection,
  PlanningCapabilities,
  PlanCompilerFeedback,
} from "@ek-aiot/2d-editor-agent";

export type SerializableMessage = {
  readonly role: "user" | "assistant";
  readonly content: string;
};

export type NormalizedCanvasIntent = {
  readonly summary: string;
  readonly requestedOperations: readonly string[];
  readonly targetNodeIds: readonly string[];
};

export type RequirementInput = {
  readonly userMessage: string;
  readonly conversation: readonly SerializableMessage[];
  readonly projection: CanvasPlanningProjection;
  readonly capabilities: PlanningCapabilities;
};

export type RequirementResult =
  | { readonly status: "ready"; readonly intent: NormalizedCanvasIntent }
  | {
      readonly status: "clarification";
      readonly intent: NormalizedCanvasIntent;
      readonly question: { readonly id: string; readonly prompt: string };
    };

export type PlanningInput = {
  readonly planningSessionId: string;
  readonly conversation: readonly SerializableMessage[];
  readonly normalizedIntent: NormalizedCanvasIntent;
  readonly projection: CanvasPlanningProjection;
  readonly capabilities: PlanningCapabilities;
  readonly previousPlan: unknown | null;
  readonly compilerFeedback: PlanCompilerFeedback | null;
  readonly repairAttempt: number;
};

export type ProviderCapabilities = {
  readonly toolCalls: boolean;
  readonly jsonOutput: boolean;
  readonly strictToolCalls: boolean;
};

export interface PlanningModelPort {
  readonly providerId: string;
  readonly modelId: string;
  probeCapabilities(signal: AbortSignal): Promise<ProviderCapabilities>;
  analyzeRequirements(input: RequirementInput, signal: AbortSignal): Promise<RequirementResult>;
  proposePlan(input: PlanningInput, signal: AbortSignal): Promise<unknown>;
}

export type DeepSeekTransportToolCall = {
  readonly name: string;
  readonly arguments: unknown;
};

export type DeepSeekTransportRequest = {
  readonly model: string;
  readonly purpose: "requirements" | "plan" | "repair" | "probe-tool" | "probe-json";
  readonly thinking: "enabled" | "disabled";
  readonly outputMode: "json" | "plan-tool";
  readonly strictToolCall: boolean;
  readonly messages: readonly { readonly role: "system" | "user"; readonly content: string }[];
  readonly signal: AbortSignal;
};

export type DeepSeekTransportResponse = {
  readonly content: string;
  readonly toolCalls: readonly DeepSeekTransportToolCall[];
};

export interface DeepSeekTransport {
  invoke(request: DeepSeekTransportRequest): Promise<DeepSeekTransportResponse>;
}
