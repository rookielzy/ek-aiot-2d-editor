import {
  validFrameAsset,
  MIN_FPS,
  MAX_FPS,
  MAX_FRAMES,
  type FrameAsset,
} from "../materials/frameAsset";
import type { DeepReadonly } from "../commands/types";
import type { MaterialItem } from "../types/schema";

export function openFrameEditor(
  root: HTMLElement,
  asset: DeepReadonly<FrameAsset> | undefined,
  options: DeepReadonly<MaterialItem[]>,
  t: (zh: string, en: string) => string,
  button: (name: string, title: string, click: () => void) => HTMLButtonElement,
  close: () => void,
  save: (next: FrameAsset | null) => void,
) {
  root.replaceChildren();
  const types = [...(asset?.types ?? [])];
  const hint = document.createElement("p");
  hint.textContent = t(
    "按顺序添加 PNG/WebP。精灵图只添加一张，按行读取。帧号从 1 开始，工艺或混合画布预览时播放。",
    "Add PNG/WebP in order. Use one sheet in row order. Frames start at 1. Preview in process or mixed mode.",
  );
  root.append(hint);
  function field(title: string, el: HTMLSelectElement | HTMLInputElement) {
    const label = document.createElement("label");
    label.className = "block min-w-0";
    el.className = "block w-full min-w-0";
    label.append(title, el);
    root.append(label);
    el.oninput = () => refresh(false);
    el.onchange = () => refresh(false);
  }
  const source = document.createElement("select");
  source.name = "frameSource";
  for (const m of options) source.add(new Option(m.name + " · " + m.type, m.type));
  field(t("图片", "Image"), source);
  const list = document.createElement("p");
  list.className = "break-all";
  const add = button("frameAdd", t("添加帧", "Add frame"), () => {
    types.push(source.value);
    refresh(true);
  });
  const undo = button("framePop", t("移除末帧", "Remove last"), () => {
    types.pop();
    refresh(true);
  });
  root.append(add, undo, list);
  function number(title: string, value: number, min = 1) {
    const el = document.createElement("input");
    el.type = "number";
    el.min = String(min);
    el.value = String(value);
    field(title, el);
    return el;
  }
  const columns = number(t("列", "Columns"), asset?.grid?.columns ?? 1);
  const rows = number(t("行", "Rows"), asset?.grid?.rows ?? 1);
  const fps = number(t("帧率", "FPS"), asset?.fps ?? 12, MIN_FPS);
  fps.step = "any";
  fps.max = String(MAX_FPS);
  const start = number(t("起始帧", "First frame"), (asset?.start ?? 0) + 1);
  const end = number(t("结束帧", "Last frame"), (asset?.end ?? 0) + 1);
  const cycles = number(t("次数（0 无限）", "Cycles (0 forever)"), asset?.cycles ?? 0, 0);
  const stop = number(
    t("停止帧（0 保持）", "Stop frame (0 hold)"),
    typeof asset?.stop === "number" ? asset.stop + 1 : 0,
    0,
  );
  const direction = document.createElement("select");
  direction.add(new Option(t("正向", "Forward"), "forward"));
  direction.add(new Option(t("反向", "Reverse"), "reverse"));
  direction.add(new Option(t("交替", "Alternate"), "alternate"));
  direction.value = asset?.direction ?? "forward";
  field(t("方向", "Direction"), direction);
  function read() {
    const grid = { columns: columns.valueAsNumber, rows: rows.valueAsNumber };
    return {
      types,
      ...(grid.columns === 1 && grid.rows === 1 ? {} : { grid }),
      fps: fps.valueAsNumber,
      start: start.valueAsNumber - 1,
      end: end.valueAsNumber - 1,
      cycles: cycles.valueAsNumber,
      stop: stop.valueAsNumber === 0 ? "hold" : stop.valueAsNumber - 1,
      direction: direction.value,
    };
  }
  const error = document.createElement("p");
  error.setAttribute("role", "status");
  const apply = button("frameApply", t("应用帧动画", "Apply frames"), () => {
    const draft = read();
    if (validFrameAsset(draft)) {
      close();
      save(draft);
    }
  });
  function refresh(reset: boolean) {
    const count = columns.valueAsNumber * rows.valueAsNumber;
    if (reset) end.value = String(Math.max(1, types.length, count));
    list.textContent = types.join(" → ");
    add.disabled = !source.value || types.length >= MAX_FRAMES || (count > 1 && types.length > 0);
    undo.disabled = !types.length;
    apply.disabled =
      !validFrameAsset(read()) || types.some((type) => !options.some((o) => o.type === type));
    error.textContent = apply.disabled
      ? t(
          `检查图片、帧区间、帧率 (${MIN_FPS}–${MAX_FPS}) 和网格，最多 ${MAX_FRAMES} 帧。`,
          `Check images, range, FPS (${MIN_FPS}–${MAX_FPS}) and grid. Max ${MAX_FRAMES} frames.`,
        )
      : "";
  }
  columns.oninput = rows.oninput = () => refresh(true);
  root.append(error, apply, button("frameCancel", t("取消", "Cancel"), close));
  if (asset)
    root.append(
      button("frameRemove", t("删除帧动画", "Remove frames"), () => {
        close();
        save(null);
      }),
    );
  refresh(false);
  source.focus();
}
