import {
  effectKey,
  motionEffects,
  observeMotionEffects,
  resolveEffect,
  type CustomEffect,
} from "./customEffect";
import type { ROTATION_FEEDBACK_LABELS } from "./rotation";

export function mountCustomEffectForm(
  root: HTMLElement,
  type: string,
  saved: CustomEffect | undefined,
  labels: typeof ROTATION_FEEDBACK_LABELS.zh,
  editable: boolean,
  save: (rule: CustomEffect | null) => void,
) {
  let active = true;
  let selected = saved ? effectKey(saved) : "";
  function render() {
    root.replaceChildren();
    const choices = motionEffects().filter((e) => e.targets.includes(type));
    root.hidden = !choices.length && !saved;
    if (root.hidden) return;
    const form = document.createElement("fieldset");
    form.disabled = !editable;
    form.className = "grid min-w-0 gap-2";
    root.append(form);
    function field(text: string, control: HTMLInputElement | HTMLSelectElement) {
      const label = document.createElement("label");
      label.className = "grid min-w-0 gap-1";
      control.className = "min-w-0 w-full rounded border p-1";
      label.append(text, control);
      form.append(label);
    }
    function button(name: string, text: string, action: () => void) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.name = name;
      btn.className = "rounded border p-1";
      btn.textContent = text;
      btn.onclick = () => {
        if (active && editable && root.contains(btn)) action();
      };
      form.append(btn);
    }
    const select = document.createElement("select");
    select.name = "customEffect";
    select.add(new Option("—", ""));
    for (const choice of choices)
      select.add(new Option(choice.label + " · " + effectKey(choice), effectKey(choice)));
    const def = choices.find((e) => effectKey(e) === selected);
    const current = saved && effectKey(saved) === selected ? saved : undefined;
    if (current && !def) select.add(new Option(selected, selected));
    field(labels.customEffect, select);
    select.value = selected;
    select.onchange = () => {
      selected = select.value;
      render();
      root.querySelector("select")?.focus();
    };
    if (current) {
      const reason = resolveEffect(current, type, () => undefined);
      if (typeof reason === "string" && reason !== "waitingEffect") {
        const status = document.createElement("span");
        status.role = "status";
        status.textContent = labels[reason] + " " + selected;
        form.append(status);
      }
    }
    if (def) {
      const readers = def.fields.map((f) => {
        const prior = current?.params[f.key];
        const bind = document.createElement("input");
        bind.type = "checkbox";
        bind.name = "bind-" + f.key;
        bind.checked = !!f.bindable && typeof prior === "object";
        const input = document.createElement("input");
        input.name = "custom-" + f.key;
        input.required = true;
        function update() {
          input.type = bind.checked ? "text" : "number";
          input.min = String(f.min);
          input.max = String(f.max);
          input.step = "any";
          input.value = bind.checked
            ? typeof prior === "object"
              ? prior.propertyId
              : ""
            : String(typeof prior === "number" ? prior : f.initial);
        }
        update();
        bind.onchange = () => {
          update();
          input.focus();
        };
        if (f.bindable) field(labels.bindEffect + " · " + f.label, bind);
        field(f.label + " (" + f.min + " – " + f.max + ")", input);
        return (params: CustomEffect["params"]) => {
          if (!input.reportValidity() || !input.value.trim()) {
            input.focus();
            return false;
          }
          params[f.key] = bind.checked ? { propertyId: input.value.trim() } : input.valueAsNumber;
          return true;
        };
      });
      button("applyEffect", labels.applyEffect, () => {
        const params: CustomEffect["params"] = {};
        if (readers.every((read) => read(params)))
          save({ id: def.id, version: def.version, params });
      });
    }
    if (saved) button("removeEffect", labels.removeEffect, () => save(null));
  }
  render();
  const stop = observeMotionEffects(render);
  return () => {
    active = false;
    stop();
    root.replaceChildren();
  };
}
