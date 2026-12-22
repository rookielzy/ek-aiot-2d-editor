import { canEnableMotion, listMotionRules, type MotionRow } from "./motionManager";
import { zh } from "./motionInspector";
import type { MotionBatchAction } from "../commands/motionCommands";
type Args = Parameters<typeof listMotionRules>;
type Host = {
  read: () => { doc: Args[0]; materials: Args[1]; inspect: Args[2]; revision: number };
  editable: () => boolean;
  apply: (keys: string[], action: MotionBatchAction) => void;
  locate: (id: string) => void;
};
const chinese = {
  title: "动效管理",
  refresh: "刷新",
  close: "关闭",
  search: "搜索对象、图层、设备或字段",
  type: "类型",
  status: "状态",
  field: "字段",
  group: "分组",
  results: "结果 ",
  cancel: "取消",
  confirm: "确认",
  locate: "定位",
  ...zh,
  disabled: zh.disabled!,
  rotation: "旋转",
  styles: "状态样式",
  events: "事件",
  flow: "管道流向",
  mechanical: "机械",
  rangeFill: "数值填充",
  transform: "变换",
  trace: "描边",
  emphasis: "强调",
  pending: "待配置",
  error: "异常",
  active: "生效",
  enabled: "已启用",
  object: "对象",
  layer: "图层",
  devices: "设备",
  fields: "字段",
  enable: "启用",
  disable: "停用",
  delete: "删除",
};
const english = {
  title: "Motion manager",
  refresh: "Refresh",
  close: "Close",
  search: "Search object, layer, device or field",
  type: "Type",
  status: "Status",
  field: "Field",
  group: "Group by",
  results: "Results ",
  cancel: "Cancel",
  confirm: "Confirm",
  locate: "Locate",
  rotation: "Rotation",
  styles: "State style",
  events: "Event",
  flow: "Flow",
  mechanical: "Mechanical",
  rangeFill: "Range fill",
  transform: "Transform",
  trace: "Trace",
  emphasis: "Emphasis",
  pending: "Pending",
  error: "Error",
  active: "Active",
  enabled: "Enabled",
  disabled: "Disabled",
  object: "Object",
  layer: "Layer",
  devices: "Devices",
  fields: "Fields",
  enable: "Enable",
  disable: "Disable",
  delete: "Delete",
};
export const MOTION_MANAGER_LABELS = { zh: chinese, en: english };
export function showMotionManager(
  dialog: HTMLDialogElement,
  trigger: HTMLButtonElement,
  messages: typeof english,
  host: Host,
) {
  const labels: Record<string, string> = messages;
  const t = (key: string) => labels[key] ?? key.replace(/([A-Z])/g, " $1").toLowerCase();
  const path = (parts: string[]) => parts.map((s) => s || "—").join(" / ");
  function element<K extends keyof HTMLElementTagNameMap>(
    parent: HTMLElement,
    tag: K,
    text = "",
    classes = "",
  ) {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = classes;
    parent.append(el);
    return el;
  }
  const control = "ek-manager-control";
  function button(parent: HTMLElement, name: string, text: string, run: () => void) {
    const el = element(parent, "button", text, control);
    el.type = "button";
    el.name = name;
    el.onclick = run;
    return el;
  }
  function close() {
    dialog.close?.();
    dialog.removeAttribute("open");
    dialog.replaceChildren();
    trigger.focus();
  }
  dialog.replaceChildren();
  dialog.className = "ek-motion-manager";
  dialog.setAttribute("aria-label", trigger.textContent ?? "");
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };
  dialog.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  const bar = "ek-manager-bar";
  const header = element(dialog, "div", "", bar);
  element(header, "strong", trigger.textContent ?? "", "ek-manager-title");
  button(header, "refreshMotion", messages.refresh, () => reload());
  button(header, "closeMotion", messages.close, close);
  const filters = element(dialog, "div", "", bar);
  const search = element(filters, "input", "", control);
  search.name = "motionSearch";
  search.placeholder = messages.search;
  search.setAttribute("aria-label", search.placeholder);
  search.oninput = () => render();
  function select(name: string, label: string, values: string[]) {
    const el = element(filters, "select", "", control);
    el.name = name;
    el.setAttribute("aria-label", label);
    el.add(new Option(label, ""));
    for (const value of values) el.add(new Option(t(value), value));
    el.onchange = () => render();
    return el;
  }
  const kind = select("motionKind", messages.type, []);
  const status = select("motionStatus", messages.status, [
    "active",
    "enabled",
    "disabled",
    "pending",
    "error",
  ]);
  const field = select("motionField", messages.field, []);
  const group = select("motionGroup", messages.group, ["object", "layer", "devices", "fields"]);
  const summary = element(dialog, "p", "", "ek-manager-summary");
  summary.setAttribute("role", "status");
  const actions = element(dialog, "div", "", bar);
  const list = element(dialog, "div");
  let rows: MotionRow[] = [],
    revision = 0;
  const paths = new Map<string, string>();
  function reload() {
    const state = host.read();
    revision = state.revision;
    rows = listMotionRules(state.doc, state.materials, state.inspect);
    paths.clear();
    for (const row of rows)
      for (const parts of [...row.devices, ...row.fields])
        paths.set(JSON.stringify(parts), path(parts));
    for (const [el, values] of [
      [kind, rows.map((r) => r.kind)],
      [field, rows.flatMap((r) => r.fields.map((parts) => JSON.stringify(parts)))],
    ] as const) {
      const old = el.value,
        previous = el.selectedOptions[0]?.text;
      el.options.length = 1;
      const options = new Set(values);
      if (old && !options.has(old)) el.add(new Option(previous + " —", old));
      for (const value of options)
        el.add(new Option(el === field ? paths.get(value) : t(value), value));
      el.value = old;
    }
    render();
  }
  function render() {
    actions.replaceChildren();
    list.replaceChildren();
    const q = search.value.trim().toLowerCase();
    const visible = rows.filter(
      (r) =>
        (!kind.value || kind.value === r.kind) &&
        (!field.value || r.fields.some((parts) => JSON.stringify(parts) === field.value)) &&
        (!status.value ||
          (status.value === "enabled"
            ? r.enabled
            : status.value === "error"
              ? ["pending", "error"].includes(r.status)
              : status.value === "disabled"
                ? !r.enabled
                : r.status === status.value)) &&
        [r.object, r.layer, r.detail, t(r.kind), ...r.devices.map(path), ...r.fields.map(path)]
          .join(" ")
          .toLowerCase()
          .includes(q),
    );
    const count = (s: string) => visible.filter((r) => r.status === s).length;
    summary.textContent = [
      messages.results + visible.length + " / " + rows.length,
      t("enabled") + " " + visible.filter((r) => r.enabled).length,
      t("active") + " " + count("active"),
      t("error") + " " + (count("pending") + count("error")),
    ].join(" · ");
    if (host.editable())
      for (const action of ["enable", "disable", "delete"] as const) {
        const scope = visible.filter(
          (r) => action === "delete" || (action === "disable" ? r.enabled : canEnableMotion(r)),
        );
        button(actions, action + "Motion", t(action) + " (" + scope.length + ")", () => {
          actions.replaceChildren();
          element(actions, "strong", t(action) + " · " + scope.length);
          element(
            actions,
            "p",
            scope.map((r) => r.object + " / " + t(r.kind) + " " + r.detail).join(", "),
            "ek-manager-scope",
          );
          button(actions, "cancelMotion", messages.cancel, () => render());
          button(actions, "confirmMotion", messages.confirm, () => {
            if (dialog.isConnected && host.editable() && host.read().revision === revision)
              host.apply(
                scope.map((r) => r.key),
                action,
              );
            reload();
            search.focus();
          }).focus();
        }).disabled = !scope.length;
      }
    const groups = new Map<string, MotionRow[]>();
    for (const row of visible) {
      const keys =
        group.value === "fields"
          ? row.fields.map((parts) => JSON.stringify(parts))
          : group.value === "devices"
            ? row.devices.map((parts) => JSON.stringify(parts))
            : group.value === "layer"
              ? [row.layer]
              : group.value === "object"
                ? [row.object]
                : [];
      for (const key of keys.length ? keys : [""]) {
        const bucket = groups.get(key) ?? [];
        bucket.push(row);
        groups.set(key, bucket);
      }
    }
    for (const [key, bucket] of groups) {
      if (group.value)
        element(
          list,
          "h3",
          t(group.value) +
            " · " +
            (!key
              ? "—"
              : group.value === "devices" || group.value === "fields"
                ? paths.get(key)
                : key),
          "ek-manager-group",
        );
      for (const row of bucket) {
        const line = element(list, "div", "", bar + " ek-manager-row");
        const body = element(line, "div", "", "ek-manager-body");
        element(body, "strong", row.object + " · " + t("layer") + " " + row.layer);
        element(
          body,
          "p",
          [t(row.kind), row.detail, ...(row.fields.length ? row.fields : row.devices).map(path)]
            .filter(Boolean)
            .join(" · "),
        );
        element(
          line,
          "span",
          [t(row.status), row.playback && row.playback !== row.status ? t(row.playback) : ""]
            .filter(Boolean)
            .join(" · "),
          ["pending", "error"].includes(row.status) ? "ek-manager-alert" : "ek-manager-muted",
        );
        if (host.editable())
          button(line, "locateMotion", messages.locate, () => {
            if (host.editable()) {
              close();
              host.locate(row.nodeId);
            }
          });
      }
    }
  }
  reload();
  if (dialog.showModal) dialog.showModal();
  else dialog.open = true;
  search.focus();
}
