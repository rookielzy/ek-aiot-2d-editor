import type { BindingRuntimeValue, FeedbackIssues } from "../types/runtime";
import type { InputFallback, FallbackReason, MotionDevice } from "../types/schema";
import { motionIssueKey } from "../types/schema";
import type { ROTATION_FEEDBACK_LABELS } from "./rotation";

type Input = { propertyId: string; device?: MotionDevice; fallback?: InputFallback };
export function createInputFallback() {
  const last = new WeakMap<Input, BindingRuntimeValue>();
  return (
    id: string,
    input: Input,
    raw: BindingRuntimeValue | undefined,
    issues: FeedbackIssues,
    labels: typeof ROTATION_FEEDBACK_LABELS.zh,
    sample: BindingRuntimeValue = 0,
  ) => {
    const issue = issues[motionIssueKey(id, input)];
    const reason: FallbackReason | undefined = issue
      ? issue === "expired" || issue === "missingField" || issue === "missingDevice"
        ? issue
        : undefined
      : raw === null
        ? "empty"
        : raw !== undefined &&
            (typeof raw !== typeof sample || (typeof raw === "number" && !Number.isFinite(raw)))
          ? "wrongType"
          : undefined;
    if (!issue && !reason && raw !== undefined) last.set(input, raw);
    const action = reason && input.fallback?.[reason];
    const value =
      typeof action === "object"
        ? action.substitute
        : action === "hold"
          ? last.get(input)
          : issue || reason
            ? undefined
            : raw;
    const note =
      typeof action === "object"
        ? labels.substitute + " " + JSON.stringify(value)
        : action === "hold"
          ? value === undefined
            ? labels.unknownSignal
            : labels.holdLast + " " + JSON.stringify(value)
          : action === "stop"
            ? labels.fallbackStop
            : action === "alert"
              ? "⚠ " + labels.abnormal
              : action === "restore"
                ? labels.restoreDesign
                : "";
    const cause =
      reason === "wrongType"
        ? labels.typeMismatch
        : reason
          ? labels[reason]
          : issue
            ? labels[issue]
            : "";
    return { value, note: [cause, note].filter(Boolean).join(" · "), held: action === "hold" };
  };
}
