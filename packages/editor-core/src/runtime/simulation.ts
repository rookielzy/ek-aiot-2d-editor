import type { BindingRuntimeValue, BindingSource } from "../types/runtime";
import {
  discoverDeviceRealtimeProperties,
  sampleReadings,
  projectSimulation,
  type ProjectDataSourceRuntimeValuesInput,
} from "../data-sources/runtime-bridge";
import type { CoreDataService } from "../data-sources/service";
import { collectRequiredBindingSources } from "./requiredBindingKeys";

export const simulationLabels = {
  "zh-CN": {
    start: "模拟工况",
    stop: "模拟中 · 退出",
    sample: "取最近样例",
    number: "数值",
    boolean: "布尔",
    string: "字符串",
    enum: "枚举",
    missing: "缺项",
    empty: "空值",
    expired: "过期",
    offline: "离线",
    bad: "异常",
    monitoring: "生产监控",
    process: "工艺展示",
    training: "培训演示",
    mixed: "混合场景",
  },
  "en-US": {
    start: "Simulate inputs",
    stop: "Simulating · Exit",
    sample: "Use latest sample",
    number: "Number",
    boolean: "Boolean",
    string: "String",
    enum: "Enum",
    missing: "Missing",
    empty: "Null",
    expired: "Expired",
    offline: "Offline",
    bad: "Bad",
    monitoring: "Production",
    process: "Process",
    training: "Training",
    mixed: "Mixed",
  },
};
export const simulationKinds = [
  "number",
  "boolean",
  "string",
  "enum",
  "missing",
  "empty",
  "expired",
  "offline",
  "bad",
] as const;
type Kind = (typeof simulationKinds)[number];
export interface SimulationRow {
  source: BindingSource;
  label: string;
  kind: Kind;
  value: BindingRuntimeValue;
  sample?: BindingRuntimeValue;
  choices: readonly { value: BindingRuntimeValue; desc: string }[];
}
export function simulationRows(
  input: ProjectDataSourceRuntimeValuesInput,
  service: Pick<CoreDataService, "getDeviceRealtimeState" | "getEditRealtimeSample">,
): SimulationRow[] {
  const getRealtimeState = (id: string) => {
    const state = service.getDeviceRealtimeState(id);
    return state.status === "ready" ? state : service.getEditRealtimeSample(id);
  };
  const sampleFor = sampleReadings({ ...input, getRealtimeState });
  return collectRequiredBindingSources(input.snapshot).map((source) => {
    const { connectionId, deviceId, propertyId } = source;
    const device = getRealtimeState(connectionId)?.records.find((d) => d.deviceId === deviceId);
    const field =
      device && discoverDeviceRealtimeProperties(device).find((f) => f.key === propertyId);
    const sample = sampleFor(source);
    return {
      source,
      label: [connectionId, deviceId, propertyId].join(" / "),
      kind: "number",
      value: 0,
      sample,
      choices: field?.enumEntries ?? [],
    };
  });
}
export function changeSimulation(
  row: SimulationRow,
  kind: Kind | "sample",
  raw?: string,
): SimulationRow {
  if (kind === "sample") {
    const value = row.sample ?? null;
    return {
      ...row,
      value,
      kind:
        value === null
          ? "empty"
          : typeof value === "number"
            ? "number"
            : typeof value === "boolean"
              ? "boolean"
              : "string",
    };
  }
  const value =
    kind === "number"
      ? raw === ""
        ? null
        : Number(raw ?? 0)
      : kind === "string"
        ? (raw ?? "")
        : kind === "boolean"
          ? raw === "true"
          : kind === "enum"
            ? (row.choices[Number(raw ?? 0)]?.value ?? null)
            : null;
  return { ...row, kind, value };
}
export function simulationFrame(
  snapshot: ProjectDataSourceRuntimeValuesInput["snapshot"],
  rows: SimulationRow[],
) {
  return projectSimulation(
    snapshot,
    rows.map(({ source, kind, value }) => ({
      ...source,
      value,
      issue:
        kind === "offline"
          ? "interrupted"
          : kind === "missing"
            ? "missingField"
            : kind === "expired" || kind === "bad"
              ? kind
              : undefined,
    })),
  );
}
