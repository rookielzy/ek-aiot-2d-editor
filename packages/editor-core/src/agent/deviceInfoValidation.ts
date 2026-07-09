import type { EditorDocument } from "../types/schema";

import type { AgentValidationIssue } from "./types";

export interface AgentDeviceInfoValidationPolicy {
  deviceIdMaxLength: number;
  deviceNameMaxLength: number;
  deviceIdPattern: RegExp;
}

export interface AgentDeviceInfoValue {
  deviceId: string;
  deviceName: string;
}

export type ValidateAgentDeviceInfoResult =
  | { ok: true; value: AgentDeviceInfoValue }
  | { ok: false; issues: AgentValidationIssue[] };

export const defaultAgentDeviceInfoValidationPolicy: AgentDeviceInfoValidationPolicy = {
  deviceIdMaxLength: 64,
  deviceNameMaxLength: 120,
  deviceIdPattern: /^[A-Za-z0-9_.:-]+$/,
};

function resolvePolicy(
  policy: Partial<AgentDeviceInfoValidationPolicy> | undefined,
): AgentDeviceInfoValidationPolicy {
  return {
    ...defaultAgentDeviceInfoValidationPolicy,
    ...policy,
  };
}

function deviceIssue(params: {
  code?: AgentValidationIssue["code"];
  path: string;
  safeSummary: string;
  expected?: string;
  received?: string;
}): AgentValidationIssue {
  return {
    code: params.code ?? "device_info_invalid",
    severity: "error",
    path: params.path,
    safeSummary: params.safeSummary,
    expected: params.expected,
    received: params.received,
  };
}

export function validateAgentDeviceInfo(params: {
  document: EditorDocument;
  deviceId: string;
  deviceName: string;
  targetNodeId?: string;
  targetRefKey?: string;
  assignedDeviceIds?: ReadonlyMap<string, string>;
  policy?: Partial<AgentDeviceInfoValidationPolicy>;
  path?: string;
}): ValidateAgentDeviceInfoResult {
  const policy = resolvePolicy(params.policy);
  const path = params.path ?? "deviceInfo";
  const deviceId = params.deviceId.trim();
  const deviceName = params.deviceName.trim();
  const issues: AgentValidationIssue[] = [];

  if (deviceId.length === 0) {
    issues.push(
      deviceIssue({
        path: `${path}.deviceId`,
        expected: "non-empty device id",
        received: "blank",
        safeSummary: "Device id must not be blank.",
      }),
    );
  }
  if (deviceName.length === 0) {
    issues.push(
      deviceIssue({
        path: `${path}.deviceName`,
        expected: "non-empty device name",
        received: "blank",
        safeSummary: "Device name must not be blank.",
      }),
    );
  }
  if (deviceId.length > policy.deviceIdMaxLength) {
    issues.push(
      deviceIssue({
        path: `${path}.deviceId`,
        expected: `at most ${policy.deviceIdMaxLength} characters`,
        received: `${deviceId.length}`,
        safeSummary: "Device id is too long.",
      }),
    );
  }
  if (deviceName.length > policy.deviceNameMaxLength) {
    issues.push(
      deviceIssue({
        path: `${path}.deviceName`,
        expected: `at most ${policy.deviceNameMaxLength} characters`,
        received: `${deviceName.length}`,
        safeSummary: "Device name is too long.",
      }),
    );
  }
  if (deviceId.length > 0 && !policy.deviceIdPattern.test(deviceId)) {
    issues.push(
      deviceIssue({
        path: `${path}.deviceId`,
        expected: "ASCII letters, digits, _, -, . or :",
        received: deviceId,
        safeSummary: "Device id contains unsupported characters.",
      }),
    );
  }

  for (const node of params.document.nodes) {
    if (params.targetNodeId && node.id === params.targetNodeId) continue;
    const existing = node.businessData.deviceInfo;
    if (!existing.isBound || existing.deviceId !== deviceId) continue;
    issues.push(
      deviceIssue({
        code: "device_id_duplicate",
        path: `${path}.deviceId`,
        received: deviceId,
        safeSummary: `Device id "${deviceId}" is already assigned to another node.`,
      }),
    );
    break;
  }

  const assignedTo = params.assignedDeviceIds?.get(deviceId);
  if (assignedTo && assignedTo !== params.targetRefKey) {
    issues.push(
      deviceIssue({
        code: "device_id_duplicate",
        path: `${path}.deviceId`,
        received: deviceId,
        safeSummary: `Device id "${deviceId}" is assigned more than once in this proposal.`,
      }),
    );
  }

  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, value: { deviceId, deviceName } };
}
