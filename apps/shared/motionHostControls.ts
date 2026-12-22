import {
  checkMotionPublish,
  createHeadlessEditor,
  projectScenarioInputs,
  registerMotionEffect,
  type DocumentCommandExecutionResult,
  type EditorDocument,
  type EditorModeType,
  type MotionEventRule,
  type StageHandle,
  type BindingValues,
  type MotionViewer,
} from "@ek-aiot/2d-editor-core";
import { brokenLink, createHostDocument, repairValve, reviewPump } from "./motionHost";
import { stationFrames } from "./station";
import "./station.css";

interface Shell {
  exportDocument(): EditorDocument;
  setMotionEvents(
    id: string,
    events: readonly MotionEventRule[],
  ): DocumentCommandExecutionResult | undefined;
}
export interface HostProps {
  mode: EditorModeType;
  layout: "canvas-only";
  locale: "zh-CN" | "en-US";

  motionViewer: MotionViewer;
  bindingValues: BindingValues;
  canReadMotionValue: () => boolean;
}
export type MotionShellMount = (
  doc: EditorDocument,
  initial: HostProps,
  ready: (stage: StageHandle | null) => void,
) => {
  shell: () => Shell | null;
  update: (props: HostProps) => void;
  destroy: () => void;
};

export function mountMotionHost(root: HTMLElement, mount: MotionShellMount) {
  const en = new URLSearchParams(location.search).get("lang") === "en";
  const label = (zh: string, english: string) => (en ? english : zh);
  const page = document.createElement("div");
  page.className = "station-page";
  const bar = document.createElement("nav");
  bar.className = "station-controls motion-host-controls";
  bar.ariaLabel = label("宿主动效控制 · 模拟数据", "Host motion controls · Synthetic data");
  root.before(page);
  page.append(bar, root);
  const mode = document.createElement("select");
  mode.ariaLabel = label("模式", "Mode");
  mode.add(new Option(label("展示", "Display"), "display"));
  mode.add(new Option(label("预览", "Preview"), "preview"));
  mode.add(new Option(label("编辑", "Edit"), "edit"));
  const sample = document.createElement("select");
  sample.ariaLabel = label("推送工况", "Incoming data");
  for (const [key, frame] of Object.entries(stationFrames))
    sample.add(new Option(en ? frame.en : frame.zh, key));
  sample.value = "running";
  bar.append(label("模拟数据", "Synthetic data"), mode, sample);
  const status = document.createElement("output");
  const diagnostics = document.createElement("span");
  const effect = document.createElement("span");
  const events = document.createElement("span");
  const lifecycle = document.createElement("span");
  let stage: StageHandle | null = null;
  let unsubscribe: (() => void) | undefined;
  let unregister: (() => void) | undefined;
  let paused = false,
    still = false,
    simulating = false,
    count = 0;
  const deny = () => false;
  const values = () => stationFrames[sample.value as keyof typeof stationFrames].values;
  function props(): HostProps {
    return {
      mode: mode.value as EditorModeType,
      layout: "canvas-only",
      locale: en ? "en-US" : "zh-CN",
      bindingValues: values(),
      motionViewer: { paused, quality: still ? "static" : "auto", previewSource: "live" },
      canReadMotionValue: deny,
    };
  }
  function ready(next: StageHandle | null) {
    unsubscribe?.();
    stage = next;
    unsubscribe = stage?.motionEvents.subscribe((event) => {
      if (event.ruleId === "locate") lifecycle.textContent = event.ruleId + " · " + event.type;
      if (event.type === "host") events.textContent = "host × " + ++count;
    });
  }
  const baseline = createHeadlessEditor({ initialDocument: createHostDocument() }).exportDocument();
  function start() {
    count = 0;
    lifecycle.textContent = "";
    events.textContent = "host × 0";
    return mount(structuredClone(baseline), props(), ready);
  }
  let instance = start();
  function update() {
    instance.update(props());
  }
  function restore() {
    stage?.setMotionSimulation(null);
    simulating = false;
  }
  mode.onchange = () => {
    restore();
    status.textContent = "";
    update();
  };
  sample.onchange = update;
  function button(caption: string, run: (shell: Shell, handle: StageHandle) => void) {
    const b = document.createElement("button");
    b.textContent = caption;
    b.type = "button";
    b.onclick = () => {
      const shell = instance.shell();
      if (!stage || !shell) {
        status.textContent = label("等待画布", "Waiting for canvas");
        return;
      }
      try {
        status.textContent = "";
        run(shell, stage);
      } catch (error) {
        status.textContent = String(error);
      }
    };
    bar.append(b);
    return b;
  }
  const pause = button(label("暂停", "Pause"), () => {
    paused = !paused;
    pause.textContent = paused ? label("继续", "Resume") : label("暂停", "Pause");
    update();
  });

  const quality = button(label("静态", "Static"), () => {
    still = !still;
    quality.textContent = still ? label("动态", "Animate") : label("静态", "Static");
    update();
  });

  button(label("模拟停机", "Simulate stop"), (shell, handle) => {
    if (mode.value !== "preview") {
      status.textContent = label("请切换至预览", "Switch to preview");
      return;
    }
    const doc = shell.exportDocument();
    const { connectionId, deviceId } = doc.dataSources.bindings.pump!;
    handle.setMotionSimulation(
      projectScenarioInputs(doc, [
        { connectionId, deviceId, propertyId: "run", kind: "boolean", value: false },
      ]),
    );
    simulating = true;
  });
  button(label("恢复推送", "Resume feed"), restore);
  function validate(shell: Shell) {
    const doc = shell.exportDocument();
    const issue = brokenLink(doc);
    const report = checkMotionPublish(doc);
    link.title = report.issues.map((i) => i.code + " · " + i.detail).join("\n");
    link.textContent =
      (issue?.detail ?? "pump → valve") +
      " · " +
      report.issues.filter((i) => i.severity === "error").length +
      " errors";
  }
  const link = document.createElement("span");
  button(label("校验", "Validate"), validate);
  button(label("修复引用", "Repair link"), (shell) => {
    const result = shell.setMotionEvents("valve", repairValve(shell.exportDocument()));
    status.textContent =
      result?.status === "failed" ? result.message : (result?.status ?? "read-only");
    validate(shell);
  });
  button(label("定位阀门", "Locate valve"), (_, handle) =>
    handle.motionEvents.emit("valve", "locate"),
  );
  button(label("注册试播", "Register and play"), () => {
    if (unregister) return;
    effect.textContent = "registered";
    unregister = registerOpening(effect, label("开度", "Opening"));
  });
  function remove() {
    unregister?.();
    unregister = undefined;
  }
  button(label("移除效果", "Remove effect"), remove);
  function stop() {
    ready(null);
    remove();
    instance.destroy();
    effect.textContent = "";
    link.textContent = "";
    diagnostics.textContent = "";
  }
  button(label("重建", "Remount"), () => {
    stop();
    simulating = false;
    instance = start();
  });
  bar.append(
    status,
    link,
    events,
    lifecycle,
    effect,
    label("画布 / Headless", "Stage / Headless"),
    diagnostics,
  );
  const timer = window.setInterval(() => {
    const shell = instance.shell();
    if (!shell || !stage) return;
    if (!link.textContent) validate(shell);
    const expected = reviewPump(baseline, simulating ? stationFrames.stopped.values : values());
    const text = formatDiagnostics(stage, expected);
    if (diagnostics.textContent !== text) diagnostics.textContent = text;
  }, 200);
  return () => {
    window.clearInterval(timer);
    stop();
    page.before(root);
    page.remove();
  };
}

function registerOpening(effect: HTMLElement, title: string) {
  return registerMotionEffect({
    id: "station.opening",
    version: "1",
    targets: ["valve"],
    label: title,
    fields: [{ key: "percent", label: "%", min: 0, max: 100, initial: 0, bindable: true }],
    create: () => ({
      frame: (seconds, { percent }) => {
        const text = percent + "%";
        if (effect.textContent !== "frame " + text) effect.textContent = "frame " + text;
        return { text, x: 8 * Math.sin(seconds * 2), y: 4 };
      },
      dispose() {
        effect.textContent = "disposed";
      },
    }),
    staticFrame: ({ percent }) => percent + "%",
  });
}
function formatDiagnostics(stage: StageHandle, expected: ReturnType<typeof reviewPump>) {
  const report = stage.inspectMotion?.("pump");
  const input = report?.rotation?.inputs[0];
  const metrics = stage.getMotionMetrics?.();

  return [
    report?.source,
    report?.rotation?.feedback + " / " + expected,
    report?.paused ? "paused" : report?.rotation?.playback,
    input && !input.visible && !("value" in input) ? "redacted" : "—",
    metrics?.level,
    metrics?.reason,
  ]
    .filter(Boolean)
    .join(" · ");
}
