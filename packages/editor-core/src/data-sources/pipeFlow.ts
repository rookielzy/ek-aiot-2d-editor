import type { PipeStylePatch } from "../commands/pipeCommands";
import type { DeepReadonly } from "../commands/types";
import type { PipeFlowControlValue, PipeGeometryData } from "../types/schema";
import type { DiscoveredDeviceRealtimeProperty } from "./runtime-bridge";
import type { DataParameterType } from "./types";

export function parsePipeFlowValues(raw: string, type?: DataParameterType): PipeFlowControlValue[] {
  return raw
    .split(/[,，]/)
    .map((token) => token.trim())
    .filter(Boolean)
    .map((token) => {
      if (type === "string") return token;
      if (token.toLowerCase() === "true") return true;
      if (token.toLowerCase() === "false") return false;
      const value = Number(token);
      return Number.isFinite(value) ? value : token;
    });
}

export function projectPipeFlowConditions(
  geometry: DeepReadonly<PipeGeometryData>,
  field: DiscoveredDeviceRealtimeProperty | undefined,
  labels: { yes: string; no: string; forwardValues: string; reverseValues: string },
) {
  const choices = field?.enumEntries.length
    ? field.enumEntries
    : field?.valueType === "boolean"
      ? [
          { value: true, desc: labels.yes },
          { value: false, desc: labels.no },
        ]
      : [];
  return (["flowActiveValues", "flowReverseValues"] as const).map((key) => {
    const forward = key === "flowActiveValues";
    const opposite = forward ? "flowReverseValues" : "flowActiveValues";
    const current = geometry[key] ?? [];
    const other = geometry[opposite] ?? [];
    // Move a value between directions in a single undoable command.
    function add(values: PipeFlowControlValue[]): PipeStylePatch {
      const patch: PipeStylePatch = { [key]: [...new Set([...current, ...values])] };
      const remaining = other.filter((value) => !values.includes(value));
      if (remaining.length !== other.length) patch[opposite] = remaining;
      return patch;
    }
    return {
      key,
      label: forward ? labels.forwardValues : labels.reverseValues,
      manual: !choices.length,
      options: [
        ...choices.map(({ value, desc }) => ({
          value,
          label: desc,
          selected: current.includes(value),
        })),
        ...current
          .filter((value) => !choices.some((entry) => entry.value === value))
          .map((value) => ({ value, label: String(value) + " ×", selected: true })),
      ],
      toggle(value: PipeFlowControlValue): PipeStylePatch {
        return current.includes(value)
          ? { [key]: current.filter((item) => item !== value) }
          : add([value]);
      },
      append: (raw: string) => add(parsePipeFlowValues(raw, field?.valueType)),
    };
  });
}
