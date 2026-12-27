import type {
  DataDeviceReadResult,
  DeviceLookup,
  DocumentCommand,
  DocumentCommandExecutionResult,
  MotionBatchAction,
  MotionRow,
  SimulationRow,
  StageHandle,
} from "@ek-aiot/2d-editor-core";

export type MotionManagerTabId = "rules" | "library" | "orchestration" | "audit";

export type CopyWizardRequest =
  | { readonly action: "copy"; readonly object: string; readonly nodeId: string }
  | { readonly action: "applyEntry"; readonly object: string; readonly entryId: string }
  | {
      readonly action: "publish";
      readonly object: string;
      readonly entryId: string;
      readonly nodeId: string;
    };

export type OrchestrationJumpTarget =
  | { readonly section: "scene"; readonly nodeId?: string; readonly nonce: number }
  | { readonly section: "travel"; readonly nodeId?: string; readonly nonce: number }
  | { readonly section: "sequence"; readonly nodeId?: string; readonly nonce: number };

export interface MotionManagerDataAdapter {
  readonly fetchDevices?: (
    connectionId: string,
    signal: AbortSignal,
  ) => Promise<DataDeviceReadResult<"deviceList">> | undefined;
  readonly lookupDevice: DeviceLookup;
  readonly inspectMotion?: (
    nodeId: string,
  ) => ReturnType<NonNullable<StageHandle["inspectMotion"]>>;
  readonly setProcessTrace?: StageHandle["setProcessTrace"];
  readonly getSimulationRows?: () => SimulationRow[];
  readonly executeCommand: (
    command: DocumentCommand,
  ) => DocumentCommandExecutionResult["status"] | undefined;
  readonly applyBatch: (
    keys: string[],
    action: MotionBatchAction,
  ) => DocumentCommandExecutionResult["status"] | undefined;
}

export function motionRowBadgeVariant(
  status: MotionRow["status"],
): "live" | "secondary" | "outline" | "pending" | "error" {
  switch (status) {
    case "active":
      return "live";
    case "enabled":
      return "secondary";
    case "disabled":
      return "outline";
    case "pending":
      return "pending";
    case "error":
      return "error";
  }
}

export function formatWorkbenchMessage(
  template: string,
  params: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : `{${key}}`,
  );
}
