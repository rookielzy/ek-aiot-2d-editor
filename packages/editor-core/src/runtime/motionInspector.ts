import type { ReadonlyEditorDocument } from "../commands/types";
import { operators } from "./conditions";
import type { MotionReport } from "./motionDiagnostics";
import type { StageHandle } from "../stage/createStage/publicTypes";

export type DiagnosticBadgeTone = "live" | "simulated" | "pending" | "error" | "secondary";

export interface DiagnosticLocateLink {
  readonly field: string;
  readonly name: string;
  readonly label: string;
  readonly slot: "feedback" | "parameter" | "direction" | "condition";
  readonly kind: "input" | "policy";
}

export interface DiagnosticInputItem {
  readonly slot: "feedback" | "parameter" | "condition" | "direction" | "style";
  readonly slotLabel: string;
  readonly origin: string;
  readonly originLabel: string;
  readonly sourceId?: string;
  readonly devicePath: string;
  readonly propertyId: string;
  readonly quality: string;
  readonly qualityLabel: string;
  readonly qualityVariant: DiagnosticBadgeTone;
  readonly visible: boolean;
  readonly rawValueText: string;
  readonly sampledAt?: string | number;
  readonly receivedAt?: string | number;
}

export interface DiagnosticConditionItem {
  readonly path: string;
  readonly field?: string;
  readonly operatorLabel: string;
  readonly result: boolean | null;
  readonly resultSymbol: "✓" | "✗" | "?";
  readonly resultVariant: DiagnosticBadgeTone;
}

export interface DiagnosticRotationView {
  readonly target: string;
  readonly targetLabel: string;
  readonly status: string;
  readonly statusLabel: string;
  readonly statusVariant: DiagnosticBadgeTone;
  readonly playback: string;
  readonly playbackLabel: string;
  readonly hasIssue: boolean;
  readonly elapsedText?: string;
  readonly degreesText?: string;
  readonly inputs: readonly DiagnosticInputItem[];
  readonly conditions: readonly DiagnosticConditionItem[];
  readonly feedbackSummary?: {
    readonly resultLabel?: string;
    readonly issueLabel?: string;
    readonly fallbackLabel?: string;
    readonly effectiveLabel?: string;
  };
  readonly parameterSummary?: {
    readonly source: string;
    readonly target: string;
    readonly valueText: string;
    readonly clamped: boolean;
    readonly issueLabel?: string;
    readonly fallbackLabel?: string;
  };
  readonly directionSummary?: {
    readonly source: string;
    readonly valueText: string;
    readonly directionLabel?: string;
  };
  readonly locateLinks: readonly DiagnosticLocateLink[];
  readonly primaryBindingField?: string;
}

export interface DiagnosticStyleDecisionItem {
  readonly property: string;
  readonly finalValue: string;
  readonly reason: string;
  readonly reasonLabel: string;
  readonly winner: string;
  readonly isWinner: boolean;
  readonly colorSwatch?: string;
}

export interface DiagnosticStyleRuleView {
  readonly id: string;
  readonly index: number;
  readonly name: string;
  readonly priority: number;
  readonly status: string;
  readonly statusLabel: string;
  readonly statusVariant: DiagnosticBadgeTone;
  readonly hasIssue: boolean;
  readonly field: DiagnosticInputItem;
  readonly decisions: readonly DiagnosticStyleDecisionItem[];
}

export interface MotionDiagnosticsStructuredView {
  readonly nodeId: string;
  readonly source: MotionReport["source"];
  readonly sourceLabel: string;
  readonly sourceBadgeVariant: DiagnosticBadgeTone;
  readonly mode: MotionReport["mode"];
  readonly modeLabel: string;
  readonly paused: boolean;
  readonly activeEffects: readonly string[];
  readonly hasIssues: boolean;
  readonly issueCount: number;
  readonly rotation?: DiagnosticRotationView;
  readonly styles: readonly DiagnosticStyleRuleView[];
}

export interface CanvasDiagnosticIssueSummary {
  readonly diagnosticNodeIds: readonly string[];
  readonly issueCount: number;
  readonly firstIssueNodeId: string | null;
}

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

const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function diagnosticLabel(key: string, en: boolean): string {
  return en ? key.replace(/([A-Z])/g, " $1").toLowerCase() : (zh[key] ?? key);
}

