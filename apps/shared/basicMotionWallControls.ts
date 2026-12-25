import { EditorMode, type EditorDocument, type StageHandle } from "@ek-aiot/2d-editor-core";
import {
  BASIC_MOTION_ITEMS,
  basicMotionWallFrames,
  createWallMotionViewer,
  formatBasicMotionSummary,
  getBasicMotionItem,
  type BasicMotionItemId,
  type BasicWallFrameKey,
  type WallMotionPreference,
} from "./basicMotionWall";
import {
  createDemoDeviceExecutor,
  parseDemoMode,
  type DemoLocale,
  type DemoShellProps,
} from "./demoControls";
import "./station.css";

export interface BasicMotionWallHooks {
  readonly getStage?: () => StageHandle | null;
  readonly onSelectNode?: (nodeId: BasicMotionItemId) => void;
}

const VALID_PREFERENCES = new Set<string>(["full", "reduced", "static"]);

function parsePreference(value: string): WallMotionPreference {
  return VALID_PREFERENCES.has(value) ? (value as WallMotionPreference) : "full";
}

function parseFrameKey(value: string): BasicWallFrameKey {
  return Object.prototype.hasOwnProperty.call(basicMotionWallFrames, value)
    ? (value as BasicWallFrameKey)
    : "active";
}

/**
 * Mounts the keyboard-accessible Basic Motion Showcase Wall controls (B01-B12)
 * outside the editor shell root so changing selection or playback never remounts the document.
 */
