import {
  type EditorModeType,
  type EditorDocument,
  type DataRequestExecutor,
  type MotionViewer,
  type BindingValues,
} from "@ek-aiot/2d-editor-core";
import { stationFrames } from "./station";
import "./station.css";

export interface StationProps {
  dataRequestExecutor: DataRequestExecutor;
  mode: EditorModeType;
  bindingValues: BindingValues;
  locale: "zh-CN" | "en-US";
  motionViewer: MotionViewer;
}

// The controls live outside the editor root so changing telemetry never remounts the document.
export function mountStationControls(
  root: HTMLElement,
  initialDocument: EditorDocument,
  render: (props: StationProps) => void,
) {
  const en = new URLSearchParams(location.search).get("lang") === "en";
  const bar = document.createElement("nav");
  bar.className = "station-controls";
  const title = document.createElement("strong");
  title.textContent = en ? "Cooling station · Simulation" : "智慧冷站 · 模拟";
  const stage = document.createElement("div");
  stage.className = "station-page";
  root.before(stage);
  stage.append(bar, root);
  const sample = document.createElement("select");
  sample.ariaLabel = en ? "Scenario" : "工况";
  for (const [id, frame] of Object.entries(stationFrames))
    sample.add(new Option(en ? frame.en : frame.zh, id));
  sample.value = "running";
  const mode = document.createElement("select");
  mode.ariaLabel = en ? "Mode" : "模式";
  mode.add(new Option(en ? "Display" : "展示", "display"));
  mode.add(new Option(en ? "Edit" : "编辑", "edit"));
  mode.add(new Option(en ? "Preview" : "预览", "preview"));
  const still = document.createElement("input");
  still.type = "checkbox";
  const label = document.createElement("label");
  label.append(still, en ? " Static" : " 静态");
  const output = document.createElement("output");
  const back = document.createElement("a");
  back.href = "./";
  back.textContent = "Playground";
  bar.append(title, sample, mode, label, output, back);
  const devices = initialDocument.nodes.flatMap(({ id, name }) => {
    const binding = initialDocument.dataSources.bindings[id];
    return binding ? [{ deviceId: binding.deviceId, deviceName: name }] : [];
  });
  // List the simulated devices in edit mode. Only the selected frame supplies readings.
  const dataRequestExecutor: DataRequestExecutor = ({ url }) => ({
    status: 200,
    body: new URL(url).pathname.endsWith("/api/devices") ? JSON.stringify(devices) : "[]",
    contentType: "application/json",
    headers: {},
  });
  function update() {
    const { values } = stationFrames[sample.value as keyof typeof stationFrames];
    output.textContent =
      (values["meter:flow"] ?? "—") + " m³/h · " + (values["valve:opening"] ?? "—") + "%";
    render({
      mode: mode.value as EditorModeType,
      bindingValues: values,
      dataRequestExecutor,
      locale: en ? "en-US" : "zh-CN",
      motionViewer: { mode: still.checked ? "static" : "full", previewSource: "live" },
    });
  }
  bar.addEventListener("change", update);
  update();
}
