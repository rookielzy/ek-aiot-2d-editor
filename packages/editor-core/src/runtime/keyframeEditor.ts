import {
  curves,
  validEasing,
  type SequenceKey,
  type Easing,
  type SequenceInput,
} from "../types/scenario";
import { ease } from "./easing";
import type { DeepReadonly } from "../commands/types";

export function editKeys(
  host: HTMLElement,
  input: DeepReadonly<SequenceInput>,
  duration: number,
  initial: number,
  zh: boolean,
  save: ((keys: SequenceKey[]) => void) | undefined,
  seek: (at: number) => void,
) {
  const owner = host.ownerDocument;
  const keys = input.keyframes ?? [];
  function field<K extends "input" | "select">(tag: K, name: string, title: string) {
    const label = owner.createElement("label");
    label.textContent = title + " ";
    const el = owner.createElement(tag);
    el.name = name;
    el.className = "rounded border px-1 " + (tag === "input" ? "w-20" : "");
    label.append(el);
    host.append(label);
    return el;
  }
  function number(name: string, title: string, value: number) {
    const el = field("input", name, title);
    el.type = "number";
    el.step = "any";
    el.value = String(value);
    el.oninput = refresh;
    return el;
  }
  function action(name: string, title: string, click: () => void) {
    const el = owner.createElement("button");
    el.type = "button";
    el.name = name;
    el.textContent = title;
    el.className = "rounded border px-1 disabled:opacity-50";
    el.onclick = click;
    host.append(el);
    return el;
  }
  const time = number("keyTime", zh ? "轮内毫秒" : "Cycle ms", initial);
  time.min = "0";
  time.max = String(duration);
  time.step = "1";
  const value = number("keyValue", zh ? "模拟值" : "Simulated value", Number(input.value));
  const curve = field("select", "keyCurve", zh ? "时间缓动（到此帧）" : "Time easing (incoming)");
  for (const [id, title] of Object.entries({ ...curves, bezier: "贝塞尔" })) {
    const option = owner.createElement("option");
    option.value = id;
    option.textContent = zh ? title : id;
    curve.append(option);
  }
  curve.onchange = refresh;
  const controls = ["x1", "y1", "x2", "y2"] as const;
  const points = controls.map((name, i) => number(name, name, [0.25, 0.1, 0.25, 1][i]!));
  const graph = owner.createElementNS("http://www.w3.org/2000/svg", "svg");
  graph.setAttribute("width", "120");
  graph.setAttribute("height", "64");
  graph.setAttribute("viewBox", "0 -40 100 180");
  graph.setAttribute("preserveAspectRatio", "none");
  function line(color: string) {
    const path = owner.createElementNS(graph.namespaceURI!, "polyline");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", color);
    path.setAttribute("vector-effect", "non-scaling-stroke");
    graph.append(path);
    return path;
  }
  line("#94a3b8").setAttribute("points", "100,100 0,100 0,0 100,0");
  const path = line("#2563eb");
  host.append(graph);
  const error = owner.createElement("span");
  error.role = "alert";
  host.append(error);
  action("resetCurve", zh ? "重置线性" : "Reset linear", () => {
    curve.value = "linear";
    refresh();
  });
  function easing() {
    const [x1, y1, x2, y2] = points.map((p) => p.valueAsNumber);
    const e = curve.value === "bezier" ? { x1, y1, x2, y2 } : curve.value;
    return validEasing(e) ? e : undefined;
  }
  const submit = action("saveKey", zh ? "新增或更新关键帧" : "Add or update key", () => {
    const at = time.valueAsNumber;
    const key = { at, value: value.valueAsNumber, easing: easing() };
    save?.([...keys.filter((k) => k.at !== at), key].sort((a, b) => a.at - b.at));
  });
  function refresh() {
    for (const p of points) p.parentElement!.hidden = curve.value !== "bezier";
    const e = easing();
    error.textContent = !e
      ? "0 ≤ x ≤ 1, −10 ≤ y ≤ 10"
      : !time.value || !time.validity.valid || !value.value
        ? "0 – " + duration + " ms · " + (zh ? "请输入数值" : "Enter a value")
        : "";
    submit.disabled = !save || !!error.textContent;
    path.setAttribute(
      "points",
      e
        ? Array.from({ length: 101 }, (_, i) => i + "," + (100 - 100 * ease(e, i / 100))).join(" ")
        : "",
    );
  }
  function load(at: number, v: number, e: Easing = "linear") {
    time.value = String(at);
    value.value = String(v);
    curve.value = typeof e === "string" ? e : "bezier";
    if (typeof e === "object") controls.forEach((name, i) => (points[i]!.value = String(e[name])));
    refresh();
  }
  for (const key of keys) {
    action("selectKey-" + key.at, key.at + " ms · " + key.value, () => {
      load(key.at, key.value, key.easing);
      seek(key.at);
    });
    action("deleteKey-" + key.at, zh ? "删除" : "Delete", () =>
      save?.(keys.filter((k) => k !== key)),
    ).disabled = !save;
  }
  const selected = keys.find((k) => k.at === initial);
  if (selected) load(initial, selected.value, selected.easing);
  else refresh();
  return (key: SequenceKey) => load(key.at, key.value, key.easing);
}
