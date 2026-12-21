import type { CoreDataService } from "../data-sources/service";
import { projectPipeFields } from "../data-sources/runtime-bridge";
import type { BindingSource } from "../types/runtime";
import type { RotationFeedback, MotionDevice } from "../types/schema";
import {
  combine,
  evaluateCondition,
  operators,
  operatorList,
  operandKind,
  validOperands,
  MAX_DEPTH,
  MAX_NODES,
  MAX_OPERANDS,
  type ConditionLeaf,
  type MotionCondition,
} from "./conditions";
type Group = "all" | "any" | "not";
type DraftLeaf = {
  binding?: BindingSource;
  op: ConditionLeaf["op"];
  type: ConditionLeaf["type"];
  args: string[];
  openLeft?: boolean;
  openRight?: boolean;
  sample?: string;
  issue?: "bad" | "expired";
};
export type ConditionDraft = DraftLeaf | { op: Group; children: ConditionDraft[] };
export function startConditions(feedback?: RotationFeedback, local?: MotionDevice): DraftLeaf {
  const device = feedback?.device ?? local,
    value = feedback?.running;
  return {
    binding:
      device && feedback?.propertyId
        ? {
            connectionId: device.connectionId,
            deviceId: device.deviceId,
            propertyId: feedback.propertyId,
          }
        : undefined,
    type: typeof value === "boolean" ? "boolean" : typeof value === "string" ? "string" : "number",
    op: "eq",
    args: [String(value ?? "")],
  };
}
export function draftCondition(node: MotionCondition): ConditionDraft {
  if ("children" in node) return { op: node.op, children: node.children.map(draftCondition) };
  const { device, propertyId, values, ...rest } = node;
  return { ...rest, binding: { ...device, propertyId }, args: values.map(String) };
}
function scalar(type: ConditionLeaf["type"], raw: string) {
  if (type === "number") return raw.trim() ? Number(raw) : NaN;
  if (type === "boolean") return raw === "true" ? true : raw === "false" ? false : NaN;
  return raw;
}
function leaf(d: DraftLeaf): ConditionLeaf | null {
  if (!d.binding) return null;
  const { propertyId, ...device } = d.binding;
  const { op, type, openLeft, openRight } = d;
  const result = {
    device,
    propertyId,
    type,
    op,
    values: d.args.map((x) => scalar(type, x)),
    ...(openLeft === undefined ? {} : { openLeft }),
    ...(openRight === undefined ? {} : { openRight }),
  };
  return validOperands(result) ? result : null;
}
function compile(d: ConditionDraft): MotionCondition | null {
  if (!("children" in d)) return leaf(d);
  const children: MotionCondition[] = [];
  for (const child of d.children) {
    const node = compile(child);
    if (!node) return null;
    children.push(node);
  }
  return { op: d.op, children };
}
function size(d: ConditionDraft): number {
  return "children" in d ? 1 + d.children.reduce((n, x) => n + size(x), 0) : 1;
}
function height(d: ConditionDraft): number {
  return "children" in d ? 1 + Math.max(...d.children.map(height)) : 1;
}
function sample(d: DraftLeaf) {
  if (d.sample === undefined || d.sample === "") return undefined;
  const v = scalar(d.type, d.sample);
  return typeof v === "number" && !Number.isFinite(v) ? undefined : v;
}
export function conditionValue(d: ConditionDraft): boolean | null {
  if (!("children" in d)) {
    const node = leaf(d);
    return node
      ? evaluateCondition(node, () => ({ value: sample(d), issue: d.issue })).result
      : null;
  }
  return combine(d.op, d.children.map(conditionValue));
}
export { compile as compileConditions };
type Choice = { key: string; label: string };
export interface ConditionRow {
  path: string;
  title: string;
  result: string;
  error?: string;
  actions: { name: string; label: string; run: () => void }[];
  controls: {
    name: string;
    label: string;
    value: string;
    options?: Choice[];
    change: (text: string) => void;
  }[];
  children?: ConditionRow[];
  binding?: BindingSource;
  select?: (binding: BindingSource | null) => void;
}
export function conditionForm(
  root: ConditionDraft,
  locale: string,
  service: CoreDataService | null | undefined,
  change: (d: ConditionDraft) => void,
) {
  const lang = locale === "en" ? 1 : 0;
  const t = (zh: string, en: string) => (lang ? en : zh);
  const labels = { all: t("全部", "All"), any: t("任意", "Any"), not: t("取反", "Not") };
  const room = size(root) < MAX_NODES;
  const describe = (hit: boolean | null) =>
    hit === null ? t("未知", "Unknown") : hit ? t("命中", "Match") : t("未命中", "No match");
  function field(b: BindingSource) {
    return projectPipeFields(service, b, b.connectionId, b.deviceId, "").field;
  }
  // Edit samples carry scalar values. Quality flags are only present in host readings.
  const results = new Map<ConditionDraft, boolean | null>();
  function inspect(d: ConditionDraft): boolean | null {
    let result: boolean | null = null;
    if ("children" in d) result = combine(d.op, d.children.map(inspect));
    else {
      const node = leaf(d);
      if (node && d.binding && node.op !== "expired" && node.op !== "bad") {
        const sample = service?.getEditRealtimeSample(node.device.connectionId);
        if (sample?.status === "ready")
          result = evaluateCondition(node, () => ({
            value: field({ ...node.device, propertyId: node.propertyId })?.value,
          })).result;
      }
    }
    results.set(d, result);
    return result;
  }
  inspect(root);
  function build(
    d: ConditionDraft,
    path: string,
    depth: number,
    set: (d: ConditionDraft) => void,
    remove?: () => void,
  ): ConditionRow {
    const hit = conditionValue(d);
    const row: ConditionRow = {
      path,
      title: path,
      result:
        t("采样", "Sample") +
        " " +
        describe(results.get(d) ?? null) +
        " · " +
        t("模拟", "Simulated") +
        " " +
        describe(hit),
      actions: [],
      controls: [],
    };
    const action = (name: string, label: string, run: () => void) =>
      row.actions.push({ name: name + "-" + path, label, run });
    const control = (
      name: string,
      label: string,
      value: string,
      change: (s: string) => void,
      options?: Choice[],
    ) => row.controls.push({ name: name + "-" + path, label, value, change, options });
    if (room && depth + height(d) <= MAX_DEPTH) {
      action("group", t("包成组", "Group"), () => set({ op: "all", children: [d] }));
      action("negate", labels.not, () => set({ op: "not", children: [d] }));
    }
    if (remove) action("remove", t("移除", "Remove"), remove);
    if ("children" in d) {
      row.title += " · " + labels[d.op] + " (" + d.children.length + ")";
      if (d.op !== "not") {
        control(
          "operator",
          t("匹配", "Match"),
          d.op,
          (s) => set({ ...d, op: s === "all" ? "all" : "any" }),
          (["all", "any"] as const).map((key) => ({ key, label: labels[key] })),
        );
        if (room)
          action("add", t("添加条件", "Add condition"), () =>
            set({ ...d, children: [...d.children, startConditions()] }),
          );
      }
      if (d.children.length === 1)
        action("unwrap", t("取消分组", "Ungroup"), () => set(d.children[0]!));
      row.children = d.children.map((child, i) =>
        build(
          child,
          path + "." + (i + 1),
          depth + 1,

          (next) => set({ ...d, children: d.children.map((x, j) => (j === i ? next : x)) }),
          d.children.length > 1
            ? () => set({ ...d, children: d.children.filter((_, j) => j !== i) })
            : undefined,
        ),
      );
      if (row.children.some((x) => x.error)) row.error = t("请检查子条件", "Check child condition");
      return row;
    }
    row.binding = d.binding;
    row.select = (b) => {
      const f = b && field(b);
      const type = f?.valueType ?? "number";
      set({ binding: b ?? undefined, type, op: "eq", args: [type === "boolean" ? "true" : ""] });
    };
    const raw = d.binding && field(d.binding);
    const timestamp =
      d.binding && service?.getEditRealtimeSample(d.binding.connectionId)?.receivedAt;
    row.title +=
      " · " +
      (d.binding
        ? [d.binding.connectionId, d.binding.deviceId, d.binding.propertyId].join("/")
        : t("选择字段", "Select field")) +
      " · " +
      d.type +
      " · " +
      operators[d.op][lang] +
      " " +
      d.args.join(", ") +
      " · " +
      t("采样原值", "Raw sample") +
      " " +
      (raw ? JSON.stringify(raw.value) : "—") +
      (timestamp ? " @ " + timestamp : "");
    if (!leaf(d))
      row.error =
        path +
        " · " +
        (!d.binding
          ? t("请选择设备字段", "Select a device field")
          : t("检查数值和区间端点", "Check values and bounds"));
    const ops = operatorList(d.type);
    control(
      "operator",
      t("判断", "Operator"),
      d.op,
      (s) => {
        const op = ops.find((x) => x === s);
        if (!op) return;
        const kind = operandKind(op);
        set({
          ...d,
          op,
          openLeft: undefined,
          openRight: undefined,
          args:
            kind === "none"
              ? []
              : Array.from(
                  { length: kind === "range" ? 2 : 1 },
                  (_, i) => d.args[i] ?? (d.type === "boolean" ? "true" : ""),
                ),
        });
      },
      ops.map((key) => ({ key, label: operators[key][lang] })),
    );
    const kind = operandKind(d.op);
    const bool = ["true", "false"].map((key) => ({ key, label: key }));
    d.args.forEach((arg, i) => {
      const name = i === 0 ? "openLeft" : "openRight";
      if (kind === "range")
        control(
          name,
          i ? t("上限", "Upper") : t("下限", "Lower"),
          d[name] ? "open" : "closed",
          (s) => set({ ...d, [name]: s === "open" }),
          [
            { key: "closed", label: t("包含", "Inclusive") },
            { key: "open", label: t("不含", "Exclusive") },
          ],
        );
      control(
        "value" + i,
        t("值", "Value") + " " + (i + 1),
        arg,
        (s) => set({ ...d, args: d.args.map((x, j) => (j === i ? s : x)) }),
        d.type === "boolean" ? bool : undefined,
      );
    });
    if (kind === "list") {
      if (d.args.length < MAX_OPERANDS)
        action("more", t("添加值", "Add value"), () => set({ ...d, args: [...d.args, ""] }));
      if (d.args.length > 1)
        action("less", t("移除末值", "Remove last value"), () =>
          set({ ...d, args: d.args.slice(0, -1) }),
        );
    }
    control(
      "quality",
      t("模拟质量", "Simulated quality"),
      d.issue ?? "",
      (s) => set({ ...d, issue: s === "expired" || s === "bad" ? s : undefined }),
      [
        { key: "", label: t("按原值", "Use value") },
        { key: "bad", label: t("质量差", "Bad quality") },
        { key: "expired", label: t("过期", "Expired") },
      ],
    );
    control(
      "sample",
      t("模拟原值（留空为缺值）", "Simulated value (blank for missing)"),
      d.sample ?? "",
      (s) => set({ ...d, sample: s }),
      d.type === "boolean" ? [{ key: "", label: "—" }, ...bool] : undefined,
    );
    return row;
  }
  return build(root, "1", 1, change);
}
