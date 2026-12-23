import { simulationKinds, type ScenarioFrame, type ScenarioInput } from "../types/scenario";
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
    cycles: "完成周期",
    progress: "达到进度 (%)",
    condition: "等待条件",
    event: "等待事件",
    signal: "信号名",
    repeats: "周期数 (0 无限)",
    timeout: "超时 ms (0 不限)",
    onTimeout: "超时处理",
    continue: "继续",
    timedOut: "演示超时",
    timeoutStop: "超时将先于触发，演示会停止",
    unreachable: "等待不可达",
    openEnded: "等待或循环",
    sequence: "演示编排",
    target: "对象",
    after: "前一步",
    root: "从头开始",
    relation: "关系",
    same: "同时",
    afterStart: "开始后",
    finish: "完成后",
    delay: "延迟 (ms)",
    duration: "持续 (ms)",
    saveStep: "记录对象模拟值",
    retime: "只更新时序",
    removeStep: "删除步骤",
    stopSequence: "停止演示",
    paused: "已暂停",
    resume: "继续演示",
    playing: "演示中",
    completed: "自然完成",
    stopped: "已停止",
    interrupted: "异常中断",
    cycle: "循环依赖",
    input: "输入已失效",
    timeError: "时间无效",
    missingStep: "缺少步骤",
    scenario: "场景名称",
    load: "新场景",
    record: "记录或替换帧",
    save: "保存场景",
    play: "播放",
    pause: "暂停",
    reset: "复位",
    seek: "定位",
    time: "时间 (ms)",
    rate: "倍率",
    excluded: "样例不会保存",
    start: "模拟工况",
    stop: "模拟中 · 退出",
    sample: "取最近样例",
    unavailable: "暂无样例",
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
    cycles: "Completed cycles",
    progress: "Progress (%)",
    condition: "Wait for condition",
    event: "Wait for event",
    signal: "Signal name",
    repeats: "Cycles (0 infinite)",
    timeout: "Timeout ms (0 unlimited)",
    onTimeout: "On timeout",
    continue: "Continue",
    timedOut: "Demo timed out",
    timeoutStop: "Timeout stops playback before this step",
    unreachable: "Unreachable wait",
    openEnded: "Waiting or looping",
    sequence: "Demo sequence",
    target: "Target",
    after: "Predecessor",
    root: "From beginning",
    relation: "Relation",
    same: "Together",
    afterStart: "After start",
    finish: "After finish",
    delay: "Delay (ms)",
    duration: "Duration (ms)",
    saveStep: "Capture target inputs",
    retime: "Update timing only",
    removeStep: "Remove step",
    stopSequence: "Stop demo",
    paused: "Paused",
    resume: "Resume demo",
    playing: "Playing",
    completed: "Completed",
    stopped: "Stopped",
    interrupted: "Interrupted",
    cycle: "Dependency cycle",
    input: "Invalid inputs",
    timeError: "Invalid timing",
    missingStep: "Missing step",
    scenario: "Scenario name",
    load: "New scenario",
    record: "Record or replace frame",
    save: "Save scenario",
    play: "Play",
    pause: "Pause",
    reset: "Reset",
    seek: "Seek",
    time: "Time (ms)",
    rate: "Rate",
    excluded: "Sample excluded",
    start: "Simulate inputs",
    stop: "Simulating · Exit",
    sample: "Use latest sample",
    unavailable: "No sample available",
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
export { simulationKinds };
export function captureScenarioFrame(at: number, rows: SimulationRow[]): ScenarioFrame {
  return {
    at,
    inputs: rows
      .filter((row) => !row.sampled)
      .map(({ source: { connectionId, deviceId, propertyId }, kind, value }) => ({
        connectionId,
        deviceId,
        propertyId,
        kind: kind === "number" && value === null ? "empty" : kind,
        value,
      })),
  };
}

export function restoreScenarioRows(
  rows: SimulationRow[],
  inputs: readonly ScenarioInput[],
): SimulationRow[] {
  const key = ({ connectionId, deviceId, propertyId }: BindingSource) =>
    JSON.stringify([connectionId, deviceId, propertyId]);
  const bySource = new Map(inputs.map((input) => [key(input), input]));
  return rows.map((row) => {
    const input = bySource.get(key(row.source));
    return {
      ...row,
      kind: input?.kind ?? "missing",
      value: input?.value ?? null,
      sampled: false,
      unavailable: false,
    };
  });
}
type Kind = (typeof simulationKinds)[number];
export interface SimulationRow {
  source: BindingSource;
  label: string;
  kind: Kind;
  value: BindingRuntimeValue;
  sampled?: boolean;
  sample?: BindingRuntimeValue;
  unavailable?: boolean;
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
    if (row.sample === undefined) return { ...row, unavailable: true };
    const value = row.sample;
    return {
      ...row,
      sampled: true,
      unavailable: false,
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
  return { ...row, sampled: false, kind, value, unavailable: false };
}
export function simulationFrame(
  snapshot: ProjectDataSourceRuntimeValuesInput["snapshot"],
  rows: SimulationRow[],
) {
  return projectScenarioInputs(
    snapshot,
    rows.map(({ source, kind, value }) => ({ ...source, kind, value })),
  );
}
export function projectScenarioInputs(
  snapshot: ProjectDataSourceRuntimeValuesInput["snapshot"],
  inputs: readonly ScenarioInput[],
) {
  return projectSimulation(
    snapshot,
    inputs.map(({ kind, value, ...source }) => ({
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

export function simulationRange(row: SimulationRow) {
  const value = Number(row.value);
  return { min: Math.min(0, value), max: Math.max(100, value), step: "any" };
}
export function simulationSelection(row: SimulationRow) {
  return row.kind === "boolean"
    ? String(row.value)
    : row.choices.findIndex((choice) => choice.value === row.value);
}
export function updateSimulationRow(
  rows: SimulationRow[],
  index: number,
  kind: Kind | "sample",
  raw: string | undefined,
  read: () => SimulationRow[],
) {
  const current = kind === "sample" ? read()[index] : undefined;
  return rows.map((row, i) =>
    i !== index
      ? row
      : changeSimulation(
          current ? { ...row, sample: current.sample, choices: current.choices } : row,
          kind,
          raw,
        ),
  );
}
