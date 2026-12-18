import type { PipeStylePatch } from "../commands/pipeCommands";
import type { DeepReadonly } from "../commands/types";
import type { PipeFlowControlValue, PipeGeometryData, PipeDataFieldBinding } from "../types/schema";
import type { DiscoveredDeviceRealtimeProperty } from "./runtime-bridge";
import type { DataConnection, DataParameterType } from "./types";
import { hasStandardDeviceEndpoints } from "./device-realtime";

export function resolvePipeFieldSelection(
  connections: readonly DeepReadonly<DataConnection>[],
  binding: PipeDataFieldBinding | undefined,
  draft: Pick<PipeDataFieldBinding, "connectionId" | "deviceId"> | null,
) {
  const ready = connections
    .filter(hasStandardDeviceEndpoints)
    .sort((a, b) => a.name.localeCompare(b.name));
  const saved = connections.find((connection) => connection.id === binding?.connectionId);
  const picking = !binding || draft !== null;
  const selection = draft ?? binding;
  const active =
    picking && ready.length === 1
      ? ready[0]
      : ready.find((connection) => connection.id === selection?.connectionId);
  // A single ready source can change while the picker is open. Never carry a device across sources.
  const device = active && selection?.connectionId === active.id ? selection.deviceId : "";
  return {
    ready,
    saved,
    active,
    device,
    picking,
    missingSource: !!binding && !hasStandardDeviceEndpoints(saved),
  };
}

export function parsePipeFlowValues(raw: string, type?: DataParameterType): PipeFlowControlValue[] {
  return raw
    .split(/[,，]/)
    .map((token) => token.trim())
    .filter(Boolean)
    .map((token) => {
      if (type === "string" || (!type && /^0\d/.test(token))) return token;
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
  offline: boolean,
) {
  const choices = offline
    ? []
    : field?.enumEntries.length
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
