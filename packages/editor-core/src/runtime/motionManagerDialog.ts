import { planProcessTrace, traceLimits } from "./processTrace";
import { attachTravelEditor } from "./travelEditor";
import { createSetTravelCommand } from "../commands/motionCommands";
import { attachSceneEditor } from "./sceneEditor";
import { attachSequenceEditor } from "./sequenceEditor";
import { simulationLabels } from "./simulation";
import { planSequence, sequenceReason } from "./sequence";
import { createSetSequenceStepCommand } from "../commands/motionCommands";
import { motionInputs } from "../types/schema";
import { checkMotionPublish } from "./motionPublish";
import { externalMotionSources } from "./motionEvents";
import { createSetNodeDeviceBindingCommand } from "../commands/dataSourceCommands";
import { canEnableMotion, listMotionRules, type MotionRow } from "./motionManager";
import { zh } from "./motionInspector";
import { createSetMotionEventsCommand, type MotionBatchAction } from "../commands/motionCommands";
import {
  motionReferences,
  saveMotionEntry,
  planMotionEntry,
  detachMotionTemplate,
  planMotionCopy,
  type CopyOptions,
  type DeviceLookup,
} from "../commands/motionCopy";
import type { DocumentCommand, DocumentCommandExecutionResult } from "../commands/types";
type Args = Parameters<typeof listMotionRules>;
type Host = {
  locale?: keyof typeof simulationLabels;
  devices?: (
    id: string,
    signal: AbortSignal,
  ) => Promise<import("../data-sources/service").DataDeviceReadResult<"deviceList">> | undefined;
  lookup: DeviceLookup;
  copy: (command: DocumentCommand) => DocumentCommandExecutionResult["status"] | undefined;
  read: () => {
    doc: Args[0];
    selection?: readonly string[];
    materials: Args[1];
    inspect: Args[2];
    revision: number;
  };
  trace?: import("../stage/createStage/publicTypes").StageHandle["setProcessTrace"];
  editable: () => boolean;
  apply: (keys: string[], action: MotionBatchAction) => void;
  locate: (id: string) => void;
};
const chinese = {
  check: "交付检查",
  publish_sequence: "演示编排",
  warning: "警告",
  publish_invalid: "配置无效",
  publish_calculation: "运算无效",
  publish_target: "缺少目标或版本不符",
  publish_binding: "绑定缺失或未完成",
  publish_unverified: "缺少数据，待核对",
  publish_unit: "单位不兼容",
  publish_fallback: "失效后保留或替代数据，请核对状态提示",
  publish_staticAlternative: "请确认静止且无颜色时仍可辨识",
  publish_illustration: "示意运动可能被误读为实时状态",
  publish_performance: "启用规则数超过预算",
  publish_flash: "多处闪烁可能叠加",
  publish_conflict: "属性可能被覆盖",
  rebind: "换绑选中对象",
  caution: "独立输入不变，无法确认兼容的随设备动效将停用",
  redirectSource: "更改事件来源",
  linkedSource: "跨对象来源",
  uncheckedDevice: "设备待核对",
  keepPrevious: "仅更新所选兼容项，跳过的引用保留旧版并标记冲突",
  savePreset: "另存预设",
  saveTemplate: "创建共享模板",
  entryName: "名称",
  preset: "独立预设",
  template: "共享模板",
  publish: "预览更新全部引用",
  applyEntry: "套用并覆盖全部动效",
  detach: "转独立",
  linked: "引用",
  broken: "模板缺失，待修复",
  collision: "版本冲突，请套用本图模板或转独立",
  all: "对象全部动效",
  copy: "复制该对象全部动效",
  adapt: "按目标设备适配",
  visual: "仅视觉（数据待配置）",
  full: "连同数据引用完整复制",
  append: "追加",
  replace: "替换同名",
  overwrite: "覆盖全部",
  external: "保留原引用",
  remap: "批量重新映射",
  compatible: "兼容",
  repair: "待修复",
  selectAll: "全选兼容项",
  missing: "缺少字段或来源",
  unit: "单位不符",
  enum: "枚举语义不符",
  mismatch: "字段类型不符",
  part: "部件不符",
  conflict: "已有单例规则",
  invalid: "目标不支持",
  failed: "未应用，请刷新后重试",
  applied: "已应用",
  skipped: "跳过",
  mode: "复制方式",
  merge: "合并方式",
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
  travel: "路径运动",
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
  check: "Publish checks",
  publish_sequence: "Demo sequence",
  warning: "Warning",
  publish_invalid: "Invalid configuration",
  publish_calculation: "Invalid calculation",
  publish_target: "Missing target or version mismatch",
  publish_binding: "Missing or incomplete binding",
  publish_unverified: "Data unavailable for verification",
  publish_unit: "Incompatible units",
  publish_fallback: "Verify stale or substitute value indicators",
  publish_staticAlternative: "Check readability without movement or color",
  publish_illustration: "Illustration may be mistaken for live feedback",
  publish_performance: "Enabled rules exceed budget",
  publish_flash: "Flashing may overlap",
  publish_conflict: "Possible property override",
  rebind: "Rebind selection",
  caution: "Independent inputs stay unchanged. Unverified device-bound effects will be disabled.",
  redirectSource: "Change event source",
  linkedSource: "External event source",
  uncheckedDevice: "Verify device",
  keepPrevious:
    "Update selected items only. Skipped references keep the old version and are flagged as conflicts.",
  savePreset: "Save preset",
  saveTemplate: "Create shared template",
  entryName: "Name",
  preset: "Independent preset",
  template: "Shared template",
  publish: "Preview update to all references",
  applyEntry: "Apply and overwrite all motion",
  detach: "Make independent",
  linked: "Linked",
  broken: "Missing template, needs repair",
  collision: "Version conflict, apply local template or detach",
  all: "All object motion",
  copy: "Copy all object motion",
  adapt: "Adapt to target device",
  visual: "Visual only (inputs pending)",
  full: "Copy with original references",
  append: "Append",
  replace: "Replace by name",
  overwrite: "Overwrite all",
  external: "Original references retained",
  remap: "Remap fields",
  compatible: "Compatible",
  repair: "Needs repair",
  selectAll: "Select compatible",
  missing: "Missing field or source",
  unit: "Unit mismatch",
  enum: "Enum mismatch",
  mismatch: "Type mismatch",
  part: "Part mismatch",
  conflict: "Singleton conflict",
  invalid: "Unsupported target",
  failed: "Not applied. Refresh and retry.",
  applied: "Applied",
  skipped: "Skipped",
  mode: "Copy mode",
  merge: "Merge mode",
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
  travel: "Path travel",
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
export function selectionMotionNotice(
  doc: Args[0],
  selection: readonly string[],
  messages: typeof english,
) {
  if (!selection.length) return "";
  const ids = new Set(selection);
  const selected = doc.nodes.filter((node) => ids.has(node.id) && (node.motion || node.sequence));
  const sources = externalMotionSources(selected, ids);
  const missing = new Set(sources);
  for (const node of doc.nodes) missing.delete(node.id);
  const devices = new Set<string>();
  for (const node of selected) {
    const binding = doc.dataSources.bindings[node.id];
    if (binding?.deviceId) devices.add(binding.connectionId + " / " + binding.deviceId);
    for (const input of motionInputs(node.motion))
      if (input.device) devices.add(input.device.connectionId + " / " + input.device.deviceId);
  }
  return [
    sources.length
      ? messages.linkedSource +
        " · " +
        sources.map((id) => (missing.has(id) ? id + " (" + messages.repair + ")" : id)).join(", ")
      : "",
    devices.size ? messages.devices + " · " + [...devices].join(", ") : "",
  ]
    .filter(Boolean)
    .join(" / ");
}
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
  const sim = simulationLabels[host.locale ?? "en-US"];
  function repair(parent: HTMLElement, id: string) {
    if (!host.editable()) return;
    button(parent, "repairSequence", messages.repair, () => {
      if (!host.editable() || host.read().revision !== revision) return reload();
      clearActions();
      attachSequenceEditor(
        actions,
        host.read().doc,
        sim,
        () => [],
        (target, step) => commit(createSetSequenceStepCommand(target, step)),
        id,
      );
      actions.querySelector("select[name=sequenceAfter]")?.scrollIntoView?.();
      actions.querySelector<HTMLSelectElement>("select[name=sequenceAfter]")?.focus();
    });
  }
  const control = "ek-manager-control";
  function button(parent: HTMLElement, name: string, text: string, run: () => void) {
    const el = element(parent, "button", text, control);
    el.type = "button";
    el.name = name;
    el.onclick = run;
    return el;
  }
  let request: AbortController | undefined;
  let cancelTrace: (() => void) | undefined;
  dialog.onclose = () => {
    cancelTrace?.();
    request?.abort();
  };
  function close() {
    cancelTrace?.();
    request?.abort();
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
  if (host.editable())
    button(
      header,
      "editScene",
      host.locale === "zh-CN" ? "场景进退场与扫光" : "Scene transitions and sweep",
      () => {
        if (!host.editable() || host.read().revision !== revision) return reload();
        clearActions();
        attachSceneEditor(actions, host.read().doc, host.locale === "zh-CN", (id, rules) =>
          commit(createSetMotionEventsCommand(id, rules)),
        );
      },
    );
  function editTravel(id?: string) {
    if (!host.editable() || host.read().revision !== revision) return reload();
    clearActions();
    attachTravelEditor(
      actions,
      host.read().doc,
      host.locale === "zh-CN",
      (target, rule) => commit(createSetTravelCommand(target, rule)),
      id,
    );
  }
  if (host.editable()) button(header, "editTravel", t("travel"), () => editTravel());
  const zh = host.locale === "zh-CN";
  if (host.trace && host.read().doc.topologicalConnections.length)
    button(header, "editProcessTrace", zh ? "工艺追踪" : "Process trace", () => {
      clearActions();
      const { doc } = host.read();
      const trace = host.trace!;
      const chosen: string[] = [];
      const choice = element(actions, "select", "", control);
      choice.name = "traceConnection";
      const prompt = zh ? "选择下一条连接" : "Choose next connection";
      choice.setAttribute("aria-label", prompt);
      choice.add(new Option(prompt, ""));
      const names = new Map(doc.nodes.map((n) => [n.id, n.name || n.id]));
      const labels = new Map<string, string>();
      for (const { id, source, target } of doc.topologicalConnections) {
        const label =
          names.get(source.nodeId) +
          " (" +
          source.portId +
          ") → " +
          names.get(target.nodeId) +
          " (" +
          target.portId +
          ") · " +
          id;
        labels.set(id, label);
        choice.add(new Option(label, id));
      }
      const append = button(actions, "appendTrace", zh ? "添加" : "Add", () => {
        if (!choice.value) return;
        chosen.push(choice.value);
        choice.value = "";
        update();
        choice.focus();
      });
      choice.onchange = update;
      const undo = button(actions, "undoTrace", zh ? "移除末步" : "Remove last", () => {
        chosen.pop();
        update();
      });
      const dwell = element(
        element(actions, "label", zh ? "每步停留 (ms) " : "Dwell (ms) "),
        "input",
        "",
        control,
      );
      dwell.type = "number";
      dwell.name = "traceDwell";
      dwell.min = String(traceLimits.minMs);
      dwell.max = String(traceLimits.maxMs);
      dwell.value = String(traceLimits.defaultMs);
      dwell.oninput = () => update();
      const path = element(actions, "ol", "", "w-full");
      const status = element(actions, "span", "", "ek-manager-alert");
      status.setAttribute("role", "status");
      const play = button(actions, "playTrace", zh ? "播放追踪" : "Play trace", () => {
        if (host.read().revision !== revision) return reload();
        if (!trace(chosen, dwell.valueAsNumber, restore)) {
          status.textContent = zh ? "断路，请重新选择" : "Disconnected. Check the selected routes.";
          return;
        }
        cancelTrace = () => trace(null);
        dialog.dataset.tracing = "true";
        stop.focus();
      });
      const stop = button(actions, "stopTrace", zh ? "停止工艺追踪" : "Stop process trace", () =>
        cancelTrace?.(),
      );
      function restore() {
        delete dialog.dataset.tracing;
        cancelTrace = undefined;
        play.focus();
      }
      function update() {
        path.replaceChildren();
        chosen.forEach((id, i) => element(path, "li", i + 1 + ". " + labels.get(id)));
        const result = planProcessTrace(doc, chosen);
        status.textContent =
          chosen.length && "brokenAt" in result
            ? zh
              ? "断路，检查第 " + (result.brokenAt + 1) + " 步"
              : "Disconnected at step " + (result.brokenAt + 1)
            : "";
        if (chosen.length === traceLimits.steps && "routes" in result)
          status.textContent = zh
            ? "已达到追踪上限 " + traceLimits.steps + " 步"
            : "Trace limit reached (" + traceLimits.steps + " steps)";
        append.disabled = !choice.value || chosen.length >= traceLimits.steps;
        undo.disabled = !chosen.length;
        play.disabled = "brokenAt" in result || !dwell.value || !dwell.validity.valid;
      }
      update();
      choice.focus();
    });
  button(header, "refreshMotion", messages.refresh, () => reload());
  button(header, "checkMotion", messages.check, () => {
    reload();
    const { doc, materials } = host.read();
    const { issues } = checkMotionPublish(doc, { materials, lookup: host.lookup });
    for (const severity of ["error", "warning"] as const) {
      const group = issues.filter((i) => i.severity === severity);
      element(report, "strong", messages[severity] + " · " + group.length, "ek-manager-summary");
      for (const issue of group) {
        const line = element(report, "div", "", bar);
        line.dataset.severity = severity;
        const id = issue.nodeId;
        element(
          line,
          "span",
          [
            id && nodes.get(id)?.name,
            id,
            messages[`publish_${issue.code}`],
            issue.sequence ? sequenceReason(issue.sequence, sim) : issue.detail,
          ]
            .filter(Boolean)
            .join(" · "),
          severity === "error" ? "ek-manager-alert" : "ek-manager-muted",
        );
        if (id && issue.sequence) repair(line, id);
        if (id && host.editable())
          button(line, "locateIssue", messages.locate, () => {
            if (!host.editable() || host.read().revision !== revision) return reload();
            close();
            host.locate(id);
          });
      }
    }
  });
  button(header, "closeMotion", messages.close, close);
  const report = element(dialog, "div");
  report.setAttribute("aria-live", "polite");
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
  function clearActions() {
    cancelTrace?.();
    request?.abort();
    actions.replaceChildren();
  }
  const list = element(dialog, "div");
  let rows: MotionRow[] = [],
    revision = 0;
  let nodes = new Map<string, Args[0]["nodes"][number]>();
  const paths = new Map<string, string>();
  let steps: { id: string; label: string; fields: string[]; broken: boolean }[] = [];
  function reload() {
    report.replaceChildren();
    const state = host.read();
    revision = state.revision;
    nodes = new Map(state.doc.nodes.map((node) => [node.id, node]));
    rows = listMotionRules(state.doc, state.materials, state.inspect);
    paths.clear();
    for (const row of rows)
      for (const parts of [...row.devices, ...row.fields])
        paths.set(JSON.stringify(parts), path(parts));
    const problems = new Map(planSequence(state.doc).issues.map((i) => [i.id, i]));
    steps = state.doc.nodes.flatMap((node) => {
      const step = node.sequence;
      if (!step) return [];
      const problem = problems.get(node.id);
      const inputs = step.inputs.map((i) => [i.connectionId, i.deviceId, i.propertyId]);
      const label = [
        sim.sequence,
        step.after && nodes.get(step.after)?.name,
        step.after,
        step.after ? "→" : sim.root,
        node.name,
        node.id,
        step.relation === "start" ? sim.afterStart : step.relation && sim[step.relation],
        step.signal,
        ...inputs.map(path),
        problem && sequenceReason(problem, sim),
      ]
        .filter(Boolean)
        .join(" ");
      const fields = inputs.map((parts) => {
        const key = JSON.stringify(parts);
        paths.set(key, path(parts));
        return key;
      });
      return [{ id: node.id, label, fields, broken: !!problem }];
    });
    for (const [el, values] of [
      [kind, [...rows.map((r) => r.kind), ...(steps.length ? ["sequence"] : [])]],
      [
        field,
        [
          ...rows.flatMap((r) => r.fields.map((parts) => JSON.stringify(parts))),
          ...steps.flatMap((s) => s.fields),
        ],
      ],
    ] as const) {
      const old = el.value,
        previous = el.selectedOptions[0]?.text;
      el.options.length = 1;
      const options = new Set(values);
      if (old && !options.has(old)) el.add(new Option(previous + " —", old));
      for (const value of options)
        el.add(
          new Option(
            el === field ? paths.get(value) : value === "sequence" ? sim.sequence : t(value),
            value,
          ),
        );
      el.value = old;
    }
    render();
  }

  function commit(command: DocumentCommand) {
    if (!dialog.isConnected || !host.editable() || host.read().revision !== revision)
      return reload();
    const result = host.copy(command);
    reload();
    if (result !== "changed") summary.textContent = t("failed");
  }
  function eventSource(body: HTMLElement, row: MotionRow) {
    const rules = nodes.get(row.nodeId)?.motion?.events;
    const rule = rules?.find((e) => e.id === row.eventId);
    if (!rules || !rule || (!rule.sourceId && !rule.sourceRuleId)) return;
    const source = rule.sourceId ?? row.nodeId;
    if (row.status === "error" || source !== row.nodeId)
      element(
        body,
        "span",
        (row.status === "error" ? t("repair") : t("linkedSource")) + " · " + source,
        "ek-manager-alert",
      );
    if (!host.editable()) return;
    button(body, "changeSource", t("redirectSource"), () => {
      clearActions();
      const picker = element(actions, "select", "", control);
      picker.name = "redirectSource";
      picker.setAttribute("aria-label", t("redirectSource"));
      picker.add(new Option(t("redirectSource") + " · " + source, ""));
      for (const node of nodes.values()) {
        const title = node.name + " · " + node.id;
        if (rule.sourceRuleId) {
          for (const event of node.motion?.events ?? [])
            if (node.id !== row.nodeId || event.id !== rule.id)
              picker.add(new Option(title + " · " + event.id, JSON.stringify([node.id, event.id])));
        } else picker.add(new Option(title, node.id));
      }
      button(actions, "cancelRedirect", t("cancel"), render);
      picker.focus();
      picker.onchange = () => {
        if (!picker.value) return;
        const [sourceId, sourceRuleId] = rule.sourceRuleId
          ? (JSON.parse(picker.value) as [string, string])
          : [picker.value];
        commit(
          createSetMotionEventsCommand(
            row.nodeId,
            rules.map((e) =>
              e === rule ? { ...e, sourceId, ...(sourceRuleId ? { sourceRuleId } : {}) } : e,
            ),
          ),
        );
      };
    });
  }
  function savePanel(row: MotionRow, kind: "template" | "preset") {
    clearActions();
    const title = kind === "template" ? t("saveTemplate") : t("savePreset");
    element(actions, "strong", title + " · " + t("all") + " · " + row.object);
    const input = element(actions, "input", "", control);
    input.name = "entryName";
    input.value = row.object;
    input.setAttribute("aria-label", t("entryName"));
    button(actions, "cancelEntry", messages.cancel, reload);
    button(actions, "confirmEntry", messages.confirm, () => {
      if (input.value.trim()) commit(saveMotionEntry(row.nodeId, input.value, kind));
      else input.focus();
    });
    input.select();
  }
  function library() {
    const { doc } = host.read();
    const refs = motionReferences(doc);
    for (const entry of doc.canvas.motion?.library ?? []) {
      const line = element(list, "div", "", bar + " ek-manager-row");
      element(line, "strong", t(entry.kind) + " · " + entry.name + " · " + entry.id);
      if (host.editable())
        button(line, "applyEntry", t("applyEntry"), () =>
          copyPanel({ action: "applyEntry", object: entry.name, entryId: entry.id }),
        );
    }
    for (const ref of refs) {
      const line = element(list, "div", "", bar + " ek-manager-row");
      const linked = ref.status === "linked";
      element(
        line,
        "span",
        [
          ref.object,
          ref.nodeId,
          ref.name,
          ref.id,
          t(linked ? "linked" : ref.status === "missing" ? "broken" : "collision"),
        ].join(" · "),
        linked ? "ek-manager-body" : "ek-manager-alert",
      );
      if (!host.editable()) continue;
      if (linked && rows.some((r) => r.nodeId === ref.nodeId))
        button(line, "publishTemplate", t("publish"), () =>
          copyPanel({ action: "publish", object: ref.object, nodeId: ref.nodeId, entryId: ref.id }),
        );
      button(line, "detachTemplate", t("detach"), () => commit(detachMotionTemplate(ref.nodeId)));
    }
  }
  function copyPanel(
    row: { object: string } & (
      | { action: "copy"; nodeId: string }
      | { action: "applyEntry"; entryId: string }
      | { action: "publish"; entryId: string; nodeId: string }
    ),
  ) {
    const publishFrom = row.action === "publish" ? row.nodeId : undefined;
    if (!host.editable() || host.read().revision !== revision) return reload();
    clearActions();
    list.replaceChildren();
    summary.textContent = t(row.action) + " · " + row.object;
    const options: CopyOptions = {};
    const completed = new Set<string>();
    const mapping = new Map<string, string>();
    function choice<K extends "mode" | "merge">(
      key: K,
      name: string,
      values: NonNullable<CopyOptions[K]>[],
    ) {
      const el = element(actions, "select", "", control);
      el.name = name;
      el.setAttribute("aria-label", t(key));
      for (const v of values) el.add(new Option(t(v), v));
      el.onchange = () => {
        options[key] = values[el.selectedIndex]!;
        preview();
      };
    }
    if (row.action === "copy") choice("mode", "copyMode", ["adapt", "visual", "full"]);
    if (row.action === "copy") choice("merge", "copyMerge", ["append", "replace", "overwrite"]);
    button(actions, "cancelCopy", messages.cancel, reload);
    function plan() {
      const state = host.read();
      if (row.action !== "copy")
        return planMotionEntry(
          state.doc,
          row.entryId,
          state.materials ?? [],
          host.lookup,
          publishFrom,
        );
      return planMotionCopy(state.doc, row.nodeId, state.materials ?? [], host.lookup, {
        ...options,
        mapping,
      });
    }
    function preview() {
      if (!host.editable() || host.read().revision !== revision) return reload();
      list.replaceChildren();
      const result = plan();
      const remaining = result.rows.filter((item) => !completed.has(item.id));
      if (completed.size) element(list, "p", t("applied") + " " + completed.size);
      if (result.external.length)
        element(list, "p", t("external") + " · " + result.external.join(", "), "ek-manager-alert");
      if (row.action === "copy" && result.local.length) {
        const fields = element(list, "div", "", bar);
        for (const key of result.local) {
          const label = element(fields, "label", key + " → ", "ek-manager-body");
          const input = element(label, "input", "", control);
          input.value = mapping.get(key) ?? key;
          input.oninput = () => {
            dirty = true;
            mapping.set(key, input.value.trim());
            apply.disabled = true;
          };
        }
        button(fields, "remapMotion", t("remap"), preview);
      }
      const controls = element(list, "div", "", bar);
      const checks: HTMLInputElement[] = [];
      const count = element(controls, "span");
      const selected = () => checks.filter((c) => c.checked).map((c) => c.value);
      let partial = false;
      if (publishFrom) {
        const label = element(controls, "label", t("keepPrevious"), "ek-manager-body");
        const consent = element(label, "input");
        consent.type = "checkbox";
        consent.name = "keepPrevious";
        consent.onchange = () => {
          partial = consent.checked;
          for (const c of checks) {
            c.disabled = !partial;
            c.checked = !partial;
          }
          update();
        };
      }
      let dirty = false;
      function update() {
        count.textContent =
          t("compatible") +
          " " +
          checks.length +
          " · " +
          t("repair") +
          " " +
          (remaining.length - checks.length) +
          " · " +
          t("skipped") +
          " " +
          (remaining.length - selected().length);
        apply.disabled =
          dirty ||
          !selected().length ||
          (!!publishFrom && !partial && checks.length !== remaining.length);
      }
      if (!publishFrom)
        button(controls, "selectCompatible", t("selectAll"), () => {
          for (const c of checks) c.checked = true;
          update();
        });
      const apply = button(controls, "confirmCopy", messages.confirm, () => {
        if (!dialog.isConnected || !host.editable() || host.read().revision !== revision)
          return reload();
        const ids = selected();
        const current = plan();
        if (
          dirty ||
          JSON.stringify(current.rows) !== JSON.stringify(result.rows) ||
          host.copy(current.command(ids, partial ? "keepPrevious" : undefined)) !== "changed"
        ) {
          count.textContent = t("failed");
          apply.disabled = true;
          return;
        }
        if (!publishFrom && ids.length < remaining.length) {
          for (const id of ids) completed.add(id);
          const state = host.read();
          revision = state.revision;
          rows = listMotionRules(state.doc, state.materials, state.inspect);
          preview();
          return;
        }
        reload();
        summary.textContent =
          t("applied") +
          " " +
          (completed.size + ids.length) +
          " · " +
          t("skipped") +
          " " +
          (remaining.length - ids.length) +
          " · " +
          summary.textContent;
      });
      for (const item of remaining) {
        const line = element(list, "label", "", bar + " ek-manager-row");
        const check = element(line, "input");
        check.type = "checkbox";
        check.name = "copyTarget";
        check.value = item.id;
        check.disabled = !!item.issues.length;
        check.onchange = update;
        if (!check.disabled) {
          checks.push(check);
          if (publishFrom) {
            check.checked = true;
            check.disabled = true;
          }
        }
        element(
          line,
          "span",
          [item.name, item.id, item.device].filter(Boolean).join(" · "),
          "ek-manager-body",
        );
        element(
          line,
          "span",
          item.issues
            .map(({ code, detail }) =>
              [t(code === "type" ? "mismatch" : code), detail].filter(Boolean).join(" "),
            )
            .join(", ") || t("compatible"),
          item.issues.length ? "ek-manager-alert" : "ek-manager-muted",
        );
      }
      update();
    }
    preview();
  }
  function bindingActions() {
    const { doc, selection } = host.read();
    const groups = new Map<string, string[]>();
    for (const id of selection ?? []) {
      const owner = doc.dataSources.bindings[id];
      if (!owner?.deviceId) continue;
      const key = JSON.stringify([owner.connectionId, owner.deviceId]);
      const ids = groups.get(key) ?? [];
      ids.push(id);
      groups.set(key, ids);
    }
    for (const ids of groups.values()) {
      const nodeId = ids[0]!;
      const owner = doc.dataSources.bindings[nodeId]!;
      const title =
        t("rebind") + " · " + path([owner.connectionId, owner.deviceId]) + " (" + ids.length + ")";
      button(actions, "rebindMotion", title, () => {
        clearActions();
        element(actions, "strong", title);
        element(actions, "p", ids.join(", ") + " · " + t("caution"), "ek-manager-scope");
        const connection = element(actions, "select", "", control);
        connection.setAttribute("aria-label", t("rebind"));
        for (const c of Object.values(doc.dataSources.connections))
          connection.add(new Option(c.name + " · " + c.id, c.id));
        connection.value = owner.connectionId;
        const device = element(actions, "select", "", control);
        device.name = "deviceId";

        device.setAttribute("aria-label", t("devices"));
        button(actions, "cancelRebind", t("cancel"), render);
        const confirm = button(actions, "confirmRebind", t("confirm"), () => {
          const deviceId = device.value,
            connectionId = connection.value;
          if (!deviceId || !connectionId) return;
          const previous = host.lookup(owner.connectionId, owner.deviceId);
          const target = host.lookup(connectionId, deviceId);
          commit(
            createSetNodeDeviceBindingCommand({
              nodeId,
              additionalNodeIds: ids.slice(1),
              connectionId,
              deviceId,
              ...(previous?.deviceId === owner.deviceId && target?.deviceId === deviceId
                ? { comparison: { previousConnectionId: owner.connectionId, previous, target } }
                : {}),
            }),
          );
        });
        async function loadDevices() {
          request?.abort();
          const controller = new AbortController();
          request = controller;
          confirm.disabled = true;
          device.disabled = true;
          device.replaceChildren(new Option(t("devices"), ""));
          const result = await host
            .devices?.(connection.value, controller.signal)
            ?.catch(() => undefined);
          if (controller.signal.aborted || !device.isConnected) return;
          if (!result?.ok || !result.records.length) {
            device.replaceChildren(new Option(t("uncheckedDevice"), ""));
            return;
          }
          for (const item of result.records)
            device.add(new Option(item.deviceName + " · " + item.deviceId, item.deviceId));
          device.disabled = false;
        }
        device.onchange = () => {
          confirm.disabled = !device.value;
        };
        connection.onchange = () => void loadDevices();
        void loadDevices();
        connection.focus();
      });
    }
  }
  function render() {
    clearActions();
    list.replaceChildren();
    const q = search.value.trim().toLowerCase();
    const matching = steps.filter(
      (step) =>
        (!kind.value || kind.value === "sequence") &&
        (!status.value || (status.value === "error" && step.broken)) &&
        (!field.value || step.fields.includes(field.value)) &&
        step.label.toLowerCase().includes(q),
    );
    for (const step of matching) {
      const line = element(list, "div", step.label, bar);
      repair(line, step.id);
    }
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
      messages.results + (visible.length + matching.length) + " / " + (rows.length + steps.length),
      t("enabled") + " " + visible.filter((r) => r.enabled).length,
      t("active") + " " + count("active"),
      t("error") +
        " " +
        (count("pending") + count("error") + matching.filter((s) => s.broken).length),
    ].join(" · ");
    if (host.editable())
      for (const action of ["enable", "disable", "delete"] as const) {
        const scope = visible.filter(
          (r) => action === "delete" || (action === "disable" ? r.enabled : canEnableMotion(r)),
        );
        button(actions, action + "Motion", t(action) + " (" + scope.length + ")", () => {
          clearActions();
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
    if (host.editable()) bindingActions();
    library();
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
        if (row.kind === "travel" && host.editable())
          button(body, "repairTravel", row.status === "error" ? t("repair") : t("travel"), () =>
            editTravel(row.nodeId),
          );
        if (row.eventId) eventSource(body, row);
        for (const [connection, device] of row.devices)
          if (connection && device && host.lookup(connection, device)?.deviceId !== device)
            element(
              body,
              "span",
              t("uncheckedDevice") + " · " + path([connection, device]),
              "ek-manager-alert",
            );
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

        if (host.editable()) {
          button(line, "savePreset", t("savePreset"), () => savePanel(row, "preset"));
          button(line, "saveTemplate", t("saveTemplate"), () => savePanel(row, "template"));
        }
        if (host.editable())
          button(line, "copyMotion", t("copy"), () =>
            copyPanel({ action: "copy", object: row.object, nodeId: row.nodeId }),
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
