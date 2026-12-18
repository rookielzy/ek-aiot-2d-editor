import type { BindingRuntimeValue, BindingValues, EditorDocument } from "@ek-aiot/2d-editor-core";
import { createSampleDocument as createLocalSample } from "../../shared/sampleDocument";

export function createSampleDocument(): EditorDocument {
  return createLocalSample("react_pump");
}

export const RUNTIME_BINDING_KEYS = [
  "chiller-1:returnTemp",
  "chiller-1:supplyTemp",
  "chiller-1:runningStatus",
  "pump-1:temperature",
  "pump-1:runningStatus",
] as const;

export type RuntimeBindingKey = (typeof RUNTIME_BINDING_KEYS)[number];
export type RuntimeInputState = Record<RuntimeBindingKey, string>;

export const DEFAULT_RUNTIME_INPUTS: RuntimeInputState = {
  "chiller-1:returnTemp": "12.1",
  "chiller-1:supplyTemp": "7.2",
  "chiller-1:runningStatus": "42",
  "pump-1:temperature": "26.4",
  "pump-1:runningStatus": "42",
};

export function parseRuntimeInputValue(rawValue: string): BindingRuntimeValue {
  const trimmed = rawValue.trim();
  if (trimmed === "null") return null;
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;

  const numberValue = Number(trimmed);
  if (trimmed.length > 0 && Number.isFinite(numberValue)) return numberValue;

  return rawValue;
}

export function createDefaultRuntimeInputs(): RuntimeInputState {
  return { ...DEFAULT_RUNTIME_INPUTS };
}

export function createRuntimeBindingValues(
  inputs: RuntimeInputState = DEFAULT_RUNTIME_INPUTS,
): BindingValues {
  const values: BindingValues = {};

  for (const key of RUNTIME_BINDING_KEYS) {
    values[key] = parseRuntimeInputValue(inputs[key]);
  }

  return values;
}
