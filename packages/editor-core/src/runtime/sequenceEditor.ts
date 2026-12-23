import type { ReadonlyEditorDocument } from "../commands/types";
import { sequenceRelations, type SequenceStep } from "../types/scenario";
import { sequenceTargets } from "./sequence";
import { simulationLabels, type SimulationRow } from "./simulation";

export function attachSequenceEditor(
  host: HTMLElement,
  doc: ReadonlyEditorDocument,
  labels: (typeof simulationLabels)["en-US"],
  rows: () => SimulationRow[],
  save: (id: string, step: SequenceStep | null) => void,
  repairId?: string,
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
  const repeats = number("sequenceRepeats", labels.repeats, 0);
  const progress = number("sequenceProgress", labels.progress, 1);
  progress.max = "100";
  const cycles = number("sequenceCycles", labels.cycles, 1);
  const signal = field(owner.createElement("input"), "sequenceSignal", labels.signal);
  signal.required = true;
  signal.pattern = ".*\\S.*";
  const timeout = number("sequenceTimeout", labels.timeout, 0);
  const action = select("sequenceOnTimeout", labels.onTimeout);
  action.add(new Option(labels.stopSequence, "stop"));
  action.add(new Option(labels.continue, "continue"));
  for (const item of targets)
    target.add(new Option((item.step ? "✓ " : "") + item.name + " · " + item.id, item.id));
  for (const { name: key } of sequenceRelations)
    relation.add(new Option(labels[key === "start" ? "afterStart" : key], key));
  const message = owner.createElement("span");
  message.role = "status";
  function commit(keep: boolean) {
    if (
      ![duration, delay, repeats, progress, cycles, signal, timeout].every(
        (el) => el.disabled || el.reportValidity(),
      )
    )
      return;
    const current = sequenceTargets(doc, rows()).find((t) => t.id === target.value);
    const inputs = keep ? current?.step?.inputs : current?.inputs;
    if (!inputs?.length) {
      message.textContent = labels.input;
      return;
    }
    const step: SequenceStep = {
      ...(current?.step?.groups && { groups: [...current.step.groups] }),
      duration: duration.valueAsNumber,
      inputs: inputs.map(({ connectionId, deviceId, propertyId, kind, value }) => ({
        connectionId,
        deviceId,
        propertyId,
        kind,
        value,
      })),
    };
    for (const input of step.inputs) {
      const prior = current?.step?.inputs.find(
        (i) =>
          i.connectionId === input.connectionId &&
          i.deviceId === input.deviceId &&
          i.propertyId === input.propertyId,
      );
      if (prior?.keyframes && input.kind === "number") {
        const last = prior.keyframes[prior.keyframes.length - 1]!.at;
        if (last > step.duration) {
          message.textContent = labels.timeError + " ≥ " + last + " ms";
          return;
        }
        input.keyframes = prior.keyframes.map((k) => ({ ...k }));
      }
    }
    if (repeats.valueAsNumber !== 1) step.cycles = repeats.valueAsNumber;
    if (after.value) {
      step.after = after.value;
      step.relation = sequenceRelations.find((m) => m.name === relation.value)?.name;
      if (!progress.disabled) step.threshold = progress.valueAsNumber;
      if (!cycles.disabled) step.threshold = cycles.valueAsNumber;
      if (!signal.disabled) step.signal = signal.value.trim();
      if (!timeout.disabled && timeout.valueAsNumber) {
        step.timeoutMs = timeout.valueAsNumber;
        step.onTimeout = action.value === "stop" ? "stop" : "continue";
      }
    }
    if (!delay.disabled && delay.valueAsNumber) step.delay = delay.valueAsNumber;
    save(target.value, step);
  }
  if (repairId) {
    target.value = repairId;
    target.disabled = true;
  } else button("saveStep", labels.saveStep, () => commit(false));
  const retime = button("retimeStep", labels.retime, () => commit(true));
  const remove = button("removeStep", labels.removeStep, () => save(target.value, null));
  host.append(message);
  function show(el: HTMLInputElement | HTMLSelectElement, visible: boolean) {
    el.disabled = !visible;
    el.parentElement!.hidden = !visible;
    el.parentElement!.classList.toggle("flex", visible);
  }
  function sync() {
    const mode = after.value ? relation.value : "";
    show(progress, mode === "progress");
    show(cycles, mode === "cycles");
    const config = sequenceRelations.find((m) => m.name === mode);
    show(signal, config?.field === "signal");
    show(timeout, !!config?.timeout);
    show(action, !timeout.disabled && timeout.valueAsNumber > 0);
    relation.disabled = !after.value;
    delay.disabled = !!after.value && relation.value === "same";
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
    repeats.value = String(step?.cycles ?? 1);
    progress.value = String(step?.relation === "progress" ? step.threshold : 50);
    cycles.value = String(step?.relation === "cycles" ? step.threshold : 1);
    signal.value = step?.signal ?? "";
    timeout.value = String(step?.timeoutMs ?? 0);
    action.value = step?.onTimeout ?? "stop";
    retime.disabled = remove.disabled = !step;
    message.textContent =
      step?.inputs.map((i) => i.propertyId + " = " + String(i.value)).join(", ") ?? "";
    sync();
  }
  timeout.oninput = sync;
  target.onchange = load;
  after.onchange = relation.onchange = sync;
  load();
  return () => host.replaceChildren();
}
