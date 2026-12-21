import {
  fallbackReasons,
  type FallbackReason,
  type RotationFallback,
  type RotationFeedback,
  type RotationRule,
} from "../types/schema";
import { ROTATION_FEEDBACK_LABELS } from "./rotation";
type Choice = "stop" | "restore" | "hold" | "alert" | "substitute" | "";
export type PolicyDraft = Partial<
  Record<keyof RotationFallback, Partial<Record<FallbackReason, { choice: Choice; text: string }>>>
>;
export function policyDraft(fallback?: RotationFallback) {
  const result: PolicyDraft = {};
  for (const slot of ["feedback", "parameter"] as const)
    for (const reason of fallbackReasons) {
      const action = fallback?.[slot]?.[reason];
      if (action)
        (result[slot] ??= {})[reason] =
          typeof action === "object"
            ? { choice: "substitute", text: String(action.substitute) }
            : { choice: action, text: "" };
    }
  return result;
}
export function policyFields(
  values: {
    policies: PolicyDraft;
    feedback?: Pick<RotationFeedback, "running">;
    condition?: boolean;
    parameterSource: import("../types/schema").RotationParameter["source"];
    target?: RotationRule["target"];
  },
  labels = ROTATION_FEEDBACK_LABELS.zh,
) {
  const fallback: RotationFallback = {};
  const choices: Record<Choice, string> = {
    "": labels.defaultPolicy,
    stop: labels.fallbackStop,
    restore: labels.restoreDesign,
    hold: labels.holdLast,
    substitute: labels.substitute,
    alert: labels.abnormal,
  };
  let invalid = false;
  const rows = (["feedback", "parameter"] as const).flatMap((slot) => {
    if (
      slot === "feedback"
        ? !values.feedback
        : values.parameterSource === "constant" ||
          (values.target?.kind === "valve" && values.target.mode === "limits")
    )
      return [];
    const sample = slot === "parameter" ? 0 : values.feedback?.running;
    return fallbackReasons
      .filter((reason) => (slot === "feedback" && !values.condition) || reason !== "unmatched")
      .map((reason) => {
        const name = slot + "-" + reason;
        const { choice, text } = values.policies[slot]?.[reason] ?? { choice: "", text: "" };
        const prefix = values.condition
          ? labels.condition
          : slot === "feedback"
            ? labels.feedbackInput
            : labels.parameterInput;
        const label =
          prefix + " · " + (reason === "wrongType" ? labels.typeMismatch : labels[reason]);
        if (choice) {
          const actions = (fallback[slot] ??= {});
          if (choice === "substitute") {
            const substitute =
              typeof sample === "number"
                ? Number(text)
                : typeof sample === "boolean"
                  ? text === "true"
                  : text;
            if (
              sample === undefined ||
              (typeof sample === "number" && (!text.trim() || !Number.isFinite(substitute))) ||
              (typeof sample === "boolean" && !["true", "false"].includes(text))
            )
              invalid = true;
            actions[reason] = { substitute };
          } else actions[reason] = choice;
        }
        return {
          slot,
          reason,
          name,
          choice,
          text,
          label,
          choices: Object.entries(choices).filter(
            ([key]) => sample !== undefined || key !== "substitute",
          ),
          initial: String(sample ?? ""),
        };
      });
  });
  return { rows, invalid, fallback: Object.keys(fallback).length ? fallback : undefined };
}

export type PolicyRow = ReturnType<typeof policyFields>["rows"][number];
export function updatePolicy(
  draft: PolicyDraft,
  row: PolicyRow,
  choice: string,
  text = row.initial,
): PolicyDraft {
  if (!row.choices.some(([key]) => key === choice)) return draft;
  return {
    ...draft,
    [row.slot]: { ...draft[row.slot], [row.reason]: { choice: choice as Choice, text } },
  };
}
export function numericPolicy(policies: PolicyDraft, labels = ROTATION_FEEDBACK_LABELS.zh) {
  return policyFields({ policies, parameterSource: "direct" }, labels);
}
