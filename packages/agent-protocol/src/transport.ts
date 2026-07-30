import type {
  AgentCapabilities,
  AgentCommand,
  AgentCommandAcceptance,
  AgentStreamItem,
} from "./schemas";

export type AgentCapabilityRequirements = AgentCapabilities;

export interface AgentEventSubscriptionRequest {
  documentRef: string;
  afterCursor?: string;
}

export interface AgentEventSubscriber {
  onItem(item: unknown): void;
  onError(error: unknown): void;
}

export interface AgentEventSubscription {
  unsubscribe(): void;
}

export interface AgentTransport {
  negotiateCapabilities(requirements: AgentCapabilityRequirements): Promise<unknown>;
  sendCommand(command: AgentCommand): Promise<AgentCommandAcceptance>;
  subscribe(
    request: AgentEventSubscriptionRequest,
    subscriber: AgentEventSubscriber,
  ): AgentEventSubscription;
}

export type { AgentStreamItem };
