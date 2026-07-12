import { createAgentRuntimeClient } from "@ek-aiot/2d-editor-agent-runtime/client";
import type { AgentRuntimeClient as VueAgentRuntimeClient } from "@ek-aiot/2d-editor";
import type {
  AgentCanvasTarget,
  AgentContextBudgetPolicy,
  AgentContextRedactionPolicy,
  AgentDeviceInfoValidationPolicy,
  AgentRuntimeClient,
  AgentSafeSummaryBudgetPolicy,
} from "@ek-aiot/2d-editor-core";
import type { ReactEditorShellProps } from "@ek-aiot/2d-editor-react";

const agentRuntime = createAgentRuntimeClient({ endpoint: "/api/agent/propose" });

const injectedRuntime: AgentRuntimeClient = agentRuntime;
const vueRuntime: VueAgentRuntimeClient = agentRuntime;

const agentTarget = {
  kind: "rect",
  rect: { x: 0, y: 0, width: 1024, height: 768 },
} satisfies AgentCanvasTarget;

const redactionPolicy = {
  customerIdentifier: "mask",
  siteIdentifier: "mask",
  assetIdentifier: "mask",
  nodeName: "mask",
  deviceId: "mask",
  deviceName: "mask",
} satisfies AgentContextRedactionPolicy;

const contextBudgetPolicy = {
  maxWritableNodes: 16,
  maxReadonlyContextNodes: 24,
  maxAffectedPipes: 24,
  maxMaterials: 40,
  maxExtraContextItems: 8,
  maxSafeContextChars: 12_000,
} satisfies Partial<AgentContextBudgetPolicy>;

const safeSummaryBudgetPolicy = {
  maxTimelineSummaryChars: 220,
  maxToolInputSummaryChars: 180,
  maxToolOutputSummaryChars: 180,
} satisfies Partial<AgentSafeSummaryBudgetPolicy>;

const deviceInfoPolicy = {
  deviceIdMaxLength: 48,
  deviceNameMaxLength: 96,
  deviceIdPattern: /^[A-Za-z0-9_.:-]+$/,
} satisfies Partial<AgentDeviceInfoValidationPolicy>;

const vueShellAgentProps = {
  agentRuntime: vueRuntime,
  agentTarget,
  agentContextRedactionPolicy: redactionPolicy,
  agentContextBudgetPolicy: contextBudgetPolicy,
  agentSafeSummaryBudgetPolicy: safeSummaryBudgetPolicy,
  agentDeviceInfoPolicy: deviceInfoPolicy,
} satisfies {
  agentRuntime: VueAgentRuntimeClient | null;
  agentTarget: AgentCanvasTarget;
  agentContextRedactionPolicy: AgentContextRedactionPolicy;
  agentContextBudgetPolicy: Partial<AgentContextBudgetPolicy>;
  agentSafeSummaryBudgetPolicy: Partial<AgentSafeSummaryBudgetPolicy>;
  agentDeviceInfoPolicy: Partial<AgentDeviceInfoValidationPolicy>;
};

const reactShellAgentProps = {
  agentRuntime: injectedRuntime,
  agentTarget,
  agentContextRedactionPolicy: redactionPolicy,
  agentContextBudgetPolicy: contextBudgetPolicy,
  agentSafeSummaryBudgetPolicy: safeSummaryBudgetPolicy,
  agentDeviceInfoPolicy: deviceInfoPolicy,
} satisfies Pick<
  ReactEditorShellProps,
  | "agentRuntime"
  | "agentTarget"
  | "agentContextRedactionPolicy"
  | "agentContextBudgetPolicy"
  | "agentSafeSummaryBudgetPolicy"
  | "agentDeviceInfoPolicy"
>;

const noAgentVueProps = {
  agentRuntime: null,
} satisfies { agentRuntime: VueAgentRuntimeClient | null };

const noAgentReactProps = {
  agentRuntime: null,
} satisfies Pick<ReactEditorShellProps, "agentRuntime">;

void vueShellAgentProps;
void reactShellAgentProps;
void noAgentVueProps;
void noAgentReactProps;
