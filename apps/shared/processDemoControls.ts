import {
  allowsIllustration,
  createScenarioPlayer,
  EditorMode,
  planProcessTrace,
  planSequence,
  sequenceFrames,
  type CanvasPurpose,
  type EditorDocument,
  type EditorModeType,
  type ScenarioState,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import {
  createDemoDeviceExecutor,
  parseDemoMode,
  type DemoLocale,
  type DemoShellProps,
} from "./demoControls";
import {
  createProcessDemoDocument,
  formatProcessDemoSummary,
  PROCESS_DEMO_CONDITION_SIGNAL,
  PROCESS_TRACE_BRANCHES,
  processDemoFrames,
  type ProcessDemoFrameKey,
  type ProcessOrchestrationVariant,
  type ProcessTraceBranchKey,
} from "./processDemo";
import "./station.css";

export type ProcessMotionPreference = "full" | "reduced" | "static";

export interface ProcessDemoControlHooks {
  readonly getStage?: () => StageHandle | null;
  readonly getDocument?: () => EditorDocument;
  readonly onResetDocument?: (doc: EditorDocument) => void;
  readonly onSetPurpose?: (purpose: CanvasPurpose) => void;
}

const VALID_PREFERENCES = new Set<string>(["full", "reduced", "static"]);
const VALID_PURPOSES = new Set<string>(["process", "monitoring", "mixed", "training"]);
const VALID_VARIANTS = new Set<string>([
  "timeline",
  "condition-continue",
  "condition-timeout-stop",
]);

function parsePreference(value: string): ProcessMotionPreference {
  return VALID_PREFERENCES.has(value) ? (value as ProcessMotionPreference) : "full";
}

function parsePurpose(value: string): CanvasPurpose {
  return VALID_PURPOSES.has(value) ? (value as CanvasPurpose) : "process";
}

function parseVariant(value: string): ProcessOrchestrationVariant {
  return VALID_VARIANTS.has(value) ? (value as ProcessOrchestrationVariant) : "timeline";
}

function parseFrameKey(value: string): ProcessDemoFrameKey {
  return Object.prototype.hasOwnProperty.call(processDemoFrames, value)
    ? (value as ProcessDemoFrameKey)
    : "runningA";
}

function parseBranchKey(value: string): ProcessTraceBranchKey {
  return Object.prototype.hasOwnProperty.call(PROCESS_TRACE_BRANCHES, value)
    ? (value as ProcessTraceBranchKey)
    : "branchA";
}

/**
 * Mounts the shared Process Orchestration demo controls outside the editor shell root
 * so switching telemetry, orchestration variants, branch traces, or modes never remounts the shell.
 */
export function mountProcessDemoControls(
  root: HTMLElement,
  initialDocument: EditorDocument,
  render: (props: DemoShellProps) => void,
  hooks: ProcessDemoControlHooks = {},
): () => void {
  const en = new URLSearchParams(location.search).get("lang") === "en";
  const locale: DemoLocale = en ? "en-US" : "zh-CN";
  const t = (zh: string, english: string) => (en ? english : zh);

  const page = document.createElement("div");
  page.className = "station-page";
  root.before(page);

  const header = document.createElement("div");
  header.className = "basic-wall-header";

  const bar = document.createElement("nav");
  bar.className = "station-controls basic-wall-controls process-demo-controls";
  bar.ariaLabel = t("工艺编排演示控制", "Process orchestration demo controls");

  const title = document.createElement("strong");
  title.textContent = t(
    "工艺编排演示 · 时间轴与支路追踪",
    "Process Orchestration · Timeline & Trace",
  );

  const variantSelect = document.createElement("select");
  variantSelect.dataset.control = "variant";
  variantSelect.ariaLabel = t("编排方案", "Orchestration preset");
  variantSelect.add(
    new Option(t("有限时间轴（嵌套+关键帧）", "Finite timeline (nested + keys)"), "timeline"),
  );
  variantSelect.add(
    new Option(t("条件等待 · 超时继续", "Condition wait · Timeout continue"), "condition-continue"),
  );
  variantSelect.add(
    new Option(t("条件等待 · 超时停止", "Condition wait · Timeout stop"), "condition-timeout-stop"),
  );
  variantSelect.value = "timeline";

  const playSeqBtn = document.createElement("button");
  playSeqBtn.type = "button";
  playSeqBtn.dataset.action = "play-sequence";
  playSeqBtn.textContent = t("播放编排", "Play sequence");

  const pauseSeqBtn = document.createElement("button");
  pauseSeqBtn.type = "button";
  pauseSeqBtn.dataset.action = "pause-sequence";
  pauseSeqBtn.textContent = t("暂停", "Pause");
  pauseSeqBtn.disabled = true;

  const conditionBtn = document.createElement("button");
  conditionBtn.type = "button";
  conditionBtn.dataset.action = "toggle-condition";
  conditionBtn.ariaPressed = "false";
  conditionBtn.textContent = t("条件: pressureReady", "Condition: pressureReady");

  const jumpEndBtn = document.createElement("button");
  jumpEndBtn.type = "button";
  jumpEndBtn.dataset.action = "jump-end";
  jumpEndBtn.textContent = t("跳至终态", "Jump to end");

  const cancelLiveBtn = document.createElement("button");
  cancelLiveBtn.type = "button";
  cancelLiveBtn.dataset.action = "cancel-live";
  cancelLiveBtn.textContent = t("取消并切回实时", "Cancel & live");

  const branchSelect = document.createElement("select");
  branchSelect.dataset.control = "branch";
  branchSelect.ariaLabel = t("工艺支路", "Process branch");
  for (const branch of Object.values(PROCESS_TRACE_BRANCHES)) {
    branchSelect.add(new Option(en ? branch.en : branch.zh, branch.id));
  }
  branchSelect.value = "branchA";

  const playTraceBtn = document.createElement("button");
  playTraceBtn.type = "button";
  playTraceBtn.dataset.action = "play-trace";
  playTraceBtn.textContent = t("追踪支路", "Trace branch");

  const stopTraceBtn = document.createElement("button");
  stopTraceBtn.type = "button";
  stopTraceBtn.dataset.action = "stop-trace";
  stopTraceBtn.textContent = t("停止追踪", "Stop trace");

  const frameSelect = document.createElement("select");
  frameSelect.dataset.control = "frame";
  frameSelect.ariaLabel = t("现场工况", "Live scenario");
  for (const [key, frame] of Object.entries(processDemoFrames)) {
    frameSelect.add(new Option(en ? frame.en : frame.zh, key));
  }
  frameSelect.value = "runningA";

  const purposeSelect = document.createElement("select");
  purposeSelect.dataset.control = "purpose";
  purposeSelect.ariaLabel = t("画布用途", "Canvas purpose");
  purposeSelect.add(new Option(t("用途: 工艺演示", "Purpose: Process"), "process"));
  purposeSelect.add(new Option(t("用途: 生产监控", "Purpose: Monitoring"), "monitoring"));
  purposeSelect.add(new Option(t("用途: 混合", "Purpose: Mixed"), "mixed"));
  purposeSelect.add(new Option(t("用途: 培训", "Purpose: Training"), "training"));
  purposeSelect.value = initialDocument.canvas.motion?.purpose ?? "process";

  const preferenceSelect = document.createElement("select");
  preferenceSelect.dataset.control = "preference";
  preferenceSelect.ariaLabel = t("动效偏好", "Motion preference");
  preferenceSelect.add(new Option(t("完整动效", "Full motion"), "full"));
  preferenceSelect.add(new Option(t("减少动效", "Reduced motion"), "reduced"));
  preferenceSelect.add(new Option(t("静态替代", "Static"), "static"));
  preferenceSelect.value = "full";

  const modeSelect = document.createElement("select");
  modeSelect.dataset.control = "mode";
  modeSelect.ariaLabel = t("模式", "Mode");
  modeSelect.add(new Option(t("预览", "Preview"), EditorMode.PREVIEW));
  modeSelect.add(new Option(t("编辑", "Edit"), EditorMode.EDIT));
  modeSelect.add(new Option(t("展示", "Display"), EditorMode.DISPLAY));
  modeSelect.value = EditorMode.PREVIEW;

  const backLink = document.createElement("a");
  backLink.href = "./";
  backLink.textContent = "Playground";

  bar.append(
    title,
    variantSelect,
    playSeqBtn,
    pauseSeqBtn,
    conditionBtn,
    jumpEndBtn,
    cancelLiveBtn,
    branchSelect,
    playTraceBtn,
    stopTraceBtn,
    frameSelect,
    purposeSelect,
    preferenceSelect,
    modeSelect,
    backLink,
  );

  const infoRow = document.createElement("div");
  infoRow.className = "process-demo-info";

  const sourceBadge = document.createElement("span");
  sourceBadge.className = "process-source-badge";
  sourceBadge.dataset.role = "source-badge";

  const statusOutput = document.createElement("output");
  statusOutput.dataset.role = "process-status";

  infoRow.append(sourceBadge, statusOutput);
  header.append(bar, infoRow);
  page.append(header, root);

  const dataRequestExecutor = createDemoDeviceExecutor(initialDocument);

  let activeSource: "live" | "simulation" = "live";
  let conditionHeld = false;
  let seqOutcome: ScenarioState["outcome"] = "";
  let customNotice = "";

  const currentDoc = () => hooks.getDocument?.() ?? initialDocument;

  const player = createScenarioPlayer(
    () => hooks.getStage?.() ?? null,
    (state) => {
      seqOutcome = state.outcome;
      if (state.outcome === "playing" || state.outcome === "paused") {
        activeSource = "simulation";
      } else if (
        state.outcome === "completed" ||
        state.outcome === "stopped" ||
        state.outcome === "timedOut" ||
        state.outcome === "interrupted"
      ) {
        activeSource = "live";
        conditionHeld = false;
        conditionBtn.ariaPressed = "false";
      }
      syncUi();
    },
  );

  function updateSourceBadge() {
    const purpose = parsePurpose(purposeSelect.value);
    const illustrationHint = allowsIllustration(purpose)
      ? t("（含示意行程与进场）", " (illustrated travel/entrance enabled)")
      : t("（禁用示意，仅实测）", " (illustration disabled)");
    sourceBadge.dataset.source = activeSource;
    sourceBadge.textContent =
      activeSource === "simulation"
        ? t(
            "当前来源：演示模拟（不改写现场反馈）",
            "Source: Demo simulation (live feedback untouched)",
          )
        : t("当前来源：实时反馈", "Source: Live telemetry") + illustrationHint;
  }

  function syncUi() {
    const isPlaying = seqOutcome === "playing";
    const isPaused = seqOutcome === "paused";
    pauseSeqBtn.disabled = !isPlaying && !isPaused;
    pauseSeqBtn.textContent = isPaused ? t("继续", "Resume") : t("暂停", "Pause");
    playSeqBtn.ariaPressed = String(isPlaying);
    updateSourceBadge();

    const frame = processDemoFrames[parseFrameKey(frameSelect.value)];
    const liveSummary = formatProcessDemoSummary(frame.values, locale);
    const outcomeText =
      seqOutcome === "playing"
        ? t("编排回放中", "Sequence playing")
        : seqOutcome === "paused"
          ? t("编排已暂停", "Sequence paused")
          : seqOutcome === "timedOut"
            ? t("条件等待超时停止，已恢复实时", "Condition timed out (stopped); restored live")
            : seqOutcome === "completed"
              ? t("编排完成，已恢复实时", "Sequence completed; restored live")
              : "";
    statusOutput.textContent = [customNotice, outcomeText, liveSummary].filter(Boolean).join(" · ");
  }

  function emitShellProps() {
    const mode: EditorModeType = parseDemoMode(modeSelect.value, EditorMode.PREVIEW);
    const frame = processDemoFrames[parseFrameKey(frameSelect.value)];
    const preference = parsePreference(preferenceSelect.value);
    render({
      mode,
      bindingValues: frame.values,
      dataRequestExecutor,
      locale,
      motionViewer: {
        mode: preference,
        previewSource: "live",
      },
    });
    syncUi();
  }

  function ensurePreviewMode() {
    if (parseDemoMode(modeSelect.value, EditorMode.PREVIEW) !== EditorMode.PREVIEW) {
      modeSelect.value = EditorMode.PREVIEW;
      emitShellProps();
      hooks.getStage?.()?.setMode(EditorMode.PREVIEW);
    }
  }

  function cancelToLive(notice = "") {
    player.stopSequence();
    const stage = hooks.getStage?.();
    stage?.setMotionSimulation(null);
    stage?.setProcessTrace?.(null);
    stage?.motionEvents.skipEntrance();
    activeSource = "live";
    conditionHeld = false;
    conditionBtn.ariaPressed = "false";
    customNotice = notice;
    syncUi();
  }

  const onPlaySeq = () => {
    ensurePreviewMode();
    customNotice = "";
    conditionHeld = false;
    conditionBtn.ariaPressed = "false";
    player.playSequence(currentDoc());
  };

  const onPauseSeq = () => {
    if (seqOutcome === "playing") player.pauseSequence();
    else if (seqOutcome === "paused") player.resumeSequence();
  };

  const onToggleCondition = () => {
    conditionHeld = !conditionHeld;
    conditionBtn.ariaPressed = String(conditionHeld);
    player.setSequenceCondition(PROCESS_DEMO_CONDITION_SIGNAL, conditionHeld);
  };

  const onJumpEnd = () => {
    ensurePreviewMode();
    player.stopSequence();
    const doc = currentDoc();
    const plan = planSequence(doc);
    if (plan.error || !Number.isFinite(plan.duration) || !plan.duration) {
      customNotice = t(
        "当前编排含未定等待，请切至有限时间轴或使用播放编排",
        "Current preset has open-ended wait; switch to Finite timeline or Play sequence",
      );
      syncUi();
      return;
    }
    const frames = sequenceFrames(doc, plan.starts);
    hooks.getStage?.()?.seekSimulation(frames, plan.duration);
    activeSource = "simulation";
    customNotice = t(
      `已跳至终态（${plan.duration} ms，无中间事件）`,
      `Jumped to end (${plan.duration} ms, no intermediate events)`,
    );
    syncUi();
  };

  const onCancelLive = () => {
    cancelToLive(t("已取消演示并切回实时数据", "Cancelled demo and restored live data"));
  };

  const onPlayTrace = () => {
    ensurePreviewMode();
    const branch = PROCESS_TRACE_BRANCHES[parseBranchKey(branchSelect.value)];
    const doc = currentDoc();
    const plan = planProcessTrace(doc, branch.connectionIds);
    if ("brokenAt" in plan) {
      hooks.getStage?.()?.setProcessTrace?.(null);
      customNotice = t(
        `相交未连通：第 ${plan.brokenAt + 1} 步断路（不改写设计连接）`,
        `Not connected: broken at step ${plan.brokenAt + 1} (design topology unchanged)`,
      );
      syncUi();
      return;
    }
    const started = hooks.getStage?.()?.setProcessTrace?.(branch.connectionIds, 500, () => {
      customNotice = t("支路追踪完成并已清除覆盖", "Branch trace completed and cleared");
      syncUi();
    });
    customNotice = started
      ? t(`追踪中：${branch.zh}`, `Tracing: ${branch.en}`)
      : t("当前无法启动支路追踪", "Unable to start branch trace");
    syncUi();
  };

  const onStopTrace = () => {
    hooks.getStage?.()?.setProcessTrace?.(null);
    customNotice = t("已停止支路追踪", "Branch trace stopped");
    syncUi();
  };

  const onVariantChange = () => {
    cancelToLive();
    const nextDoc = createProcessDemoDocument(
      parseVariant(variantSelect.value),
      parsePurpose(purposeSelect.value),
    );
    hooks.onResetDocument?.(nextDoc);
    emitShellProps();
  };

  const onPurposeChange = () => {
    const purpose = parsePurpose(purposeSelect.value);
    if (hooks.onSetPurpose) {
      hooks.onSetPurpose(purpose);
    } else {
      const existing = currentDoc();
      hooks.onResetDocument?.({
        ...existing,
        canvas: {
          ...existing.canvas,
          motion: {
            ...existing.canvas.motion,
            purpose,
          },
        },
      });
    }
    emitShellProps();
  };

  const onModeChange = () => {
    if (parseDemoMode(modeSelect.value, EditorMode.PREVIEW) !== EditorMode.PREVIEW) {
      cancelToLive();
    }
    emitShellProps();
  };

  const onControlChange = () => {
    customNotice = "";
    emitShellProps();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelToLive(t("已按 Esc 取消演示", "Cancelled demo via Esc"));
    }
  };

  playSeqBtn.addEventListener("click", onPlaySeq);
  pauseSeqBtn.addEventListener("click", onPauseSeq);
  conditionBtn.addEventListener("click", onToggleCondition);
  jumpEndBtn.addEventListener("click", onJumpEnd);
  cancelLiveBtn.addEventListener("click", onCancelLive);
  playTraceBtn.addEventListener("click", onPlayTrace);
  stopTraceBtn.addEventListener("click", onStopTrace);
  variantSelect.addEventListener("change", onVariantChange);
  purposeSelect.addEventListener("change", onPurposeChange);
  modeSelect.addEventListener("change", onModeChange);
  frameSelect.addEventListener("change", onControlChange);
  preferenceSelect.addEventListener("change", onControlChange);
  bar.addEventListener("keydown", onKeyDown);

  emitShellProps();

  return () => {
    player.close();
    hooks.getStage?.()?.setProcessTrace?.(null);
    playSeqBtn.removeEventListener("click", onPlaySeq);
    pauseSeqBtn.removeEventListener("click", onPauseSeq);
    conditionBtn.removeEventListener("click", onToggleCondition);
    jumpEndBtn.removeEventListener("click", onJumpEnd);
    cancelLiveBtn.removeEventListener("click", onCancelLive);
    playTraceBtn.removeEventListener("click", onPlayTrace);
    stopTraceBtn.removeEventListener("click", onStopTrace);
    variantSelect.removeEventListener("change", onVariantChange);
    purposeSelect.removeEventListener("change", onPurposeChange);
    modeSelect.removeEventListener("change", onModeChange);
    frameSelect.removeEventListener("change", onControlChange);
    preferenceSelect.removeEventListener("change", onControlChange);
    bar.removeEventListener("keydown", onKeyDown);
    page.before(root);
    page.remove();
  };
}