function qualityTone(quality: string): DiagnosticBadgeTone {
  if (quality === "ok") return "live";
  if (quality === "waiting") return "pending";
  return "error";
}

function statusTone(status: string): DiagnosticBadgeTone {
  if (
    status === "active" ||
    status === "playing" ||
    status === "running" ||
    status === "positioned"
  ) {
    return "live";
  }
  if (status === "degraded" || status === "missingPart" || status === "alert") {
    return "error";
  }
  if (
    status === "waiting" ||
    status === "delayed" ||
    status === "overridden" ||
    status === "paused"
  ) {
    return "pending";
  }
  return "secondary";
}

function sourceTone(source: MotionReport["source"]): DiagnosticBadgeTone {
  if (source === "live") return "live";
  if (source === "simulation" || source === "illustration") return "simulated";
  return "secondary";
}

function projectInputItem(
  item: MotionReport["styles"][number]["field"],
  en: boolean,
): DiagnosticInputItem {
  const devicePath = [item.device?.connectionId, item.device?.deviceId, item.propertyId]
    .filter(Boolean)
    .join(" / ");
  const rawValueText = item.visible
    ? item.value === undefined
      ? "—"
      : JSON.stringify(item.value)
    : diagnosticLabel("hidden", en);
  return {
    slot: item.slot,
    slotLabel: diagnosticLabel(item.slot, en),
    origin: item.origin,
    originLabel: diagnosticLabel(item.origin, en),
    sourceId: item.sourceId,
    devicePath: devicePath || item.propertyId || "—",
    propertyId: item.propertyId,
    quality: item.quality,
    qualityLabel: diagnosticLabel(item.quality, en),
    qualityVariant: qualityTone(item.quality),
    visible: item.visible,
    rawValueText,
    sampledAt: item.sampledAt,
    receivedAt: item.receivedAt,
  };
}

function isRotationReportProblematic(rotation: NonNullable<MotionReport["rotation"]>): boolean {
  if (rotation.status === "degraded" || rotation.status === "missingPart") return true;
  if (rotation.feedbackIssue || rotation.parameterIssue) return true;
  return rotation.inputs.some((i) => i.quality !== "ok" && i.quality !== "waiting");
}

function isStyleReportProblematic(style: MotionReport["styles"][number]): boolean {
  return style.status === "degraded";
}

