import {
  EditorMode,
  exportProjectPackage,
  openProjectPackage,
  preflightProjectMaterials,
  type CanvasPurpose,
  type EditorDocument,
  type MaterialItem,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import {
  createDemoDeviceExecutor,
  parseDemoMode,
  type DemoLocale,
  type DemoShellProps,
} from "./demoControls";
import {
  createMaterialDemoDocument,
  createMaterialDemoMaterials,
  formatMaterialDemoSummary,
  materialDemoFrames,
  MISSING_RESOURCE_SIMULATION_TYPES,
  type MaterialDemoFrameKey,
} from "./materialDemo";
import "./station.css";

export type MaterialMotionPreference = "full" | "reduced" | "static";

export interface MaterialDemoControlHooks {
  readonly getStage?: () => StageHandle | null;
  readonly getDocument?: () => EditorDocument;
  readonly getMaterials?: () => readonly MaterialItem[];
  readonly onResetDocument?: (doc: EditorDocument) => void;
  readonly onSetPurpose?: (purpose: CanvasPurpose) => void;
}

const VALID_PREFERENCES = new Set<string>(["full", "reduced", "static"]);
const VALID_PURPOSES = new Set<string>(["process", "monitoring", "mixed", "training"]);

function parsePreference(value: string): MaterialMotionPreference {
  return VALID_PREFERENCES.has(value) ? (value as MaterialMotionPreference) : "full";
}

function parsePurpose(value: string): CanvasPurpose {
  return VALID_PURPOSES.has(value) ? (value as CanvasPurpose) : "process";
}

function parseFrameKey(value: string): MaterialDemoFrameKey {
  return Object.prototype.hasOwnProperty.call(materialDemoFrames, value)
    ? (value as MaterialDemoFrameKey)
    : "running";
}

/**
 * Mounts the shared Custom Material Authoring demo controls outside the editor shell root
 * so switching conditions, simulating missing assets, or testing offline project packages
 * never remounts the editor shell.
 */
export function mountMaterialDemoControls(
  root: HTMLElement,
  initialDocument: EditorDocument,
  initialMaterials: readonly MaterialItem[],
  render: (props: DemoShellProps) => void,
  hooks: MaterialDemoControlHooks = {},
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
  bar.className = "station-controls basic-wall-controls material-demo-controls";
  bar.ariaLabel = t("自定义物料案例控制", "Custom material demo controls");

  const title = document.createElement("strong");
  title.textContent = t(
    "自定义物料制作 · SVG 分层、遮罩与帧序列",
    "Custom Material Authoring · SVG Parts, Masks & Frames",
  );

  const sampleSelect = document.createElement("select");
  sampleSelect.dataset.control = "frame";
  sampleSelect.ariaLabel = t("工况", "Condition");
  for (const [key, frame] of Object.entries(materialDemoFrames)) {
    sampleSelect.add(new Option(en ? frame.en : frame.zh, key));
  }
  sampleSelect.value = "running";

  const modeSelect = document.createElement("select");
  modeSelect.dataset.control = "mode";
  modeSelect.ariaLabel = t("模式", "Mode");
  modeSelect.add(new Option(t("展示", "Display"), EditorMode.DISPLAY));
  modeSelect.add(new Option(t("编辑", "Edit"), EditorMode.EDIT));
  modeSelect.add(new Option(t("预览", "Preview"), EditorMode.PREVIEW));
  modeSelect.value = EditorMode.DISPLAY;

  const purposeSelect = document.createElement("select");
  purposeSelect.dataset.control = "purpose";
  purposeSelect.ariaLabel = t("画布用途", "Canvas purpose");
  purposeSelect.add(new Option(t("工艺展示 (process)", "Process"), "process"));
  purposeSelect.add(new Option(t("生产监控 (monitoring)", "Monitoring"), "monitoring"));
  purposeSelect.add(new Option(t("混合场景 (mixed)", "Mixed"), "mixed"));
  purposeSelect.add(new Option(t("培训演示 (training)", "Training"), "training"));
  purposeSelect.value = initialDocument.canvas.motion?.purpose ?? "process";

  const preferenceSelect = document.createElement("select");
  preferenceSelect.dataset.control = "preference";
  preferenceSelect.ariaLabel = t("动效偏好", "Motion preference");
  preferenceSelect.add(new Option(t("完整动效", "Full motion"), "full"));
  preferenceSelect.add(new Option(t("减少动效", "Reduced motion"), "reduced"));
  preferenceSelect.add(new Option(t("静态替代", "Static fallback"), "static"));
  preferenceSelect.value = "full";

  const missingBtn = document.createElement("button");
  missingBtn.type = "button";
  missingBtn.dataset.action = "toggle-missing";
  missingBtn.setAttribute("aria-pressed", "false");
  missingBtn.textContent = t("模拟缺资源", "Simulate missing assets");

  const exportPkgBtn = document.createElement("button");
  exportPkgBtn.type = "button";
  exportPkgBtn.dataset.action = "export-package";
  exportPkgBtn.textContent = t("导出工程包", "Export package");

  const reopenPkgBtn = document.createElement("button");
  reopenPkgBtn.type = "button";
  reopenPkgBtn.dataset.action = "reopen-package";
  reopenPkgBtn.disabled = true;
  reopenPkgBtn.textContent = t("离线重开工程包", "Reopen offline package");

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.dataset.action = "reset-demo";
  resetBtn.textContent = t("重置案例", "Reset demo");

  const back = document.createElement("a");
  back.href = "./";
  back.textContent = "Playground";

  bar.append(
    title,
    sampleSelect,
    modeSelect,
    purposeSelect,
    preferenceSelect,
    missingBtn,
    exportPkgBtn,
    reopenPkgBtn,
    resetBtn,
    back,
  );

  const info = document.createElement("div");
  info.className = "process-demo-info material-demo-info";

  const catalogBadge = document.createElement("span");
  catalogBadge.className = "process-source-badge";
  catalogBadge.dataset.status = "complete";

  const summaryOutput = document.createElement("output");
  summaryOutput.dataset.output = "summary";

  const statusText = document.createElement("span");
  statusText.dataset.output = "status";
  statusText.setAttribute("role", "status");

  info.append(catalogBadge, summaryOutput, statusText);
  header.append(bar, info);
  page.append(header, root);

  const dataRequestExecutor = createDemoDeviceExecutor(initialDocument);
  let baseMaterials: MaterialItem[] = structuredClone([...initialMaterials]);
  let simulateMissing = false;
  let reopenedOffline = false;
  let exportedPackageJson: string | null = null;
  let statusMessage = t(
    "就绪：可切换工况、在编辑态调整 SVG 路径组合/轴心/遮罩/帧序列，或模拟缺资源与工程包离线重开。",
    "Ready: switch conditions, edit SVG parts/pivots/masks/frames in Edit mode, or test missing assets & offline package reopen.",
  );

  function activeMaterials(): MaterialItem[] {
    if (!simulateMissing) return baseMaterials;
    return baseMaterials.filter((m) => !MISSING_RESOURCE_SIMULATION_TYPES.includes(m.type));
  }

  function currentCatalogForPreflight(): readonly MaterialItem[] {
    const provided = hooks.getMaterials?.();
    const active = activeMaterials();
    if (!provided) return active;
    const customTypes = new Set(baseMaterials.map((m) => m.type));
    const builtins = provided.filter((m) => !customTypes.has(m.type));
    return [...builtins, ...active];
  }

  function renderAll(): void {
    const frameKey = parseFrameKey(sampleSelect.value);
    const frame = materialDemoFrames[frameKey];
    const mode = parseDemoMode(modeSelect.value, EditorMode.DISPLAY);
    const preference = parsePreference(preferenceSelect.value);
    const materials = activeMaterials();

    const doc = hooks.getDocument?.() ?? initialDocument;
    const issues = preflightProjectMaterials(
      doc.nodes,
      currentCatalogForPreflight(),
      doc.canvas.motion?.library,
    );

    missingBtn.setAttribute("aria-pressed", String(simulateMissing));
    missingBtn.textContent = simulateMissing
      ? t("重关联恢复资源", "Relink missing assets")
      : t("模拟缺资源", "Simulate missing assets");

    if (simulateMissing) {
      catalogBadge.dataset.status = "missing";
      catalogBadge.textContent = t(
        `模拟缺资源 · ${issues.length} 项待修复`,
        `Simulated missing · ${issues.length} issues`,
      );
    } else if (reopenedOffline) {
      catalogBadge.dataset.status = "offline";
      catalogBadge.textContent = t(
        "工程包离线重开 · 无原目录",
        "Offline package · No host catalog",
      );
    } else {
      catalogBadge.dataset.status = "complete";
      catalogBadge.textContent = t("完整自定义物料目录", "Complete custom catalog");
    }

    summaryOutput.textContent = formatMaterialDemoSummary(frame.values, locale);
    statusText.textContent = statusMessage;

    render({
      mode,
      bindingValues: frame.values,
      dataRequestExecutor,
      locale,
      motionViewer: { mode: preference, previewSource: "live" },
      materials,
    });
  }

  const onSelectChange = () => {
    renderAll();
  };

  const onPurposeChange = () => {
    const nextPurpose = parsePurpose(purposeSelect.value);
    hooks.onSetPurpose?.(nextPurpose);
    statusMessage = t(
      `画布用途已切至 ${nextPurpose}（帧序列与示意效果仅在 process/mixed 播放）。`,
      `Canvas purpose switched to ${nextPurpose} (frame sequences & illustrations play in process/mixed only).`,
    );
    renderAll();
  };

  const onToggleMissing = () => {
    simulateMissing = !simulateMissing;
    const doc = hooks.getDocument?.() ?? initialDocument;
    const issues = preflightProjectMaterials(
      doc.nodes,
      currentCatalogForPreflight(),
      doc.canvas.motion?.library,
    );
    statusMessage = simulateMissing
      ? t(
          `已移除 ${MISSING_RESOURCE_SIMULATION_TYPES.join("、")}，受影响设备已提供静态替代并保留原配置（待修复：${issues.join(", ")}）。`,
          `Removed ${MISSING_RESOURCE_SIMULATION_TYPES.join(", ")}; affected nodes fell back to static covers with config preserved (issues: ${issues.join(", ")}).`,
        )
      : t(
          "已按精确物料 ID 重关联，原部件、轴心参数与遮罩配置全部恢复。",
          "Relinked by exact material ID; original parts, pivot parameters, and masks restored.",
        );
    renderAll();
  };

  const onExportPackage = async () => {
    const doc = hooks.getDocument?.() ?? initialDocument;
    const catalog = currentCatalogForPreflight();
    try {
      const json = await exportProjectPackage(doc, catalog);
      exportedPackageJson = json;
      reopenPkgBtn.disabled = false;
      const parsed = openProjectPackage(json);
      statusMessage = t(
        `已导出完整工程包：含 ${parsed.materials.length} 项物料、零凭证、缺失检查 ${parsed.issues.length} 项。`,
        `Exported project package: ${parsed.materials.length} materials, zero credentials, ${parsed.issues.length} issues.`,
      );
    } catch (error) {
      statusMessage = t(
        `工程包导出失败：${String(error)}`,
        `Package export failed: ${String(error)}`,
      );
    }
    renderAll();
  };

  const onReopenPackage = () => {
    if (!exportedPackageJson) return;
    try {
      const opened = openProjectPackage(exportedPackageJson);
      simulateMissing = false;
      reopenedOffline = true;
      baseMaterials = structuredClone(opened.materials);
      purposeSelect.value = opened.document.canvas.motion?.purpose ?? "process";
      hooks.onResetDocument?.(opened.document);
      statusMessage = t(
        `已从工程包离线重开（不依赖原目录），加载 ${opened.materials.length} 项打包物料，待修复 ${opened.issues.length} 项。`,
        `Reopened offline from package without original catalog (${opened.materials.length} packaged materials, ${opened.issues.length} issues).`,
      );
    } catch (error) {
      statusMessage = t(
        `工程包重开失败：${String(error)}`,
        `Package reopen failed: ${String(error)}`,
      );
    }
    renderAll();
  };

  const onResetDemo = () => {
    simulateMissing = false;
    reopenedOffline = false;
    exportedPackageJson = null;
    reopenPkgBtn.disabled = true;
    baseMaterials = createMaterialDemoMaterials();
    sampleSelect.value = "running";
    modeSelect.value = EditorMode.DISPLAY;
    purposeSelect.value = "process";
    preferenceSelect.value = "full";
    hooks.onResetDocument?.(createMaterialDemoDocument("process"));
    statusMessage = t(
      "已重置自定义物料案例与完整物料目录。",
      "Reset custom material demo document and full material catalog.",
    );
    renderAll();
  };

  sampleSelect.addEventListener("change", onSelectChange);
  modeSelect.addEventListener("change", onSelectChange);
  preferenceSelect.addEventListener("change", onSelectChange);
  purposeSelect.addEventListener("change", onPurposeChange);
  missingBtn.addEventListener("click", onToggleMissing);
  exportPkgBtn.addEventListener("click", () => {
    void onExportPackage();
  });
  reopenPkgBtn.addEventListener("click", onReopenPackage);
  resetBtn.addEventListener("click", onResetDemo);

  renderAll();

  return () => {
    sampleSelect.removeEventListener("change", onSelectChange);
    modeSelect.removeEventListener("change", onSelectChange);
    preferenceSelect.removeEventListener("change", onSelectChange);
    purposeSelect.removeEventListener("change", onPurposeChange);
    missingBtn.removeEventListener("click", onToggleMissing);
    reopenPkgBtn.removeEventListener("click", onReopenPackage);
    resetBtn.removeEventListener("click", onResetDemo);
    page.before(root);
    page.remove();
  };
}
