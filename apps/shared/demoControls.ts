import {
  EditorMode,
  type BindingValues,
  type DataRequestExecutor,
  type EditorDocument,
  type EditorModeType,
  type HostAlarms,
  type MaterialItem,
  type MotionViewer,
  type ScopedBindingValue,
} from "@ek-aiot/2d-editor-core";
import "./station.css";

export type DemoLocale = "zh-CN" | "en-US";

export type DemoThemeMode = "light" | "dark" | "system";

export interface DemoAppearanceProps {
  theme?: DemoThemeMode;
  accentColor?: string;
}

export const DEMO_ACCENT_COLOR_OPTIONS = [
  { value: "", label: "默认强调色" },
  { value: "#3155ff", label: "工业蓝 (#3155ff)" },
  { value: "#087e72", label: "深青绿 (#087e72)" },
  { value: "#d97706", label: "工业琥珀 (#d97706)" },
  { value: "#e11d48", label: "警示红 (#e11d48)" },
] as const;

const VALID_THEMES = new Set<string>(["light", "dark", "system"]);

export function readDemoAppearanceFromQuery(
  search: string = typeof location !== "undefined" ? location.search : "",
): DemoAppearanceProps {
  const query = new URLSearchParams(search);
  const rawTheme = query.get("theme")?.trim() ?? "";
  const rawAccent = query.get("accent")?.trim() ?? "";
  const appearance: DemoAppearanceProps = {};
  if (VALID_THEMES.has(rawTheme)) {
    appearance.theme = rawTheme as DemoThemeMode;
  }
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(rawAccent)) {
    appearance.accentColor = rawAccent;
  }
  return appearance;
}

export interface DemoShellProps extends DemoAppearanceProps {
  dataRequestExecutor: DataRequestExecutor;
  mode: EditorModeType;
  bindingValues: BindingValues;
  scopedBindingValues?: readonly ScopedBindingValue[];
  hostAlarms?: HostAlarms;
  locale: DemoLocale;
  motionViewer: MotionViewer;
  materials?: MaterialItem[];
}

export interface DemoFrame {
  zh: string;
  en: string;
  values: BindingValues;
  hostAlarms?: HostAlarms;
}

export interface DemoCaseDefinition {
  id: string;
  title: { zh: string; en: string };
  createDocument: () => EditorDocument;
  createMaterials?: () => MaterialItem[];
  frames: Record<string, DemoFrame>;
  defaultFrame: string;
  formatOutput: (values: BindingValues, locale: DemoLocale, hostAlarms?: HostAlarms) => string;
}

const VALID_MODES = new Set<string>(Object.values(EditorMode));

export function parseDemoMode(
  value: string,
  fallback: EditorModeType = EditorMode.DISPLAY,
): EditorModeType {
  return VALID_MODES.has(value) ? (value as EditorModeType) : fallback;
}

export function createDemoDeviceExecutor(initialDocument: EditorDocument): DataRequestExecutor {
  const devices = initialDocument.nodes.flatMap(({ id, name }) => {
    const binding = initialDocument.dataSources.bindings[id];
    return binding ? [{ deviceId: binding.deviceId, deviceName: name }] : [];
  });
  // List the simulated devices in edit mode. Only the selected frame supplies readings.
  return ({ url }) => ({
    status: 200,
    body: new URL(url).pathname.endsWith("/api/devices") ? JSON.stringify(devices) : "[]",
    contentType: "application/json",
    headers: {},
  });
}

// The controls live outside the editor root so changing telemetry never remounts the document.
export function mountDemoControls(
  root: HTMLElement,
  demoCase: DemoCaseDefinition,
  initialDocument: EditorDocument,
  render: (props: DemoShellProps) => void,
): () => void {
  const en = new URLSearchParams(location.search).get("lang") === "en";
  const locale: DemoLocale = en ? "en-US" : "zh-CN";
  const bar = document.createElement("nav");
  bar.className = "station-controls";
  const title = document.createElement("strong");
  title.textContent = en ? demoCase.title.en : demoCase.title.zh;
  const stage = document.createElement("div");
  stage.className = "station-page";
  root.before(stage);
  stage.append(bar, root);

  const sample = document.createElement("select");
  sample.ariaLabel = en ? "Scenario" : "工况";
  for (const [id, frame] of Object.entries(demoCase.frames)) {
    sample.add(new Option(en ? frame.en : frame.zh, id));
  }
  sample.value = demoCase.defaultFrame;

  const mode = document.createElement("select");
  mode.ariaLabel = en ? "Mode" : "模式";
  mode.add(new Option(en ? "Display" : "展示", EditorMode.DISPLAY));
  mode.add(new Option(en ? "Edit" : "编辑", EditorMode.EDIT));
  mode.add(new Option(en ? "Preview" : "预览", EditorMode.PREVIEW));

  const still = document.createElement("input");
  still.type = "checkbox";
  const label = document.createElement("label");
  label.append(still, en ? " Static" : " 静态");

  const output = document.createElement("output");
  const back = document.createElement("a");
  back.href = "./";
  back.textContent = "Playground";

  bar.append(title, sample, mode, label, output, back);

  const dataRequestExecutor = createDemoDeviceExecutor(initialDocument);

  function update() {
    const frame = demoCase.frames[sample.value] ?? demoCase.frames[demoCase.defaultFrame];
    const values = frame?.values ?? {};
    const hostAlarms = frame?.hostAlarms ?? {};
    output.textContent = demoCase.formatOutput(values, locale, hostAlarms);
    render({
      mode: parseDemoMode(mode.value, EditorMode.DISPLAY),
      bindingValues: values,
      hostAlarms,
      dataRequestExecutor,
      locale,
      motionViewer: { mode: still.checked ? "static" : "full", previewSource: "live" },
    });
  }

  bar.addEventListener("change", update);
  update();

  return () => {
    bar.removeEventListener("change", update);
    stage.before(root);
    stage.remove();
  };
}
