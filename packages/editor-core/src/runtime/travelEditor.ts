import type { ReadonlyEditorDocument } from "../commands/types";
import { supportsBodyTransform, type PathTravel } from "../types/schema";

export function attachTravelEditor(
  host: HTMLElement,
  doc: ReadonlyEditorDocument,
  zh: boolean,
  save: (id: string, rule: PathTravel | null) => void,
  id?: string,
) {
  const nodes = doc.nodes.filter((n) => supportsBodyTransform(n.type));
  const paths = doc.nodes.filter((n) => n.geometryData);
  const owner = host.ownerDocument;
  const hint = owner.createElement("p");
  hint.textContent = zh
    ? "实测仅跟随里程。示意仅在工艺展示或混合画布播放。缺少路径时请重新选择管道或连接路径。"
    : "Measured travel uses mileage only. Demos play on process or mixed canvases. Replace a missing path with a pipe or connection route.";
  host.append(hint);
  if (!nodes.length) return;
  const form = owner.createElement("form");
  form.className = "flex min-w-0 flex-wrap items-end gap-2";
  host.append(form);
  function field<T extends HTMLSelectElement | HTMLInputElement>(
    el: T,
    name: string,
    label: string,
  ) {
    const wrap = owner.createElement("label");
    wrap.className = "flex max-w-full flex-col gap-1";
    el.className = "ek-manager-control max-w-40";
    el.name = "travel" + name;
    el.required = true;
    wrap.append(label, el);
    form.append(wrap);
    return el;
  }
  function select(name: string, label: string, options: string[][], value?: string) {
    const el = field(owner.createElement("select"), name, label);
    for (const [key, text] of options) el.add(new Option(text, key));
    if (value) el.value = value;
    return el;
  }
  function input(
    name: string,
    label: string,
    value: string | number | boolean,
    min?: number,
    max?: number,
  ) {
    const el = field(owner.createElement("input"), name, label);
    if (typeof value === "boolean") {
      el.type = "checkbox";
      el.required = false;
      el.checked = value;
    } else {
      if (typeof value === "number") Object.assign(el, { type: "number", min, max, step: "any" });
      else el.pattern = ".*\\S.*";
      el.value = String(value);
    }
    return el;
  }
  const node = select(
    "Node",
    zh ? "对象" : "Object",
    nodes.map((n) => [n.id, n.name + " · " + n.id]),
    id,
  );
  function render() {
    form.replaceChildren(node.parentElement!);
    const current = nodes.find((n) => n.id === node.value)!;
    const prior = current.motion?.travel;
    const measured = prior?.mode === "measured" ? prior : undefined;
    const demo = prior?.mode === "demo" ? prior : undefined;
    const device = measured?.device ?? doc.dataSources.bindings[current.id];
    const path = select(
      "Path",
      zh ? "参照路径" : "Reference path",
      paths.map((n) => [n.id, n.name + " · " + n.id]),
      prior?.pathId,
    );
    if (!path.value)
      path.add(
        new Option(
          (zh ? "缺少路径" : "Missing path") + " · " + (prior?.pathId ?? "—"),
          "",
          true,
          true,
        ),
      );
    const mode = select(
      "Mode",
      zh ? "来源" : "Source",
      [
        ["measured", zh ? "实测里程" : "Measured mileage"],
        ["demo", zh ? "示意行程" : "Illustrative trip"],
      ],
      prior?.mode,
    );
    const offset = input(
      "Offset",
      zh ? "法向偏移 (px)" : "Normal offset (px)",
      prior?.offset ?? 0,
      -100000,
      100000,
    );
    const end = input("End", zh ? "终点 (%)" : "Endpoint (%)", prior?.end ?? 100, 0, 100);
    const follow = input("Follow", zh ? "跟随朝向" : "Follow direction", prior?.follow ?? true);
    const connection = select(
      "Connection",
      zh ? "连接" : "Connection",
      Object.values(doc.dataSources.connections).map((c) => [c.id, c.name]),
      device?.connectionId,
    );
    const source = input("Device", zh ? "设备 ID" : "Device ID", device?.deviceId ?? "");
    const property = input(
      "Property",
      zh ? "里程字段" : "Mileage field",
      measured?.propertyId ?? "",
    );
    const max = input(
      "Max",
      zh ? "终点里程" : "Mileage at endpoint",
      measured?.max ?? 100,
      Number.MIN_VALUE,
      Number.MAX_VALUE,
    );
    const duration = input(
      "Duration",
      zh ? "时长 (ms)" : "Duration (ms)",
      demo?.durationMs ?? 5000,
      100,
      86400000,
    );
    const loop = input("Loop", zh ? "循环" : "Loop", demo?.loop ?? false);
    function toggle() {
      for (const el of [connection, source, property, max, duration, loop]) {
        const hidden = (el === duration || el === loop) !== (mode.value === "demo");
        el.disabled = hidden;
        el.parentElement!.style.display = hidden ? "none" : "";
      }
    }
    mode.onchange = toggle;
    toggle();
    const button = owner.createElement("button");
    button.className = "ek-manager-control";
    button.name = "saveTravel";
    button.textContent = zh ? "保存路径运动" : "Save travel";
    form.append(button);
    form.onsubmit = (e) => {
      e.preventDefault();
      const common = {
        pathId: path.value,
        offset: offset.valueAsNumber,
        end: end.valueAsNumber,
        follow: follow.checked,
        enabled: measured && !measured.device ? true : (prior?.enabled ?? true),
      };
      save(
        current.id,
        mode.value === "demo"
          ? { ...common, mode: "demo", durationMs: duration.valueAsNumber, loop: loop.checked }
          : {
              ...common,
              mode: "measured",
              device: { connectionId: connection.value, deviceId: source.value.trim() },
              propertyId: property.value.trim(),
              max: max.valueAsNumber,
            },
      );
    };
  }
  node.onchange = render;
  render();
  node.focus();
}
