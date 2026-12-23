import { openFrameEditor } from "./frameEditor";
import { bitmapSources, bitmapSource } from "../materials/bitmapLayers";
import type { BitmapLayer, MaterialItem, NodeInstance } from "../types/schema";
import type { DeepReadonly } from "../commands/types";

export function mountBitmapEditor(
  root: HTMLElement,
  english: boolean,
  node: DeepReadonly<NodeInstance>,
  materials: DeepReadonly<MaterialItem[]>,
  save: (layers: BitmapLayer[] | null) => void,
  saveFrames?: (asset: import("../materials/frameAsset").FrameAsset | null) => void,
) {
  const source = materials.find((m) => m.type === node.type);
  if (
    source?.defaultVisual.renderType !== "image" ||
    (source.impeller && !source.impeller.bitmap) ||
    source.valveHandle
  )
    return () => {};
  const options = materials.filter(
    (m) => m.defaultVisual.renderType === "image" && m.defaultVisual.src,
  );
  const names = english
    ? { base: "Base", blade: "Blades", cover: "Cover" }
    : { base: "底图", blade: "叶片", cover: "前盖" };
  const t = (zh: string, en: string) => (english ? en : zh);
  function button(name: string, title: string, click: () => void) {
    const el = document.createElement("button");
    el.type = "button";
    el.name = name;
    el.textContent = title;
    el.onclick = click;
    return el;
  }
  const hint = document.createElement("p");
  hint.textContent = t(
    "GIF / 动态 WebP 仅显示静态封面。需要控播时，请使用帧序列。单图可整体变换或叠加运行标记。裁剪无法还原遮挡处。独转需三张对齐的图片，按从后到前排列。",
    "GIF and animated WebP display a static cover only. Use a frame sequence for playback. Transform a single image or overlay a running marker. Cropping cannot recover hidden pixels. For rotation, supply three aligned images, back to front.",
  );
  const open = button("bitmapOpen", t("风机图片分层", "Fan image layers"), edit);
  const frames = button("frameOpen", t("帧序列 / 精灵图", "Frame sequence / sprite sheet"), () => {
    if (saveFrames)
      openFrameEditor(
        root,
        node.frameAsset,
        options,
        t,
        button,
        () => {
          close();
          frames.focus();
        },
        saveFrames,
      );
  });
  frames.hidden = !saveFrames;
  function close() {
    root.replaceChildren(hint, open, frames);
    open.focus();
  }
  function edit() {
    const roles: BitmapLayer["role"][] = ["base", "blade", "cover"];
    const draft: BitmapLayer[] =
      node.bitmapLayers?.map((l) => ({ ...l })) ??
      roles.map((role) => ({ role, type: "", opacity: 1, visible: true }));
    const list = document.createElement("div");
    const apply = button("bitmapApply", t("应用分层", "Apply layers"), () => {
      close();
      save(draft);
    });
    function validate() {
      apply.disabled = !bitmapSources(draft, source?.defaultVisual.src, (type) =>
        bitmapSource(options, type),
      );
    }
    function render() {
      list.replaceChildren();
      draft.forEach((layer, index) => {
        const row = document.createElement("div");
        const label = document.createElement("label");
        label.textContent = names[layer.role];
        const select = document.createElement("select");
        select.name = "bitmap-" + layer.role;
        select.add(new Option(t("选择不同的图片", "Choose distinct images"), ""));
        for (const m of options) {
          const option = new Option(m.name + " · " + m.type, m.type);
          option.disabled =
            layer.role === "blade" && m.defaultVisual.src === source?.defaultVisual.src;
          select.add(option);
        }
        if (layer.type && !options.some((m) => m.type === layer.type))
          select.add(new Option(t("缺失 · ", "Missing · ") + layer.type, layer.type));
        select.value = layer.type;
        select.onchange = () => {
          layer.type = select.value;
          validate();
        };
        label.append(select);
        const alpha = document.createElement("label");
        const range = document.createElement("input");
        range.type = "range";
        range.min = "0";
        range.max = "1";
        range.step = "0.01";
        range.value = String(layer.opacity);
        const caption = document.createElement("span");
        function update() {
          layer.opacity = range.valueAsNumber;
          caption.textContent =
            names[layer.role] +
            t(" 不透明度 ", " opacity ") +
            Math.round(layer.opacity * 100) +
            "%";
        }
        range.oninput = update;
        update();
        alpha.append(caption, range);
        const toggle = button(
          "bitmapVisible-" + layer.role,
          names[layer.role] + t(" 可见", " visible"),
          () => {
            layer.visible = !layer.visible;
            sync();
          },
        );
        function sync() {
          toggle.setAttribute("aria-pressed", String(layer.visible));
          toggle.textContent =
            names[layer.role] +
            (layer.visible ? t(" · 显示", " · Visible") : t(" · 隐藏", " · Hidden"));
        }
        sync();
        row.append(label, alpha, toggle);
        for (const delta of [-1, 1]) {
          const to = index + delta;
          const move = button(
            (delta < 0 ? "bitmapUp-" : "bitmapDown-") + layer.role,
            names[layer.role] + (delta < 0 ? t(" ↑ 后移", " ↑ Back") : t(" ↓ 前移", " ↓ Forward")),
            () => {
              draft.splice(index, 1);
              draft.splice(to, 0, layer);
              render();
              list.querySelector<HTMLSelectElement>("[name=bitmap-" + layer.role + "]")?.focus();
            },
          );
          move.disabled = !draft[to];
          row.append(move);
        }
        list.append(row);
      });
      validate();
    }
    render();
    root.replaceChildren(hint, list, apply, button("bitmapCancel", t("取消", "Cancel"), close));
    if (node.bitmapLayers)
      root.append(
        button(
          "bitmapRemove",
          t("恢复单图并保留动效配置", "Restore original and keep rules"),
          () => {
            close();
            save(null);
          },
        ),
      );
    list.querySelector("select")?.focus();
  }
  root.append(hint, open, frames);
  return () => root.replaceChildren();
}