export function projectMotionDiagnosticsView(
  report: MotionReport,
  locale: "zh-CN" | "en-US",
): MotionDiagnosticsStructuredView {
  const en = locale !== "zh-CN";
  const label = (key: string) => diagnosticLabel(key, en);
  let issueCount = 0;

  let rotation: DiagnosticRotationView | undefined;
  const r = report.rotation;
  if (r) {
    const hasIssue = isRotationReportProblematic(r);
    if (hasIssue) issueCount += 1;
    const inputs = r.inputs.map((item) => projectInputItem(item, en));
    const conditions: DiagnosticConditionItem[] = (r.conditions ?? []).map((step) => ({
      path: step.path,
      field: step.field,
      operatorLabel:
        step.op === "all" || step.op === "any" || step.op === "not"
          ? label(step.op)
          : operators[step.op][en ? 1 : 0],
      result: step.result,
      resultSymbol: step.result === null ? "?" : step.result ? "✓" : "✗",
      resultVariant: step.result === null ? "pending" : step.result ? "live" : "secondary",
    }));

    const locateLinks: DiagnosticLocateLink[] = [];
    for (const slot of ["feedback", "parameter", "direction", "condition"] as const) {
      const match = r.inputs.find((item) => item.slot === slot);
      if (!match) continue;
      locateLinks.push({
        field:
          slot === "condition"
            ? "rotationDriver"
            : slot === "direction"
              ? "directionSource"
              : slot + "Field",
        name: "locateInput-" + slot,
        label: (en ? "Locate " : "定位 ") + label(slot) + " · " + match.propertyId,
        slot,
        kind: "input",
      });
      if (slot === "feedback" || slot === "parameter") {
        const reason = slot === "feedback" ? r.feedbackIssue : r.parameterIssue;
        locateLinks.push({
          field: slot + "-" + (reason ?? "empty"),
          name: "locatePolicy-" + slot,
          label: label(slot) + (en ? " fallback" : "失效策略"),
          slot,
          kind: "policy",
        });
      }
    }

    const primaryBindingField = locateLinks.find((link) => link.kind === "input")?.field;

    rotation = {
      target: r.target,
      targetLabel: label(r.target),
      status: r.status,
      statusLabel: label(r.status),
      statusVariant: statusTone(r.status),
      playback: r.playback,
      playbackLabel: label(r.playback),
      hasIssue,
      elapsedText: r.elapsedMs !== undefined ? `${Math.round(r.elapsedMs)} ms` : undefined,
      degreesText: r.degrees !== undefined ? `${r.degrees.toFixed(1)}°` : undefined,
      inputs,
      conditions,
      ...(r.feedback || r.feedbackIssue || r.feedbackFallback
        ? {
            feedbackSummary: {
              resultLabel: r.feedback ? label(r.feedback) : undefined,
              issueLabel: r.feedbackIssue ? label(r.feedbackIssue) : undefined,
              fallbackLabel: r.feedbackFallback ? label(r.feedbackFallback) : undefined,
              effectiveLabel: r.effectiveFeedback ? label(r.effectiveFeedback) : undefined,
            },
          }
        : {}),
      ...(r.parameter || r.parameterIssue || r.fallback
        ? {
            parameterSummary: {
              source: r.parameter?.source ?? "—",
              target: r.parameter?.target ?? "",
              valueText: r.parameter?.value !== undefined ? String(r.parameter.value) : "—",
              clamped: Boolean(r.parameter?.clamped),
              issueLabel: r.parameterIssue ? label(r.parameterIssue) : undefined,
              fallbackLabel: r.fallback ? label(r.fallback) : undefined,
            },
          }
        : {}),
      ...(r.direction
        ? {
            directionSummary: {
              source: r.direction.source,
              valueText: r.direction.value !== undefined ? String(r.direction.value) : "—",
              directionLabel: r.direction.direction ? label(r.direction.direction) : undefined,
            },
          }
        : {}),
      locateLinks,
      primaryBindingField,
    };
  }

  const styles: DiagnosticStyleRuleView[] = report.styles.map((style, index) => {
    const hasIssue = isStyleReportProblematic(style);
    if (hasIssue) issueCount += 1;
    const decisions: DiagnosticStyleDecisionItem[] = style.decisions.map((decision) => {
      const finalValue = decision.final === undefined ? "—" : String(decision.final);
      return {
        property: decision.property,
        finalValue,
        reason: decision.reason,
        reasonLabel: label(decision.reason),
        winner: decision.winner,
        isWinner: decision.reason === "won",
        ...(HEX_COLOR_PATTERN.test(finalValue) ? { colorSwatch: finalValue } : {}),
      };
    });
    return {
      id: style.id,
      index,
      name: style.name,
      priority: style.priority,
      status: style.status,
      statusLabel: label(style.status),
      statusVariant: statusTone(style.status),
      hasIssue,
      field: projectInputItem(style.field, en),
      decisions,
    };
  });

  return {
    nodeId: report.id,
    source: report.source,
    sourceLabel: label(report.source),
    sourceBadgeVariant: sourceTone(report.source),
    mode: report.mode,
    modeLabel: label(report.mode),
    paused: report.paused,
    activeEffects: [...report.activeEffects],
    hasIssues: issueCount > 0,
    issueCount,
    rotation,
    styles,
  };
}

export function summarizeCanvasDiagnosticIssues(
  doc: ReadonlyEditorDocument,
  inspectMotion?: (id: string) => MotionReport | undefined,
): CanvasDiagnosticIssueSummary {
  const diagnosticNodes = doc.nodes.filter((n) => n.motion?.rotation || n.motion?.styles?.length);
  const diagnosticNodeIds = diagnosticNodes.map((n) => n.id);
  let issueCount = 0;
  let firstIssueNodeId: string | null = null;

  if (inspectMotion) {
    for (const node of diagnosticNodes) {
      const report = inspectMotion(node.id);
      if (!report) continue;
      let nodeIssues = 0;
      if (report.rotation && isRotationReportProblematic(report.rotation)) {
        nodeIssues += 1;
      }
      for (const style of report.styles) {
        if (isStyleReportProblematic(style)) nodeIssues += 1;
      }
      if (nodeIssues > 0) {
        if (firstIssueNodeId === null) firstIssueNodeId = node.id;
        issueCount += nodeIssues;
      }
    }
  }

  return { diagnosticNodeIds, issueCount, firstIssueNodeId };
}
