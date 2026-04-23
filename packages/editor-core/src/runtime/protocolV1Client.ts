import { BINDING_VALUES_PROTOCOL_V1, type BindingValuesProtocolVersionV1 } from "./protocolV1";

export type BindingValuesClientMessageV1 =
  | { v: BindingValuesProtocolVersionV1; kind: "subscribe"; ts?: number; keys: string[] }
  | { v: BindingValuesProtocolVersionV1; kind: "unsubscribe"; ts?: number; keys: string[] };

export type StringifyBindingValuesClientMessageV1Result =
  | { ok: true; value: string }
  | { ok: false; error: string };

function errorPathKey(index: number): string {
  return `keys[${index}]`;
}

function invalidType(path: string, expected: string): StringifyBindingValuesClientMessageV1Result {
  return { ok: false, error: `Invalid type: ${path} (expected ${expected})` };
}

function invalidValue(path: string, expected: string): StringifyBindingValuesClientMessageV1Result {
  return { ok: false, error: `Invalid value: ${path} (expected ${expected})` };
}

export function stringifyBindingValuesClientMessageV1(params: {
  kind: BindingValuesClientMessageV1["kind"];
  keys: readonly string[];
  ts?: number;
}): StringifyBindingValuesClientMessageV1Result {
  const keys = params.keys;
  if (keys.length === 0) return invalidValue("keys", "non-empty array");

  for (const [index, key] of keys.entries()) {
    const path = errorPathKey(index);

    if (key.length === 0) return invalidValue(path, "non-empty string");

    if (key !== key.trim()) {
      return invalidValue(path, "deviceId:propertyId without surrounding whitespace");
    }

    const first = key.indexOf(":");
    const last = key.lastIndexOf(":");

    if (first <= 0 || first >= key.length - 1) {
      return invalidValue(path, "deviceId:propertyId");
    }

    if (first !== last) {
      return invalidValue(path, 'exactly one ":" separator');
    }
  }

  const ts = params.ts;
  if (ts !== undefined && !Number.isFinite(ts)) return invalidType("ts", "finite number");

  const message: BindingValuesClientMessageV1 =
    ts === undefined
      ? { v: BINDING_VALUES_PROTOCOL_V1, kind: params.kind, keys: [...keys] }
      : { v: BINDING_VALUES_PROTOCOL_V1, kind: params.kind, ts, keys: [...keys] };

  return { ok: true, value: JSON.stringify(message) };
}