export function mountBasicMotionWallControls(
  root: HTMLElement,
  initialDocument: EditorDocument,
  render: (props: DemoShellProps) => void,
  hooks: BasicMotionWallHooks = {},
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
  bar.className = "station-controls basic-wall-controls";
  bar.ariaLabel = t("基础动效展示墙控制", "Basic motion wall controls");

  const title = document.createElement("strong");
  title.textContent = t("基础动效展示墙 · B01–B12", "Basic Motion Wall · B01–B12");

  const playSelectedBtn = document.createElement("button");
  playSelectedBtn.type = "button";
  playSelectedBtn.dataset.action = "play-selected";
  playSelectedBtn.textContent = t("试播当前项", "Play selected");

  const playAllBtn = document.createElement("button");
  playAllBtn.type = "button";
  playAllBtn.dataset.action = "play-all";
  playAllBtn.textContent = t("全部播放", "Play all");

  const stopBtn = document.createElement("button");
  stopBtn.type = "button";
  stopBtn.dataset.action = "stop";
  stopBtn.textContent = t("停播", "Stop");

  const skipEntranceBtn = document.createElement("button");
  skipEntranceBtn.type = "button";
  skipEntranceBtn.dataset.action = "skip-entrance";
  skipEntranceBtn.textContent = t("跳过进场", "Skip entrance");

  const leaveSceneBtn = document.createElement("button");
  leaveSceneBtn.type = "button";
  leaveSceneBtn.dataset.action = "leave-scene";
  leaveSceneBtn.textContent = t("触发退场", "Trigger exit");

  const preferenceSelect = document.createElement("select");
  preferenceSelect.dataset.control = "preference";
  preferenceSelect.ariaLabel = t("动效偏好", "Motion preference");
  preferenceSelect.add(new Option(t("完整动效", "Full motion"), "full"));
  preferenceSelect.add(new Option(t("减少动效", "Reduced motion"), "reduced"));
  preferenceSelect.add(new Option(t("静态对照", "Static"), "static"));
  preferenceSelect.value = "full";

  const frameSelect = document.createElement("select");
  frameSelect.dataset.control = "frame";
  frameSelect.ariaLabel = t("输入工况", "Input scenario");
  for (const [key, frame] of Object.entries(basicMotionWallFrames)) {
    frameSelect.add(new Option(en ? frame.en : frame.zh, key));
  }
  frameSelect.value = "active";

  const modeSelect = document.createElement("select");
  modeSelect.dataset.control = "mode";
  modeSelect.ariaLabel = t("模式", "Mode");
  modeSelect.add(new Option(t("预览", "Preview"), EditorMode.PREVIEW));
  modeSelect.add(new Option(t("展示", "Display"), EditorMode.DISPLAY));
  modeSelect.add(new Option(t("编辑", "Edit"), EditorMode.EDIT));
  modeSelect.value = EditorMode.PREVIEW;

  const statusOutput = document.createElement("output");
  statusOutput.dataset.role = "wall-status";

  const backLink = document.createElement("a");
  backLink.href = "./";
  backLink.textContent = "Playground";

  bar.append(
    title,
    playSelectedBtn,
    playAllBtn,
    stopBtn,
    skipEntranceBtn,
    leaveSceneBtn,
    preferenceSelect,
    frameSelect,
    modeSelect,
    statusOutput,
    backLink,
  );

  const itemList = document.createElement("div");
  itemList.className = "basic-wall-items";
  itemList.setAttribute("role", "listbox");
  itemList.setAttribute("aria-label", t("基础动效列表 B01–B12", "Basic motion list B01–B12"));

  const itemButtons = new Map<BasicMotionItemId, HTMLButtonElement>();
  for (const item of BASIC_MOTION_ITEMS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("role", "option");
    btn.dataset.itemId = item.id;
    btn.textContent = `${item.code} ${en ? item.name.en : item.name.zh}`;
    btn.title = en ? item.target.en : item.target.zh;
    itemButtons.set(item.id, btn);
    itemList.append(btn);
  }

  const details = document.createElement("section");
  details.className = "basic-wall-details";
  details.setAttribute("aria-live", "polite");
  details.setAttribute("aria-label", t("当前项详情与静态对照", "Selected effect details"));

  const detailTitle = document.createElement("strong");
  detailTitle.dataset.field = "title";
  const detailSafety = document.createElement("span");
  detailSafety.className = "basic-wall-safety";
  detailSafety.dataset.field = "safety";

  const detailGrid = document.createElement("dl");
  detailGrid.className = "basic-wall-spec-grid";

  function makeSpecField(fieldKey: string, labelText: string): HTMLElement {
    const wrap = document.createElement("div");
    const dt = document.createElement("dt");
    dt.textContent = labelText;
    const dd = document.createElement("dd");
    dd.dataset.field = fieldKey;
    wrap.append(dt, dd);
    detailGrid.append(wrap);
    return dd;
  }

  const targetField = makeSpecField("target", t("适用目标", "Target"));
  const paramsField = makeSpecField("parameters", t("可调参数", "Parameters"));
  const stopField = makeSpecField("stopBehavior", t("停止行为", "Stop behavior"));
  const staticField = makeSpecField("staticComparison", t("静态对照", "Static comparison"));

  details.append(detailTitle, detailSafety, detailGrid);
  header.append(bar, itemList, details);
  page.append(header, root);

  const dataRequestExecutor = createDemoDeviceExecutor(initialDocument);

  let selectedId: BasicMotionItemId = "b01";
  let scope: "solo" | "all" = "solo";
  let playing = false;

  function updateItemDetails() {
    const spec = getBasicMotionItem(selectedId)!;
    detailTitle.textContent = `${spec.code} ${en ? spec.name.en : spec.name.zh}`;
    if (scope === "all" && playing && parsePreference(preferenceSelect.value) === "full") {
      detailSafety.textContent = t(
        "强干扰防护：全部播放时 B06/B07/B09 不自动叠加，请使用「试播当前项」单独查看",
        "Safety guard: B06/B07/B09 never auto-stack in Play All; use Play Selected to inspect solo",
      );
    } else if (spec.strongIntrusive) {
      detailSafety.textContent = t(
        "强干扰效果：仅在单项试播且无并发透明/闪烁时播放，减少动效与监控默认静态",
        "Intrusive effect: plays only in solo preview without concurrent opacity/blink; static in reduced/monitoring",
      );
    } else {
      detailSafety.textContent = t(
        "键盘：方向键切换 B01–B12，Enter 选择，Space 试播/停播，Esc 停播并跳过进场",
        "Keyboard: Arrows select B01–B12, Enter selects, Space plays/stops, Esc stops & skips entrance",
      );
    }
    targetField.textContent = en ? spec.target.en : spec.target.zh;
    paramsField.textContent = en ? spec.parameters.en : spec.parameters.zh;
    stopField.textContent = en ? spec.stopBehavior.en : spec.stopBehavior.zh;
    staticField.textContent = en ? spec.staticComparison.en : spec.staticComparison.zh;

    for (const [id, btn] of itemButtons) {
      const isSelected = id === selectedId;
      btn.setAttribute("aria-selected", String(isSelected));
      btn.tabIndex = isSelected ? 0 : -1;
      btn.classList.toggle("is-selected", isSelected);
      btn.classList.toggle(
        "is-playing",
        playing &&
          (scope === "all" || isSelected) &&
          parsePreference(preferenceSelect.value) === "full",
      );
    }
    playSelectedBtn.setAttribute("aria-pressed", String(playing && scope === "solo"));
    playAllBtn.setAttribute("aria-pressed", String(playing && scope === "all"));
  }

  function syncShell(restartPlayback = false) {
    const mode = parseDemoMode(modeSelect.value, EditorMode.PREVIEW);
    const preference = parsePreference(preferenceSelect.value);
    const frameKey = parseFrameKey(frameSelect.value);
    const frame = basicMotionWallFrames[frameKey];
    const motionViewer = createWallMotionViewer({
      scope,
      selectedId,
      playing,
      preference,
    });

    const spec = getBasicMotionItem(selectedId)!;
    const playLabel =
      preference === "static"
        ? t("静态对照", "Static")
        : preference === "reduced"
          ? t("减少动效", "Reduced")
          : playing
            ? scope === "all"
              ? t("全部播放中(强干扰已防护)", "Playing all (intrusive guarded)")
              : t(`试播 ${spec.code}`, `Playing ${spec.code}`)
            : t("已停播", "Stopped");
    statusOutput.textContent = `${playLabel} · ${formatBasicMotionSummary(frame.values, locale)}`;

    updateItemDetails();
    render({
      mode,
      bindingValues: frame.values,
      dataRequestExecutor,
      locale,
      motionViewer,
    });

    const stage = hooks.getStage?.();
    if (restartPlayback && stage && mode !== EditorMode.EDIT) {
      // Restart finite scene-enter (B11/B12) and emphasis (B06/B07/B09) runs cleanly from t=0.
      stage.setMode(EditorMode.EDIT);
      stage.setMode(mode);
      stage.setMotionViewer(motionViewer);
    }
  }

  function selectItem(id: BasicMotionItemId, focusButton = false) {
    selectedId = id;
    hooks.onSelectNode?.(id);
    if (focusButton) itemButtons.get(id)?.focus();
    const shouldRestart = playing && scope === "solo";
    syncShell(shouldRestart);
  }

  function startPlayback(nextScope: "solo" | "all") {
    scope = nextScope;
    playing = true;
    if (parseDemoMode(modeSelect.value, EditorMode.PREVIEW) === EditorMode.EDIT) {
      modeSelect.value = EditorMode.PREVIEW;
    }
    if (parsePreference(preferenceSelect.value) === "static") {
      preferenceSelect.value = "full";
    }
    syncShell(true);
  }

  function stopPlayback(skipEntrance = false) {
    playing = false;
    const stage = hooks.getStage?.();
    if (stage) {
      if (skipEntrance) stage.motionEvents.skipEntrance();
      else if (scope === "solo") stage.motionEvents.stop(selectedId);
      else stage.motionEvents.skipEntrance();
    }
    syncShell(false);
  }

  function onPlaySelectedClick() {
    startPlayback("solo");
  }
  function onPlayAllClick() {
    startPlayback("all");
  }
  function onStopClick() {
    stopPlayback(false);
  }
  function onSkipEntranceClick() {
    hooks.getStage?.()?.motionEvents.skipEntrance();
    syncShell(false);
  }
  function onLeaveSceneClick() {
    selectedId = "b12";
    scope = "solo";
    playing = true;
    hooks.onSelectNode?.("b12");
    if (parseDemoMode(modeSelect.value, EditorMode.PREVIEW) === EditorMode.EDIT) {
      modeSelect.value = EditorMode.PREVIEW;
    }
    if (parsePreference(preferenceSelect.value) === "static") {
      preferenceSelect.value = "full";
    }
    const mode = parseDemoMode(modeSelect.value, EditorMode.PREVIEW);
    const preference = parsePreference(preferenceSelect.value);
    const motionViewer = createWallMotionViewer({
      scope,
      selectedId,
      playing,
      preference,
    });
    syncShell(false);
    const stage = hooks.getStage?.();
    if (stage && mode !== EditorMode.EDIT) {
      // Ensure Stage has exited EDIT and unpaused B12 before firing scene-exit synchronously.
      stage.setMode(mode);
      stage.setMotionViewer(motionViewer);
      stage.motionEvents.leaveScene();
    }
  }
  function onControlChange() {
    if (parsePreference(preferenceSelect.value) !== "full") {
      hooks.getStage?.()?.motionEvents.skipEntrance();
    }
    syncShell(false);
  }
  function onItemListClick(event: Event) {
    const target = event.target as HTMLElement | null;
    const id = target?.closest<HTMLButtonElement>("button[data-item-id]")?.dataset.itemId as
      | BasicMotionItemId
      | undefined;
    if (id && itemButtons.has(id)) {
      selectItem(id, false);
    }
  }
  function onItemListKeyDown(event: KeyboardEvent) {
    const index = BASIC_MOTION_ITEMS.findIndex((item) => item.id === selectedId);
    if (index < 0) return;
    let nextIndex = index;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        nextIndex = (index + 1) % BASIC_MOTION_ITEMS.length;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        nextIndex = (index - 1 + BASIC_MOTION_ITEMS.length) % BASIC_MOTION_ITEMS.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = BASIC_MOTION_ITEMS.length - 1;
        break;
      case "Enter":
        event.preventDefault();
        selectItem(selectedId, false);
        return;
      case " ":
        event.preventDefault();
        if (playing && scope === "solo") stopPlayback(false);
        else startPlayback("solo");
        return;
      case "Escape":
        event.preventDefault();
        stopPlayback(true);
        return;
      default:
        return;
    }
    event.preventDefault();
    selectItem(BASIC_MOTION_ITEMS[nextIndex]!.id, true);
  }

  playSelectedBtn.addEventListener("click", onPlaySelectedClick);
  playAllBtn.addEventListener("click", onPlayAllClick);
  stopBtn.addEventListener("click", onStopClick);
  skipEntranceBtn.addEventListener("click", onSkipEntranceClick);
  leaveSceneBtn.addEventListener("click", onLeaveSceneClick);
  preferenceSelect.addEventListener("change", onControlChange);
  frameSelect.addEventListener("change", onControlChange);
  modeSelect.addEventListener("change", onControlChange);
  itemList.addEventListener("click", onItemListClick);
  itemList.addEventListener("keydown", onItemListKeyDown);

  hooks.onSelectNode?.(selectedId);
  syncShell(false);

  return () => {
    playSelectedBtn.removeEventListener("click", onPlaySelectedClick);
    playAllBtn.removeEventListener("click", onPlayAllClick);
    stopBtn.removeEventListener("click", onStopClick);
    skipEntranceBtn.removeEventListener("click", onSkipEntranceClick);
    leaveSceneBtn.removeEventListener("click", onLeaveSceneClick);
    preferenceSelect.removeEventListener("change", onControlChange);
    frameSelect.removeEventListener("change", onControlChange);
    modeSelect.removeEventListener("change", onControlChange);
    itemList.removeEventListener("click", onItemListClick);
    itemList.removeEventListener("keydown", onItemListKeyDown);
    page.before(root);
    page.remove();
  };
}
