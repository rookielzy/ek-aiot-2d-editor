import type { DeepReadonly } from "../commands/types";
import type { NodeInstance, MaterialItem } from "../types/schema";
import { cloneSvgPart, type SvgPartChange, type SvgPart } from "../materials/svgPart";
import { svgLayers, editableSvg, resolveImpeller } from "../materials/svgImport";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  return el;
}

export function mountSvgPartEditor(
  root: HTMLElement,
  english: boolean,
  node: DeepReadonly<NodeInstance>,
  material: DeepReadonly<MaterialItem> | undefined,
  save: (part: SvgPartChange) => void,
) {
  const draft = editableSvg(material);
  if (!draft) return () => {};
  const t = (zh: string, en: string) => (english ? en : zh);
  const target = node.motion?.rotation?.target;
  const current = node.svgPart === undefined ? material?.impeller?.svg?.definition : node.svgPart;
  const actual = resolveImpeller(node, material);
  const missing =
    target?.kind === "impeller" &&
    (target.partId !== actual?.partId || target.version !== actual.version);
  const open = element(
    "button",
    (missing ? t("修复 SVG 部件", "Repair SVG part") : t("编辑 SVG 部件", "Edit SVG part")) +
      " · " +
      node.name,
  );
  open.type = "button";
  open.name = "editSvgPart";
  let active: HTMLDialogElement | undefined;
  open.onclick = () => {
    if (!root.contains(open) || active) return;
    const dialog = element("dialog");
    dialog.className = "ek-part-dialog";
    active = dialog;
    dialog.classList.add("ek-svg-import");
    (root.closest(".ek-shell") ?? root).append(dialog);
    function close() {
      dialog.close?.();
      dialog.remove();
      active = undefined;
      open.focus();
    }
    function button(name: string, title: string, action: () => void) {
      const b = element("button", title);
      b.type = "button";
      b.name = name;
      b.onclick = () => {
        if (active === dialog && root.contains(open)) action();
      };
      return b;
    }
    const title = element("strong", open.textContent!);
    dialog.setAttribute("aria-label", title.textContent!);
    const body = element("div");
    body.className = "ek-part-body";
    const left = element("div"),
      fields = element("div"),
      tree = element("div"),
      canvas = element("div");
    body.append(left, fields);
    const status = element("p");
    status.role = "status";
    const actions = element("div");
    actions.className = "ek-svg-actions";
    dialog.append(title, body, status, actions);
    tree.className = "ek-part-tree";
    canvas.className = "ek-part-canvas";
    canvas.style.aspectRatio = draft.size.width + " / " + draft.size.height;
    canvas.style.maxWidth = (38 * draft.size.width) / draft.size.height + "vh";
    left.append(
      canvas,
      element(
        "p",
        t(
          "点选图形或勾选图层组合，拖动十字校准轴心。",
          "Select shapes or layers to group. Drag the cross to set the pivot.",
        ),
      ),
      tree,
    );
    // Only the canonical, allowlisted geometry is exposed to the document.
    const art = new DOMParser().parseFromString(
      decodeURIComponent(draft.preview.split(",")[1]!),
      "image/svg+xml",
    ).documentElement;
    const shapes = [art, ...art.querySelectorAll("*")];
    shapes.forEach((el) => el.removeAttribute("id"));
    if (!art.hasAttribute("viewBox"))
      art.setAttribute("viewBox", "0 0 " + draft.size.width + " " + draft.size.height);
    art.setAttribute("width", "100%");
    art.setAttribute("height", "100%");
    const axis = element("span", "+");
    axis.className = "ek-part-axis";
    canvas.append(art, axis);
    const checks = draft.layers.map(({ label, depth, element: index }, i) => {
      const row = element("label");
      row.style.paddingInlineStart = Math.min(10, depth) * 12 + "px";
      const tick = element("input");
      tick.type = "checkbox";
      tick.name = "layer-" + i;
      row.append(tick, label);
      tree.append(row);
      shapes[index]!.addEventListener("click", (e) => {
        e.stopPropagation();
        tick.click();
        row.scrollIntoView?.({ block: "nearest" });
      });
      return tick;
    });
    function field<T extends HTMLInputElement | HTMLSelectElement>(
      title: string,
      name: string,
      control: T,
    ) {
      const label = element("label", title);
      control.name = name;
      label.append(control);
      fields.append(label);
      return control;
    }
    function number(title: string, name: string) {
      const control = field(title, name, element("input"));
      control.type = "number";
      control.step = "any";
      return control;
    }
    function options(title: string, name: string, choices: Record<string, string>) {
      const control = field(title, name, element("select"));
      for (const [value, text] of Object.entries(choices)) control.add(new Option(text, value));
      return control;
    }
    const name = field(t("部件名称", "Part name"), "partName", element("input"));
    const x = number(t("轴心 X %", "Pivot X %"), "partPivotX"),
      y = number(t("轴心 Y %", "Pivot Y %"), "partPivotY");
    const reset = button("resetPartPivot", t("恢复中心", "Center pivot"), () => {
      x.value = y.value = "50";
      change();
    });
    fields.append(reset);
    const effect = options(t("可用效果", "Effect"), "partEffect", {
      rotation: t("旋转", "Rotation"),
      static: t("仅静态", "Static only"),
    });
    const speed = number(t("默认转速 rpm", "Default rpm"), "partSpeed");
    speed.min = "0";
    const direction = options(t("方向", "Direction"), "partDirection", {
      clockwise: t("顺时针", "Clockwise"),
      counterclockwise: t("逆时针", "Counterclockwise"),
    });
    const initial = options(t("初始状态", "Initial state"), "partInitial", {
      stopped: t("静止", "Stopped"),
      pending: t("生成待绑定规则", "Create pending rule"),
    });
    const input = field(t("待绑运行字段", "Run field to bind"), "partInput", element("input"));
    if (node.motion?.rotation)
      fields.append(
        element(
          "small",
          t("保留已有规则及其参数。", "Existing rule and parameters are preserved."),
        ),
      );
    if (missing)
      fields.append(
        element(
          "strong",
          t("修复时沿用原部件 ID 和版本", "Repair keeps the original ID and version") +
            " · " +
            target.partId,
        ),
      );
    const selected = () => checks.flatMap((c, i) => (c.checked ? [i] : []));
    let identity = draft.define([0], t("叶轮", "Impeller"));
    let dirty = false;
    function load(part: DeepReadonly<SvgPart>) {
      identity = {
        ...cloneSvgPart(part),
        ...(missing ? { partId: target.partId, version: target.version } : {}),
      };
      checks.forEach((c, i) => (c.checked = part.layers.includes(i)));
      name.value = part.name;
      x.value = String(part.pivotX);
      y.value = String(part.pivotY);
      speed.value = String(part.rpm);
      direction.value = part.direction;
      input.value = part.propertyId;
      initial.value = part.initial;
      effect.value = part.effect;
    }
    function read(): SvgPart {
      return {
        ...identity,
        layers: selected(),
        name: name.value.trim(),
        pivotX: x.valueAsNumber,
        pivotY: y.valueAsNumber,
        rpm: speed.valueAsNumber,
        direction: direction.value === "clockwise" ? "clockwise" : "counterclockwise",
        propertyId: input.value.trim(),
        effect: effect.value === "static" ? "static" : "rotation",
        initial: initial.value === "pending" ? "pending" : "stopped",
      };
    }
    function validated() {
      const part = read();
      try {
        return { part, svg: draft!.impeller(part).svg! };
      } catch (e) {
        status.textContent =
          e instanceof Error && e.message === "SVG > 8"
            ? t("最多 8 段分离的旋转图层", "Up to 8 separate rotating stacks")
            : t("请选择图层，并检查名称及参数。", "Select layers and check the name and values.");
      }
    }
    const test = button("testSvgPart", t("试转", "Test spin"), () => {
      if (canvas.querySelector("img")) {
        refresh();
        return;
      }
      const data = validated();
      if (!data) return;
      const { part, svg } = data;

      art.setAttribute("style", "display:none");
      svgLayers(svg).forEach(({ src, rotating }) => {
        const layer = element("img");
        layer.src = src;
        layer.alt = "";
        if (rotating && part.rpm > 0) {
          layer.style.transformOrigin = part.pivotX + "% " + part.pivotY + "%";
          layer.style.animation =
            "ek-part-spin " +
            60 / part.rpm +
            "s linear infinite " +
            (part.direction === "clockwise" ? "normal" : "reverse");
        }
        canvas.append(layer);
      });
      test.textContent = t("停止", "Stop");
    });
    const apply = button("applySvgPart", t("应用", "Apply"), () => {
      const data = validated();
      if (!data) return;
      close();
      save(data.part);
    });
    function cancel() {
      if (!dirty) return close();
      refresh();
      const resume = button("continueSvgPart", t("继续编辑", "Keep editing"), () => {
        refresh();
        name.focus();
      });
      status.replaceChildren(
        t("修改尚未应用。", "Unsaved changes."),
        resume,
        button("discardSvgPart", t("放弃修改", "Discard"), close),
      );
      resume.focus();
    }
    actions.append(test, button("cancelSvgPart", t("取消", "Cancel"), cancel), apply);
    if (current || actual)
      actions.prepend(
        button("deleteSvgPart", t("删除部件", "Delete part"), () => {
          close();
          save(null);
        }),
      );
    if (node.svgPart !== undefined)
      actions.prepend(
        button("resetSvgPart", t("恢复目录定义", "Restore catalog part"), () => {
          close();
          save("inherit");
        }),
      );
    function refresh() {
      canvas.querySelectorAll("img").forEach((el) => el.remove());
      art.removeAttribute("style");

      test.textContent = t("试转", "Test spin");
      const count = selected().length;
      status.textContent = t("已选图层", "Selected layers") + " · " + count;
      checks.forEach((c, i) =>
        shapes[draft!.layers[i]!.element]!.classList.toggle("ek-part-selected", c.checked),
      );
      axis.style.left = x.value + "%";
      axis.style.top = y.value + "%";
      apply.disabled = !count;
      const off = effect.value === "static";
      test.disabled = off || !count;
      initial.disabled = off || !!node.motion?.rotation;
      speed.disabled = direction.disabled = input.disabled = off;
    }
    function change() {
      dirty = true;
      refresh();
    }
    dialog.oninput = change;
    axis.onpointerdown = (e) => {
      axis.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    axis.onpointermove = (e) => {
      if (!axis.hasPointerCapture(e.pointerId)) return;
      const rect = canvas.getBoundingClientRect();
      function snap(offset: number, size: number) {
        const pct = (offset * 100) / size;
        return String(
          [0, 50, 100].find((v) => Math.abs(v - pct) * size < 500) ?? Number(pct.toFixed(2)),
        );
      }
      x.value = snap(e.clientX - rect.left, rect.width);
      y.value = snap(e.clientY - rect.top, rect.height);
      change();
    };
    const details = element("details");
    details.append(element("summary", t("部件定义 JSON", "Part definition JSON")));
    const json = element("textarea");
    json.name = "partJson";
    json.setAttribute("aria-label", "JSON");
    details.append(
      json,
      button("importPart", t("载入定义", "Load definition"), () => {
        try {
          const part = draft.importPart(json.value);
          draft.impeller(part);
          load(part);
          change();
        } catch {
          status.textContent = t("定义无效或图稿不匹配", "Invalid definition or artwork mismatch");
        }
      }),
      button("exportPart", t("生成定义", "Generate definition"), () => {
        const data = validated();
        if (data) {
          json.value = JSON.stringify(data.part);
          json.select();
        }
      }),
    );
    left.append(details);
    dialog.onkeydown = (e) => e.stopPropagation();
    dialog.oncancel = (e) => {
      e.preventDefault();
      cancel();
    };
    load({
      ...identity,
      layers: [],
    });
    if (current) {
      try {
        load(draft.importPart(JSON.stringify(current)));
      } catch {
        /* Artwork changed. Require manual selection. */
      }
    }
    refresh();
    if (dialog.showModal) dialog.showModal();
    else dialog.open = true;
    name.focus();
  };
  root.append(open);
  return () => {
    if (active) {
      const shell = active.closest(".ek-shell");
      active.remove();
      if (shell?.isConnected) {
        const notice = element(
          "div",
          t(
            "编辑目标或模式已更改，部件草稿已失效。",
            "Target or mode changed. Part draft expired.",
          ),
        );
        notice.className = "ek-part-expired";
        notice.role = "alert";
        shell.append(notice);
        setTimeout(() => notice.remove(), 4000);
      }
    }
    active = undefined;
    root.replaceChildren();
  };
}
