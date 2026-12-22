import type { MaterialItem } from "../types/schema";
import { inspectSvg, SVG_MAX_BYTES } from "../materials/svgImport";

export function mountSvgImport(
  root: HTMLElement,
  english: boolean,
  save: (item: MaterialItem) => void,
  place: (input: { materialType: string; dropWorld: { x: number; y: number } }) => void,
) {
  const t = (zh: string, en: string) => (english ? en : zh);
  const input = document.createElement("input");
  input.type = "file";
  input.name = "svgFile";
  input.accept = ".svg,image/svg+xml";
  input.hidden = true;
  const panel = document.createElement("div");
  const button = (name: string, title: string, action: () => void) => {
    const b = document.createElement("button");
    b.name = name;
    b.type = "button";
    b.textContent = title;
    b.onclick = () => {
      if (root.contains(b)) action();
    };
    return b;
  };
  const open = button("svgImport", t("导入 SVG", "Import SVG"), () => input.click());
  root.append(open, input, panel);
  let reader: FileReader | undefined;
  function reset() {
    reader?.abort();
    reader = undefined;
    panel.replaceChildren();
    input.disabled = open.hidden = false;
    open.focus();
  }
  function edit(draft: ReturnType<typeof inspectSvg>, file: string) {
    const preview = document.createElement("img");
    preview.alt = t("静态预览", "Static preview");
    preview.src = draft.preview;
    const previews = document.createElement("div");
    previews.className = "ek-svg-previews";
    previews.append(preview);
    panel.append(previews);
    function field(title: string, control: HTMLInputElement | HTMLSelectElement) {
      const label = document.createElement("label");
      label.append(title, control);
      panel.append(label);
    }
    const name = document.createElement("input");
    name.name = "svgName";
    name.value = file.replace(/\.svg$/i, "");
    field(t("物料名称", "Material name"), name);
    const select = document.createElement("select");
    select.name = "svgCandidate";
    select.add(new Option(t("仅静态图", "Static only"), ""));
    draft.candidates.forEach(({ label }, i) => select.add(new Option(label, String(i))));
    const part = document.createElement("input");
    part.name = "svgPart";
    const isolated = preview.cloneNode() as HTMLImageElement;
    isolated.alt = t("所选部件", "Selected part");
    if (draft.candidates.length) {
      field(t("候选部件", "Candidate part"), select);
      previews.append(isolated);
      field(t("部件名称", "Part name"), part);
    } else {
      const note = document.createElement("span");
      note.textContent = draft.unsupported
        ? t("仅保留安全静态图，已略过 ", "Static fallback, skipped ") + draft.unsupported
        : draft.layers.length
          ? t(
              "添加到画布后，选中实例并点击「编辑 SVG 部件」组合路径。",
              "Place on canvas, then select Edit SVG part to group paths.",
            )
          : t("无可选路径", "No selectable paths");
      panel.append(note);
    }
    const confirm = button("svgConfirm", t("确认导入", "Confirm import"), () => {
      if (confirm.disabled) return;
      const material = draft.confirm(
        name.value,
        select.value ? { index: Number(select.value), name: part.value } : undefined,
      );
      reset();
      save(material);
      const add = button("svgPlace", t("添加到画布", "Add to canvas") + " · " + material.name, () =>
        place({
          materialType: material.type,
          dropWorld: {
            x: 24 + material.defaultVisual.width / 2,
            y: 24 + material.defaultVisual.height / 2,
          },
        }),
      );
      panel.append(add);
      add.focus();
    });
    function validate() {
      confirm.disabled = !name.value.trim() || (!!select.value && !part.value.trim());
    }
    function updateSelection() {
      isolated.hidden = !select.value;
      if (part.parentElement) part.parentElement.hidden = !select.value;
      if (select.value) isolated.src = draft.isolate(Number(select.value));
      part.value = select.value
        ? draft.candidates[Number(select.value)]!.label.replace(/^#/, "")
        : "";
      validate();
    }
    select.onchange = updateSelection;
    name.oninput = part.oninput = validate;
    updateSelection();
    const actions = document.createElement("div");
    actions.className = "ek-svg-actions";
    actions.append(confirm, button("svgCancel", t("取消", "Cancel"), reset));
    panel.append(actions);
    // Require an explicit confirm or cancel before replacing the current draft.
    input.disabled = open.hidden = true;
    name.focus();
  }
  function error(message: string) {
    const alert = document.createElement("span");
    alert.role = "alert";
    alert.textContent = t("无法导入 · ", "Import failed · ") + message;
    panel.replaceChildren(alert);
  }
  input.onchange = () => {
    if (input.disabled) return;
    const file = input.files?.[0];
    if (!file) return;
    input.value = "";
    reset();
    if (file.size > SVG_MAX_BYTES) return error(file.name + " > " + SVG_MAX_BYTES + " bytes");
    const current = (reader = new FileReader());
    current.onerror = () => error(file.name);
    current.onload = () => {
      if (reader !== current) return;
      try {
        edit(inspectSvg(String(current.result)), file.name);
      } catch (e) {
        error(file.name + " · " + (e instanceof Error ? e.message : "SVG"));
      }
    };
    current.readAsText(file, "UTF-8");
  };
  return () => {
    input.onchange = null;
    reader?.abort();
    reader = undefined;
    root.replaceChildren();
  };
}
