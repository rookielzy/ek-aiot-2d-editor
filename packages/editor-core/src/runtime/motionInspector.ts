import { operators } from "./conditions";
import type { MotionReport } from "./motionDiagnostics";
import type { StageHandle } from "../stage/createStage/publicTypes";

export const zh: Record<string, string> = {
  illustration: "示意",
  body: "主体",
  impeller: "叶轮",
  marker: "状态标记",
  valve: "阀柄",
  all: "全部满足",
  any: "任一满足",
  not: "取反",
  design: "设计态",
  simulation: "模拟",
  live: "实时",
  disabled: "已禁用",
  missingPart: "缺少部件",
  delayed: "条件延迟",
  degraded: "数据质量下降",
  waiting: "等待首包",
  paused: "暂停",
  playing: "播放中",
  positioned: "已到位",
  stopped: "停止",
  completed: "已完成",
  running: "运行",
  empty: "空值",
  ok: "正常",
  overridden: "被覆盖",
  priority: "优先级",
  order: "同级顺序",
  active: "生效",
  unmatched: "未命中",
  won: "胜出",
  parameter: "参数",
  feedback: "反馈",
  direction: "方向",
  condition: "条件",
  style: "样式",
  bad: "质量差",
  expired: "过期",
  authPaused: "授权暂停",
  interrupted: "已中断",
  missingField: "缺字段",
  missingDevice: "缺设备",
  offline: "离线",
  full: "正常播放",
  reduced: "减少运动",
  static: "静态",
  hold: "保持",
  stop: "停播",
  restore: "恢复",
  alert: "异常",
  substitute: "替代",
  wrongType: "类型错误",
  hidden: "不可见",
  ambiguous: "来源不明",
};
export function describeMotion(report: MotionReport, en: boolean) {
  const label = (key: string) =>
    en ? key.replace(/([A-Z])/g, " $1").toLowerCase() : (zh[key] ?? key);
  const field = (i: MotionReport["styles"][number]["field"]) =>
    [
      label(i.slot),
      i.origin,
      i.sourceId,
      i.device?.connectionId,
      i.device?.deviceId,
      i.propertyId,
      i.sampledAt !== undefined && (en ? "Sample " : "采样 ") + i.sampledAt,
      i.receivedAt !== undefined && (en ? "Received " : "接收 ") + i.receivedAt,
      label(i.quality),
      i.visible ? JSON.stringify(i.value) : label("hidden"),
    ]
      .filter(Boolean)
      .join(" · ");
  const r = report.rotation;
  const lines = [
    report.id +
      " · " +
      label(report.source) +
      " · " +
      label(report.mode) +
      (report.paused ? " · " + label("paused") : ""),
  ];
  const states: string[] = [];
  if (r) {
    states.push(
      label(r.playback),
      label(r.status),
      ...r.inputs.map((i) => i.propertyId + " " + label(i.quality)),
    );
    lines.push(
      label(r.target) + " · " + (en ? "Rotation" : "旋转") + " · " + label(r.status),
      ...r.inputs.map(field),
    );
    if (r.feedback) lines.push(label("feedback") + " → " + label(r.feedback));
    if (r.feedbackFallback)
      lines.push(
        label("feedback") +
          " · " +
          label(r.feedbackFallback) +
          (r.feedbackFallback === "substitute" && r.effectiveFeedback
            ? " → " + label(r.effectiveFeedback)
            : ""),
      );
    if (r.playback !== r.status) lines.push(label(r.playback));
    for (const { path, field, op, result } of r.conditions ?? []) {
      const operator =
        op === "all" || op === "any" || op === "not" ? label(op) : operators[op][en ? 1 : 0];
      const line = [path, field, operator, result === null ? "?" : result ? "✓" : "✗"]
        .filter(Boolean)
        .join(" · ");
      lines.push(line);
      states.push(path + " " + (result === null ? "?" : result ? "✓" : "✗"));
    }
    if (r.parameterIssue) lines.push(label("parameter") + " · " + label(r.parameterIssue));
    if (r.fallback) lines.push(label("parameter") + " · " + label(r.fallback));
    if (r.parameter)
      lines.push(
        r.parameter.source +
          " → " +
          (r.parameter.value ?? "—") +
          " " +
          r.parameter.target +
          (r.parameter.clamped ? (en ? " (clamped)" : "（限幅）") : ""),
      );
    if (r.direction)
      lines.push(
        r.direction.source +
          " → " +
          (r.direction.value ?? "—") +
          " " +
          (r.direction.direction ?? ""),
      );
    if (r.degrees !== undefined && r.elapsedMs === undefined)
      lines.push(r.degrees.toFixed(1) + "°");
    if (r.elapsedMs !== undefined)
      lines.push(
        Math.round(r.elapsedMs) +
          " ms" +
          (r.degrees === undefined ? "" : " · " + r.degrees.toFixed(1) + "°"),
      );
  }
  for (const s of report.styles) {
    states.push(s.name + " " + label(s.status));
    lines.push(
      s.name +
        " [" +
        s.id +
        "] · " +
        label("priority") +
        " " +
        s.priority +
        " · " +
        label(s.status),
      field(s.field),
      ...s.decisions.map(
        (d) => d.property + " → " + d.final + " · " + label(d.reason) + " · " + d.winner,
      ),
    );
  }
  const links: { field: string; name: string; label: string }[] = [];
  for (const slot of ["feedback", "parameter", "direction", "condition"] as const) {
    const i = r?.inputs.find((item) => item.slot === slot);
    if (!i) continue;
    links.push({
      field:
        slot === "condition"
          ? "rotationDriver"
          : slot === "direction"
            ? "directionSource"
            : slot + "Field",
      name: "locateInput-" + slot,
      label: (en ? "Locate " : "定位 ") + label(slot) + " · " + i.propertyId,
    });
    if (slot === "feedback" || slot === "parameter") {
      const reason = slot === "feedback" ? r?.feedbackIssue : r?.parameterIssue;
      links.push({
        field: slot + "-" + (reason ?? "empty"),
        name: "locatePolicy-" + slot,
        label: label(slot) + (en ? " fallback" : "失效策略"),
      });
    }
  }
  return { text: lines.join("\n"), state: states.join(" · "), links };
}
export type InspectorView = {
  links: ReturnType<typeof describeMotion>["links"];
  report: MotionReport;
  text: string;
  recent: string[];
};
export function observeMotion(
  stage: Pick<StageHandle, "inspectMotion">,
  id: string,
  en: boolean,
  update: (view: InspectorView | undefined) => void,
) {
  const recent: string[] = [];
  let last = "";
  function sample() {
    const report = stage.inspectMotion?.(id);
    if (!report) return update(undefined);
    const { text, state, links } = describeMotion(report, en);
    if (last !== state) {
      recent.unshift(new Date().toLocaleTimeString() + " · " + state);
      recent.length = Math.min(recent.length, 12);
      last = state;
    }
    update({ report, text, links, recent: [...recent] });
  }
  sample();
  const timer = setInterval(sample, 250);
  return () => clearInterval(timer);
}
