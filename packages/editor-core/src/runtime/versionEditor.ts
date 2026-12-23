import {
  materialIdentity,
  compareMaterialVersions,
  createAdoptMaterialCommand,
  prepareMaterialRelease,
  type MaterialOverride,
  type MaterialPublisher,
} from "../materials/versions";
import type { DeepReadonly, DocumentCommand } from "../commands/types";
import type { NodeInstance, MaterialItem } from "../types/schema";

export function mountVersionEditor(
  root: HTMLElement,
  english: boolean,
  node: DeepReadonly<NodeInstance>,
  nodes: DeepReadonly<NodeInstance[]>,
  catalog: DeepReadonly<MaterialItem[]>,
  host: MaterialPublisher | undefined,
  apply: (command: DocumentCommand) => void,
) {
  const { family, version } = materialIdentity(node.type);
  const source = catalog.find((m) => m.type === node.type);
  if (
    !version &&
    (source
      ? !["image", "svg"].includes(source.defaultVisual.renderType)
      : !catalog.some((m) => materialIdentity(m.type).family === family))
  )
    return () => {};
  const t = (zh: string, en: string) => (english ? en : zh);
  function button(name: string, title: string, action: () => void) {
    const el = document.createElement("button");
    el.type = "button";
    el.name = name;
    el.textContent = title;
    el.onclick = () => {
      if (root.isConnected && root.contains(el)) action();
    };
    return el;
  }
  const open = button(
    "versionOpen",
    t("物料版本", "Material versions") + " · " + (version || t("原版", "Original")),
    edit,
  );
  function close() {
    root.replaceChildren(open);
    open.focus();
  }
  function edit() {
    const cancel = button("versionCancel", t("取消", "Cancel"), close);
    const hint = document.createElement("p");
    hint.textContent =
      family +
      " · " +
      t(
        "共享模板更新同步到引用者。发布物料不会自动升级，切换只影响当前实例。",
        "Template updates sync to subscribers. Publishing leaves instances unchanged. Switching affects this instance only.",
      );
    const list = document.createElement("select");
    list.setAttribute("aria-label", t("目标版本", "Target version"));
    list.name = "versionTarget";
    for (const m of catalog) {
      const id = materialIdentity(m.type);
      if (id.family === family && m.type !== node.type)
        list.add(new Option(m.name + " · " + (id.version || t("原版", "Original")), m.type));
    }
    const diff = document.createElement("div");
    function check(title: string) {
      const label = document.createElement("label"),
        box = document.createElement("input");
      box.type = "checkbox";
      label.append(box, title);
      return { label, box };
    }
    const reset = check(t("改用目标版本的图层、帧和轴心", "Use target layers, frames and pivot"));
    function compare() {
      const d = compareMaterialVersions(node, catalog, list.value, reset.box.checked);
      const info = document.createElement("p");
      const names: Record<MaterialOverride, string> = {
        pivot: t("轴心", "Pivot"),
        bitmapLayers: t("分层", "Layers"),
        svgPart: t("SVG 部件", "SVG part"),
        frameAsset: t("帧", "Frames"),
      };
      info.textContent = [
        t("新增", "Added") + " " + (d.added.join(", ") || "—"),
        t("删除", "Removed") + " " + (d.removed.join(", ") || "—"),
        t("改名", "Renamed") + " " + (d.renamed.join(", ") || "—"),
        t("实例覆盖", "Overrides") + " " + (d.overrides.map((k) => names[k]).join(", ") || "—"),
      ].join(" · ");
      const repair = check(t("确认重新关联到 ", "Confirm relink to ") + d.repair);
      const adopt = button("versionAdopt", t("切换到所选版本", "Switch to selected version"), () =>
        apply(createAdoptMaterialCommand(node, catalog, list.value, d.repair, reset.box.checked)),
      );
      adopt.disabled = d.blocked || !!d.repair;
      repair.box.onchange = () => {
        adopt.disabled = d.blocked || !repair.box.checked;
      };
      diff.replaceChildren(info);
      if (d.blocked)
        diff.append(
          t(
            "部件不可用，请重置覆盖或选择兼容版本。",
            "Part unavailable. Reset overrides or choose a compatible version.",
          ),
        );
      else if (d.repair) diff.append(repair.label);
      diff.append(adopt);
    }
    root.replaceChildren(hint, cancel);
    if (list.length) {
      root.append(list, reset.label, diff);
      list.onchange = reset.box.onchange = compare;
      compare();
    }
    if (!source) {
      root.append(t("当前版本缺失", "Current version missing"));
      cancel.focus();
      return;
    }
    const fields = document.createElement("div"),
      preview = document.createElement("div");
    function input(title: string, value: string) {
      const label = document.createElement("label"),
        el = document.createElement("input");
      el.value = value;
      el.oninput = () => preview.replaceChildren();
      label.append(title, el);
      fields.append(label);
      return el;
    }
    const id = input(t("物料 ID", "Material ID"), family),
      v = input(t("版本", "Version"), ""),
      name = input(t("名称", "Name"), source.name);
    const publish = button("versionPublish", t("预览发布范围", "Preview publication"), () =>
      review(false),
    );
    publish.disabled = !host?.canPublish(family);
    const save = button("versionSave", t("另存为新物料", "Save as new material"), () =>
      review(true),
    );
    save.disabled = !host;
    function review(fork: boolean) {
      const error = t(
        "请检查物料 ID、版本、部件和发布权限。新物料需使用未占用的 ID。",
        "Check ID, version, parts and permissions. New materials need an unused ID.",
      );
      try {
        if (!host || fork === (id.value === family)) throw new Error();
        const plan = prepareMaterialRelease(nodes, node, catalog, id.value, v.value, name.value);
        const confirm = button(
          "versionConfirm",
          fork ? t("确认另存", "Confirm save") : t("确认发布", "Confirm publication"),
          () => {
            if (!plan.publish(host)) preview.textContent = error;
            else close();
          },
        );
        preview.replaceChildren(
          plan.type +
            " · " +
            t("本图实例", "Instances in document") +
            " " +
            plan.affected.length +
            " " +
            plan.affected.join(", "),
          confirm,
        );
      } catch {
        preview.textContent = error;
      }
    }
    root.append(fields, publish, save, preview);
    cancel.focus();
  }
  root.replaceChildren(open);
  return () => root.replaceChildren();
}
