import type { ConditionDraft } from "./conditionForm";
import { triggerChoices, type TemporalTrigger } from "./temporal";
const labels = {
  continuous: ["持续", "Continuous"],
  enter: ["进入", "Enter"],
  exit: ["退出", "Exit"],
  change: ["原值变化", "Value changed"],
  delta: ["变化量", "Absolute delta"],
  crossUp: ["上穿", "Cross up"],
  crossDown: ["下穿", "Cross down"],
  enterMs: ["进入延迟 (ms)", "Enter delay (ms)"],
  exitMs: ["退出延迟 (ms)", "Exit delay (ms)"],
  holdMs: ["最短保持 (ms)", "Minimum hold (ms)"],
  cooldownMs: ["冷却 (ms)", "Cooldown (ms)"],
  exitThreshold: ["退出阈值", "Exit threshold"],
  minDelta: ["最小变化量", "Minimum delta"],
  windowSamples: ["窗口样本数 (2–1024)", "Window samples (2–1024)"],
  pulseMs: ["提示时长 (ms，默认 500)", "Pulse (ms, default 500)"],
};
export function triggerForm(
  c: ConditionDraft | undefined,
  t: TemporalTrigger = { mode: "continuous" },
  locale: string,
  change: (t: TemporalTrigger) => void,
) {
  if (!c) return;
  const en = locale === "en";
  const text = (key: keyof typeof labels) => labels[key][en ? 1 : 0];
  const { options, keys } = triggerChoices(c, t);
  return {
    title: en ? "Trigger" : "触发方式",
    mode: t.mode,
    options: options.map((value) => ({ value, label: text(value) })),
    select: (value: string) => {
      const mode = options.find((x) => x === value);
      if (mode) change({ mode });
    },
    inputs: keys.map((key) => ({
      key,
      label: text(key),
      value: t[key] ?? "",
      input: (s: string) => {
        const next = { ...t };
        if (s.trim()) next[key] = Number(s);
        else delete next[key];
        change(next);
      },
    })),
  };
}
