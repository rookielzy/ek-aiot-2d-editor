import {
  checkMotionPublish,
  createScenarioPlayer,
  EditorMode,
  type CanvasPurpose,
  type EditorDocument,
  type EditorModeType,
  type InspectorView,
  type MaterialItem,
  type MotionPublishIssue,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import {
  createDemoDeviceExecutor,
  parseDemoMode,
  type DemoLocale,
  type DemoShellProps,
} from "./demoControls";
import {
  createFaultLabDeviceLookup,
  createFaultLabDocument,
  createFaultLabScenario,
  FAULT_LAB_IDS,
  FAULT_LAB_QUICK_MILESTONES,
  FAULT_LAB_SCENARIO_NAME,
  faultLabFrames,
  formatFaultLabSummary,
  readSingleShotMotionView,
  type FaultLabFrameKey,
} from "./faultLab";
import "./station.css";

export type FaultLabMotionPreference = "full" | "reduced" | "static";

export interface FaultLabControlHooks {
  readonly getStage?: () => StageHandle | null;
  readonly getDocument?: () => EditorDocument;
  readonly getMaterials?: () => readonly MaterialItem[];
  readonly onSelectNode?: (nodeId: string) => void;
  readonly onResetDocument?: (doc: EditorDocument) => void;
  readonly onSetPurpose?: (purpose: CanvasPurpose) => void;
}

const VALID_PREFERENCES = new Set<string>(["full", "reduced", "static"]);
const VALID_PURPOSES = new Set<string>(["monitoring", "process", "mixed", "training"]);

const INSPECTABLE_NODES = [
  { id: FAULT_LAB_IDS.nodes.rotorPump, zh: "固定时钟水泵 P-02", en: "Fixed-clock pump P-02" },
  { id: FAULT_LAB_IDS.nodes.conflictUnit, zh: "规则冲突机组", en: "Rule conflict unit" },
  { id: FAULT_LAB_IDS.nodes.stationAP01, zh: "A 站 P-01 温度", en: "Station A P-01 temp" },
  { id: FAULT_LAB_IDS.nodes.stationBP01, zh: "B 站 P-01 温度", en: "Station B P-01 temp" },
  { id: FAULT_LAB_IDS.nodes.valve, zh: "高频调节阀 V-01", en: "Regulating valve V-01" },
  { id: FAULT_LAB_IDS.nodes.brokenBindingNode, zh: "失效绑定检查项", en: "Broken binding item" },
] as const;

function parsePreference(value: string): FaultLabMotionPreference {
  return VALID_PREFERENCES.has(value) ? (value as FaultLabMotionPreference) : "full";
}

function parsePurpose(value: string): CanvasPurpose {
  return VALID_PURPOSES.has(value) ? (value as CanvasPurpose) : "monitoring";
}

function parseFrameKey(value: string): FaultLabFrameKey {
  return Object.prototype.hasOwnProperty.call(faultLabFrames, value)
    ? (value as FaultLabFrameKey)
    : "isolatedConflict";
}

/**
 * Mounts the shared Fault Simulation Center controls outside the editor root so
 * switching live faults, scrubbing fixed-clock scenarios, inspecting diagnostics,
 * or running publish checks never remounts the editor shell.
 */
export function mountFaultLabControls(
  root: HTMLElement,
  initialDocument: EditorDocument,
  render: (props: DemoShellProps) => void,
  hooks: FaultLabControlHooks = {},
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
  bar.className = "station-controls basic-wall-controls fault-lab-controls";
  bar.ariaLabel = t("故障模拟中心控制", "Fault simulation center controls");

  const title = document.createElement("strong");
  title.textContent = t(
    "故障模拟中心 · 断线、冲突与固定时钟回归",
    "Fault Simulation Lab · Isolation, Conflicts & Fixed Clock",
  );

  const frameSelect = document.createElement("select");
  frameSelect.dataset.control = "frame";
  frameSelect.ariaLabel = t("现场故障工况", "Live fault frame");
  for (const [key, frame] of Object.entries(faultLabFrames)) {
    frameSelect.add(new Option(en ? frame.en : frame.zh, key));
  }
  frameSelect.value = "isolatedConflict";

  const playBtn = document.createElement("button");
  playBtn.type = "button";
  playBtn.dataset.action = "play-scenario";
  playBtn.textContent = t("播放 0–6s 场景", "Play 0–6s scenario");

  const pauseBtn = document.createElement("button");
  pauseBtn.type = "button";
  pauseBtn.dataset.action = "pause-scenario";
  pauseBtn.textContent = t("暂停回放", "Pause replay");
  pauseBtn.disabled = true;

  const livePauseBtn = document.createElement("button");
  livePauseBtn.type = "button";
  livePauseBtn.dataset.action = "toggle-live-pause";
  livePauseBtn.ariaPressed = "false";
  livePauseBtn.textContent = t("暂停观看", "Pause viewer");

  const exitSimBtn = document.createElement("button");
  exitSimBtn.type = "button";
  exitSimBtn.dataset.action = "exit-simulation";
  exitSimBtn.textContent = t("退出模拟切回实时", "Exit to live");

  const scrubberLabel = document.createElement("label");
  scrubberLabel.className = "fault-lab-scrubber";
  const scrubber = document.createElement("input");
  scrubber.type = "range";
  scrubber.dataset.control = "scrubber";
  scrubber.ariaLabel = t("模拟时刻 (ms)", "Simulation time (ms)");
  scrubber.min = "0";
  scrubber.max = "6000";
  scrubber.step = "50";
  scrubber.value = "0";
  const timeText = document.createElement("span");
  timeText.dataset.role = "sim-time";
  timeText.textContent = "0 ms";
  scrubberLabel.append(scrubber, timeText);

  const inspectSelect = document.createElement("select");
  inspectSelect.dataset.control = "inspect-node";
  inspectSelect.ariaLabel = t("诊断对象", "Diagnostic target");
  for (const item of INSPECTABLE_NODES) {
    inspectSelect.add(new Option(en ? item.en : item.zh, item.id));
  }
  inspectSelect.value = FAULT_LAB_IDS.nodes.rotorPump;

  const inspectBtn = document.createElement("button");
  inspectBtn.type = "button";
  inspectBtn.dataset.action = "refresh-diagnostics";
  inspectBtn.textContent = t("刷新诊断", "Inspect");

  const publishBtn = document.createElement("button");
  publishBtn.type = "button";
  publishBtn.dataset.action = "publish-check";
  publishBtn.textContent = t("交付检查", "Publish check");

  const purposeSelect = document.createElement("select");
  purposeSelect.dataset.control = "purpose";
  purposeSelect.ariaLabel = t("画布用途", "Canvas purpose");
  purposeSelect.add(new Option(t("用途: 生产监控", "Purpose: Monitoring"), "monitoring"));
  purposeSelect.add(new Option(t("用途: 工艺展示", "Purpose: Process"), "process"));
  purposeSelect.add(new Option(t("用途: 混合", "Purpose: Mixed"), "mixed"));
  purposeSelect.add(new Option(t("用途: 培训", "Purpose: Training"), "training"));
  purposeSelect.value = initialDocument.canvas.motion?.purpose ?? "monitoring";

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

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.dataset.action = "reset-demo";
  resetBtn.textContent = t("重置样例", "Reset lab");

  const backLink = document.createElement("a");
  backLink.href = "./";
  backLink.textContent = "Playground";

  bar.append(
    title,
    frameSelect,
    playBtn,
    pauseBtn,
    livePauseBtn,
    exitSimBtn,
    scrubberLabel,
    inspectSelect,
    inspectBtn,
    publishBtn,
    purposeSelect,
    preferenceSelect,
    modeSelect,
    resetBtn,
    backLink,
  );

  const milestoneRow = document.createElement("div");
  milestoneRow.className = "basic-wall-items fault-lab-milestones";
  milestoneRow.role = "group";
  milestoneRow.ariaLabel = t("固定时钟关键时刻", "Fixed-clock milestones");
  for (const spec of FAULT_LAB_QUICK_MILESTONES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.milestone = String(spec.at);
    btn.textContent = en ? spec.en : spec.zh;
    milestoneRow.append(btn);
  }

  const infoRow = document.createElement("div");
  infoRow.className = "process-demo-info fault-lab-info";

  const sourceBadge = document.createElement("span");
  sourceBadge.className = "process-source-badge";
  sourceBadge.dataset.role = "source-badge";

  const statusOutput = document.createElement("output");
  statusOutput.dataset.role = "fault-lab-status";

  const locateDetail = document.createElement("span");
  locateDetail.dataset.role = "fault-lab-locate-detail";

  const diagOutput = document.createElement("pre");
  diagOutput.className = "fault-lab-diagnostics";
  diagOutput.dataset.role = "fault-lab-diagnostics";

  const locateBar = document.createElement("div");
  locateBar.className = "fault-lab-locate-bar";
  locateBar.dataset.role = "fault-lab-locate-bar";

  infoRow.append(sourceBadge, statusOutput, locateDetail);
  header.append(bar, milestoneRow, infoRow, diagOutput, locateBar);
  page.append(header, root);

  const dataRequestExecutor = createDemoDeviceExecutor(initialDocument);
  const lookup = createFaultLabDeviceLookup();

  let activeSource: "live" | "simulation" = "live";
  let livePaused = false;
  let scenarioLoaded = false;
  let scenarioPlaying = false;
  let currentPositionMs = 0;
  let publishIssues: readonly MotionPublishIssue[] = [];

  const currentDoc = () => hooks.getDocument?.() ?? initialDocument;
  const currentScenario = () =>
    currentDoc().canvas.motion?.scenarios?.find((item) => item.name === FAULT_LAB_SCENARIO_NAME) ??
    createFaultLabScenario();

  const player = createScenarioPlayer(
    () => hooks.getStage?.() ?? null,
    (state) => {
      scenarioPlaying = state.playing;
      currentPositionMs = Math.round(state.position);
      scrubber.max = String(Math.max(6000, state.duration));
      scrubber.value = String(currentPositionMs);
      timeText.textContent = `${currentPositionMs} ms`;
      pauseBtn.disabled = !scenarioPlaying;
      refreshDiagnostics();
      updateStatus();
    },
  );

  function ensureScenarioLoaded() {
    if (scenarioLoaded) return;
    const doc = currentDoc();
    player.load({ nodes: doc.nodes, dataSources: doc.dataSources }, currentScenario());
    scenarioLoaded = true;
  }

  function ensurePreviewForSimulation() {
    if (parseDemoMode(modeSelect.value, EditorMode.PREVIEW) === EditorMode.DISPLAY) {
      modeSelect.value = EditorMode.PREVIEW;
      // Update stage mode synchronously before seeking so async framework renders cannot drop seekSimulation().
      hooks.getStage?.()?.setMode(EditorMode.PREVIEW);
      renderShell();
    }
  }

  function focusLocatedTarget(nodeId: string, summary: string) {
    hooks.onSelectNode?.(nodeId);
    locateDetail.textContent = summary;
  }

  function renderLocateActions(view: InspectorView | undefined) {
    locateBar.replaceChildren();
    const targetNodeId = inspectSelect.value;
    if (view) {
      for (const link of view.links) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.locate = link.name;
        btn.dataset.field = link.field;
        btn.textContent = link.label;
        btn.addEventListener("click", () => {
          focusLocatedTarget(targetNodeId, `${targetNodeId} › ${link.field}`);
        });
        locateBar.append(btn);
      }
      for (const style of view.report.styles) {
        if (style.status === "overridden") {
          const override = style.decisions.find((d) => d.reason !== "won");
          const btn = document.createElement("button");
          btn.type = "button";
          btn.dataset.locateOverride = style.id;
          btn.dataset.winner = override?.winner ?? "";
          btn.textContent = t(
            `定位覆盖 · ${style.name} ← ${override?.winner ?? ""} (${override?.property ?? ""})`,
            `Locate override · ${style.name} <- ${override?.winner ?? ""} (${override?.property ?? ""})`,
          );
          btn.addEventListener("click", () => {
            focusLocatedTarget(
              targetNodeId,
              `${targetNodeId} › style:${style.id} (${override?.reason ?? "overridden"} by ${override?.winner ?? ""})`,
            );
          });
          locateBar.append(btn);
        } else if (style.status === "degraded") {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.dataset.locateStyleFailure = style.id;
          btn.dataset.field = style.field.propertyId;
          btn.textContent = t(
            `定位失效字段 · ${style.name} (${style.field.propertyId} · ${style.field.quality})`,
            `Locate failed field · ${style.name} (${style.field.propertyId} · ${style.field.quality})`,
          );
          btn.addEventListener("click", () => {
            focusLocatedTarget(
              targetNodeId,
              `${targetNodeId} › style:${style.id} (${style.field.propertyId}: ${style.field.quality})`,
            );
          });
          locateBar.append(btn);
        }
      }
    }
    for (const issue of publishIssues) {
      if (issue.severity !== "error" || !issue.nodeId) continue;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.locateIssue = issue.code;
      btn.dataset.nodeId = issue.nodeId;
      btn.textContent = t(
        `定位交付错误 · ${issue.nodeId} (${issue.code})`,
        `Locate publish error · ${issue.nodeId} (${issue.code})`,
      );
      btn.addEventListener("click", () => {
        focusLocatedTarget(issue.nodeId!, `${issue.nodeId} › ${issue.code}: ${issue.detail}`);
      });
      locateBar.append(btn);
    }
  }

  function refreshDiagnostics() {
    const stage = hooks.getStage?.() ?? null;
    if (!stage?.inspectMotion) {
      diagOutput.textContent = t("等待画布初始化诊断…", "Waiting for stage diagnostics…");
      renderLocateActions(undefined);
      return;
    }
    const view = readSingleShotMotionView(stage, inspectSelect.value, en);
    diagOutput.textContent = view
      ? view.text
      : t("当前对象无活动动效诊断", "No active motion diagnostics for selected node");
    renderLocateActions(view);
  }

  function updateStatus() {
    const frame = faultLabFrames[parseFrameKey(frameSelect.value)];
    const summary = formatFaultLabSummary(frame.flatValues, locale, frame.scopedValues);
    const errorCount = publishIssues.filter((item) => item.severity === "error").length;
    const publishSuffix =
      publishIssues.length > 0
        ? t(
            ` · 交付检查: ${errorCount} 错误 / ${publishIssues.length} 项`,
            ` · Publish check: ${errorCount} error(s) / ${publishIssues.length} total`,
          )
        : "";
    sourceBadge.dataset.source = activeSource;
    sourceBadge.textContent =
      activeSource === "simulation"
        ? t(`模拟回放 · ${currentPositionMs} ms`, `Simulation · ${currentPositionMs} ms`)
        : livePaused
          ? t("实时故障样例 · 已暂停", "Live fault sample · Paused")
          : t("实时故障样例", "Live fault sample");
    statusOutput.textContent = `${summary}${publishSuffix}`;
  }

  function renderShell() {
    const mode: EditorModeType = parseDemoMode(modeSelect.value, EditorMode.PREVIEW);
    const frame = faultLabFrames[parseFrameKey(frameSelect.value)];
    const preference = parsePreference(preferenceSelect.value);
    if (mode === EditorMode.DISPLAY && activeSource === "simulation") {
      player.pause();
      activeSource = "live";
      scenarioLoaded = false;
    }
    updateStatus();
    render({
      mode,
      bindingValues: frame.flatValues,
      scopedBindingValues: frame.scopedValues,
      dataRequestExecutor,
      locale,
      motionViewer: {
        mode: preference,
        paused: livePaused,
        previewSource: "live",
      },
    });
  }

  function seekTo(ms: number) {
    ensurePreviewForSimulation();
    ensureScenarioLoaded();
    activeSource = "simulation";
    player.seek(ms);
  }

  function exitSimulation() {
    player.close();
    activeSource = "live";
    scenarioLoaded = false;
    scenarioPlaying = false;
    currentPositionMs = 0;
    scrubber.value = "0";
    timeText.textContent = "0 ms";
    pauseBtn.disabled = true;
    renderShell();
    refreshDiagnostics();
  }

  const onPlay = () => {
    ensurePreviewForSimulation();
    ensureScenarioLoaded();
    activeSource = "simulation";
    player.play();
    pauseBtn.disabled = false;
    updateStatus();
  };

  const onPause = () => {
    player.stopClock();
    scenarioPlaying = false;
    pauseBtn.disabled = true;
    refreshDiagnostics();
    updateStatus();
  };

  const onToggleLivePause = () => {
    livePaused = !livePaused;
    livePauseBtn.ariaPressed = String(livePaused);
    livePauseBtn.textContent = livePaused
      ? t("恢复观看", "Resume viewer")
      : t("暂停观看", "Pause viewer");
    renderShell();
    refreshDiagnostics();
  };

  const onScrubberInput = () => {
    seekTo(Number(scrubber.value));
  };

  const onMilestoneClick = (event: Event) => {
    const target = event.target as HTMLElement | null;
    const raw = target?.dataset.milestone;
    if (raw === undefined) return;
    seekTo(Number(raw));
  };

  const onInspectChange = () => {
    hooks.onSelectNode?.(inspectSelect.value);
    refreshDiagnostics();
  };

  const onPublishCheck = () => {
    const result = checkMotionPublish(currentDoc(), {
      materials: hooks.getMaterials?.(),
      lookup,
    });
    publishIssues = result.issues;
    const firstError = result.issues.find((item) => item.severity === "error" && item.nodeId);
    if (firstError?.nodeId) {
      inspectSelect.value = firstError.nodeId;
      focusLocatedTarget(
        firstError.nodeId,
        `${firstError.nodeId} › ${firstError.code}: ${firstError.detail}`,
      );
    }
    refreshDiagnostics();
    updateStatus();
  };

  const onPurposeChange = () => {
    hooks.onSetPurpose?.(parsePurpose(purposeSelect.value));
    renderShell();
    refreshDiagnostics();
  };

  const onModeChange = () => {
    const nextMode = parseDemoMode(modeSelect.value, EditorMode.PREVIEW);
    if (nextMode === EditorMode.EDIT || nextMode === EditorMode.DISPLAY) {
      player.pause();
      activeSource = "live";
      scenarioLoaded = false;
      pauseBtn.disabled = true;
    }
    renderShell();
    refreshDiagnostics();
  };

  const onResetDemo = () => {
    player.close();
    activeSource = "live";
    livePaused = false;
    livePauseBtn.ariaPressed = "false";
    livePauseBtn.textContent = t("暂停观看", "Pause viewer");
    scenarioLoaded = false;
    publishIssues = [];
    locateDetail.textContent = "";
    hooks.onResetDocument?.(createFaultLabDocument());
    frameSelect.value = "isolatedConflict";
    purposeSelect.value = "monitoring";
    preferenceSelect.value = "full";
    modeSelect.value = EditorMode.PREVIEW;
    scrubber.value = "0";
    timeText.textContent = "0 ms";
    renderShell();
    refreshDiagnostics();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && activeSource === "simulation") {
      exitSimulation();
    }
  };

  playBtn.addEventListener("click", onPlay);
  pauseBtn.addEventListener("click", onPause);
  livePauseBtn.addEventListener("click", onToggleLivePause);
  exitSimBtn.addEventListener("click", exitSimulation);
  scrubber.addEventListener("input", onScrubberInput);
  milestoneRow.addEventListener("click", onMilestoneClick);
  inspectSelect.addEventListener("change", onInspectChange);
  inspectBtn.addEventListener("click", refreshDiagnostics);
  publishBtn.addEventListener("click", onPublishCheck);
  frameSelect.addEventListener("change", () => {
    if (activeSource === "simulation") {
      exitSimulation();
      return;
    }
    renderShell();
    refreshDiagnostics();
  });
  purposeSelect.addEventListener("change", onPurposeChange);
  preferenceSelect.addEventListener("change", () => {
    renderShell();
    refreshDiagnostics();
  });
  modeSelect.addEventListener("change", onModeChange);
  resetBtn.addEventListener("click", onResetDemo);
  window.addEventListener("keydown", onKeyDown);

  renderShell();

  return () => {
    player.close();
    window.removeEventListener("keydown", onKeyDown);
    page.before(root);
    page.remove();
  };
}
