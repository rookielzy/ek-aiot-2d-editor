import { isTextNodeType } from "../utils/nodeTypes";
import { createUuid } from "@ek-aiot/uuid";
import type { ReadonlyEditorDocument } from "../commands/types";
import { supportsBodyTransform } from "../types/schema";
import type { MotionEventRule } from "./motionEvents";

export function attachSceneEditor(
  host: HTMLElement,
  doc: ReadonlyEditorDocument,
  zh: boolean,
  save: (id: string, rules: MotionEventRule[]) => void,
) {
  const owner = host.ownerDocument;
  const nodes = doc.nodes.filter((n) => supportsBodyTransform(n.type));
  const hint = owner.createElement("p");
  hint.textContent = zh
    ? "仅工艺和混合画布播放。为不同对象设置不同延迟可错峰进场。"
    : "Plays on process and mixed canvases. Set different delays to stagger objects.";
  host.append(hint);
  if (!nodes.length) return;
  function field<T extends HTMLInputElement | HTMLSelectElement>(
    el: T,
    name: string,
    label: string,
  ) {
    const wrap = owner.createElement("label");
    wrap.className = "flex max-w-full flex-col gap-1";
    el.className = "ek-manager-control max-w-40";
    el.name = "scene" + name;
    wrap.append(label, el);
    host.append(wrap);
    return el;
  }
  function select(name: string, label: string, options: string[][]) {
    const el = field(owner.createElement("select"), name, label);
    for (const [value, text] of options) el.add(new Option(text, value));
    return el;
  }
  const node = select(
    "Node",
    zh ? "对象" : "Object",
    nodes.map((n) => [n.id, n.name + " · " + n.id]),
  );
  const event = select("Event", zh ? "时机" : "Event", [
    ["scene-enter", zh ? "进场" : "Entrance"],
    ["scene-exit", zh ? "退场" : "Exit"],
  ]);
  const effect = select("Effect", zh ? "效果" : "Effect", [
    ["transition", zh ? "淡入淡出、滑动、缩放" : "Fade, slide, scale"],
    ["sweep", zh ? "扫光" : "Sweep"],
  ]);
  const fields = owner.createElement("div");
  fields.className = "flex flex-wrap gap-2";
  host.append(fields);
  function render() {
    fields.replaceChildren();
    const current = nodes.find((n) => n.id === node.value)!;
    const rules = current.motion?.events?.map((r) => ({ ...r })) ?? [];
    const prior = rules.find((r) => r.event === event.value && r.effect === effect.value);
    const sweep = effect.value === "sweep";
    function number(
      name: string,
      label: string,
      value: number,
      min: number,
      max: number,
      step = 1,
    ) {
      const el = field(owner.createElement("input"), name, label);
      fields.append(el.parentElement!);
      Object.assign(el, { type: "number", min, max, step, required: true, value });
      return el;
    }
    const delay = number("Delay", zh ? "延迟 (ms)" : "Delay (ms)", prior?.delayMs ?? 0, 0, 60000);
    const duration = number(
      "Duration",
      zh ? "时长 (ms)" : "Duration (ms)",
      prior?.durationMs ?? 1000,
      100,
      60000,
    );
    let settings: () => Partial<MotionEventRule>;
    if (sweep) {
      const angle = number("Angle", zh ? "角度 (°)" : "Angle (°)", prior?.angle ?? 0, -360, 360);
      const width = number(
        "Width",
        zh ? "光带宽度 (px)" : "Band width (px)",
        prior?.width ?? 32,
        1,
        4096,
      );
      const intensity = number(
        "Intensity",
        zh ? "强度" : "Intensity",
        prior?.intensity ?? 0.6,
        0,
        1,
        0.01,
      );
      const interval = number(
        "Interval",
        zh ? "间隔 (ms)" : "Interval (ms)",
        prior?.intervalMs ?? 0,
        0,
        60000,
      );
      const count = number("Count", zh ? "次数" : "Passes", prior?.count ?? 1, 1, 10);
      const left = number(
        "MaskLeft",
        zh ? "遮罩左边距 (%)" : "Left inset (%)",
        prior?.maskLeft ?? 0,
        0,
        99,
      );
      const right = number(
        "MaskRight",
        zh ? "遮罩右边距 (%)" : "Right inset (%)",
        prior?.maskRight ?? 0,
        0,
        99,
      );
      const top = number(
        "MaskTop",
        zh ? "遮罩上边距 (%)" : "Top inset (%)",
        prior?.maskTop ?? 0,
        0,
        99,
      );
      const bottom = number(
        "MaskBottom",
        zh ? "遮罩下边距 (%)" : "Bottom inset (%)",
        prior?.maskBottom ?? 0,
        0,
        99,
      );
      for (const [first, last] of [
        [left, right],
        [top, bottom],
      ] as const) {
        const constrain = () => {
          last.max = String(99 - first.valueAsNumber);
        };
        first.oninput = constrain;
        constrain();
      }
      const color = field(owner.createElement("input"), "Color", zh ? "颜色" : "Color");
      fields.append(color.parentElement!);
      color.type = "color";
      color.value = prior?.color ?? "#ffffff";
      settings = () => ({
        effect: "sweep",
        maskLeft: left.valueAsNumber,
        maskRight: right.valueAsNumber,
        maskTop: top.valueAsNumber,
        maskBottom: bottom.valueAsNumber,
        angle: angle.valueAsNumber,
        width: width.valueAsNumber,
        intensity: intensity.valueAsNumber,
        color: color.value,
        count: count.valueAsNumber,
        intervalMs: interval.valueAsNumber,
      });
    } else {
      const target = select("Target", zh ? "范围" : "Target", [
        ["body", zh ? "主体" : "Body"],
        ["whole", zh ? "含测点" : "Include readings"],
        ...(isTextNodeType(current.type) || current.businessData.dataBindings?.length
          ? [["text", zh ? "文本" : "Text"]]
          : []),
        ...(isTextNodeType(current.type) ||
        current.type === "rect" ||
        current.type === "circle" ||
        current.type === "polygon"
          ? []
          : [["icon", zh ? "图标" : "Icon"]]),
      ]);
      fields.append(target.parentElement!);
      target.value = prior?.target ?? "body";
      const fade = field(owner.createElement("input"), "Fade", zh ? "淡入淡出" : "Fade");
      fields.append(fade.parentElement!);
      fade.type = "checkbox";
      fade.checked = prior?.fade ?? true;
      const x = number("X", "X (px)", prior?.slideX ?? 0, -10000, 10000);
      const y = number("Y", "Y (px)", prior?.slideY ?? 0, -10000, 10000);
      const scale = number("Scale", zh ? "缩放倍数" : "Scale", prior?.scale ?? 1, 0, 10, 0.01);
      settings = () => ({
        effect: "transition",
        fade: fade.checked,
        target: target.value as MotionEventRule["target"],
        slideX: x.valueAsNumber,
        slideY: y.valueAsNumber,
        scale: scale.valueAsNumber,
      });
    }
    const button = owner.createElement("button");
    button.name = "saveScene";
    button.type = "button";
    button.className = "ek-manager-control";
    button.textContent = zh ? "保存场景效果" : "Save scene effect";
    button.disabled = !prior && rules.length >= 32;
    button.onclick = () => {
      for (const input of fields.querySelectorAll("input")) if (!input.reportValidity()) return;
      const rule: MotionEventRule = {
        id: prior?.id ?? createUuid(),
        event: event.value === "scene-enter" ? "scene-enter" : "scene-exit",
        color: prior?.color ?? "#ffffff",
        delayMs: delay.valueAsNumber,
        durationMs: duration.valueAsNumber,
        ...settings(),
      };
      if (prior) Object.assign(prior, rule);
      else rules.push(rule);
      save(current.id, rules);
    };
    fields.append(button);
  }
  node.onchange = event.onchange = effect.onchange = render;
  render();
  node.focus();
}
