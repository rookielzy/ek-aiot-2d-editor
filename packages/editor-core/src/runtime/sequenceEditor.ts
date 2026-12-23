import type { ReadonlyEditorDocument } from "../commands/types";
import type { SequenceStep } from "../types/scenario";
import { sequenceTargets } from "./sequence";
import { simulationLabels, type SimulationRow } from "./simulation";

export function attachSequenceEditor(
  host: HTMLElement,
  doc: ReadonlyEditorDocument,
  labels: (typeof simulationLabels)["en-US"],
  rows: () => SimulationRow[],
  save: (id: string, step: SequenceStep | null) => void,
) {
  const targets = sequenceTargets(doc, []);
  const owner = host.ownerDocument;
  function field<T extends HTMLSelectElement | HTMLInputElement>(
    control: T,
    name: string,
    label: string,
  ) {
    const wrapper = owner.createElement("label");
    wrapper.className = "flex flex-col gap-1";
    control.name = name;
    control.className = "max-w-40 rounded border px-1";
    wrapper.append(label, control);
    host.append(wrapper);
    return control;
  }
  function select(name: string, label: string) {
    return field(owner.createElement("select"), name, label);
  }
  function number(name: string, label: string, min: number) {
    const el = field(owner.createElement("input"), name, label);
    el.type = "number";
    el.min = String(min);
    el.max = String(Number.MAX_SAFE_INTEGER);
    el.required = true;
    return el;
  }
  function button(name: string, label: string, click: () => void) {
    const el = owner.createElement("button");
    el.type = "button";
    el.name = name;
    el.textContent = label;
    el.onclick = click;
    el.className = "rounded border px-2 py-1 disabled:opacity-50";
    host.append(el);
    return el;
  }
  const target = select("sequenceTarget", labels.target);
  const after = select("sequenceAfter", labels.after);
  const relation = select("sequenceRelation", labels.relation);
  const delay = number("sequenceDelay", labels.delay, 0);
  const duration = number("sequenceDuration", labels.duration, 1);
  for (const item of targets)
    target.add(new Option((item.step ? "✓ " : "") + item.name + " · " + item.id, item.id));
  for (const key of ["same", "start", "finish"] as const)
    relation.add(new Option(labels[key === "start" ? "afterStart" : key], key));
  const message = owner.createElement("span");
  message.role = "status";
  function commit(keep: boolean) {
    if (!duration.reportValidity() || (!delay.disabled && !delay.reportValidity())) return;
    const current = sequenceTargets(doc, rows()).find((t) => t.id === target.value);
    const inputs = keep ? current?.step?.inputs : current?.inputs;
    if (!inputs?.length) {
      message.textContent = labels.input;
      return;
    }
    const step: SequenceStep = {
      duration: duration.valueAsNumber,
      inputs: inputs.map((i) => ({ ...i })),
    };
    if (after.value) {
      step.after = after.value;
      step.relation =
        relation.value === "start" ? "start" : relation.value === "finish" ? "finish" : "same";
      if (step.relation !== "same") step.delay = delay.valueAsNumber;
    }
    save(target.value, step);
  }
  button("saveStep", labels.saveStep, () => commit(false));
  const retime = button("retimeStep", labels.retime, () => commit(true));
  const remove = button("removeStep", labels.removeStep, () => save(target.value, null));
  host.append(message);
  function sync() {
    relation.disabled = !after.value;
    delay.disabled = !after.value || relation.value === "same";
  }
  function load() {
    const step = targets.find((t) => t.id === target.value)?.step;
    after.replaceChildren(new Option(labels.root, ""));
    for (const item of targets)
      if (item.id !== target.value && item.step)
        after.add(new Option(item.name + " · " + item.id, item.id));
    if (step?.after && ![...after.options].some((o) => o.value === step.after))
      after.add(new Option(labels.missingStep + " · " + step.after, step.after));
    after.value = step?.after ?? "";
    relation.value = step?.relation ?? "same";
    delay.value = String(step?.delay ?? 0);
    duration.value = String(step?.duration ?? 1000);
    retime.disabled = remove.disabled = !step;
    message.textContent =
      step?.inputs.map((i) => i.propertyId + " = " + String(i.value)).join(", ") ?? "";
    sync();
  }
  target.onchange = load;
  after.onchange = relation.onchange = sync;
  load();
  return () => host.replaceChildren();
}
