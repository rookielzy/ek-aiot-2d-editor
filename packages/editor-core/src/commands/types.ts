import type { EditorDocument } from "../types/schema";

export type JsonPrimitive = string | number | boolean | null;

export type JsonValue = JsonPrimitive | { [key: string]: JsonValue } | JsonValue[];

export type DeepReadonly<TValue> = TValue extends JsonPrimitive
  ? TValue
  : TValue extends readonly unknown[]
    ? { readonly [TKey in keyof TValue]: DeepReadonly<TValue[TKey]> }
    : TValue extends object
      ? { readonly [TKey in keyof TValue]: DeepReadonly<TValue[TKey]> }
      : TValue;

export type ReadonlyJsonValue<TValue extends JsonValue> = DeepReadonly<TValue>;

export type AnyReadonlyJsonValue =
  | JsonPrimitive
  | { readonly [key: string]: AnyReadonlyJsonValue }
  | readonly AnyReadonlyJsonValue[];

export type ReadonlyEditorDocument = DeepReadonly<EditorDocument>;

export type ReadonlyNodeIdList = DeepReadonly<string[]>;

export type JsonValueIsolationErrorCategory =
  | "invalid-type"
  | "non-finite-number"
  | "non-plain-object"
  | "undefined-array-item"
  | "cyclic-reference"
  | "invalid-property"
  | "property-access-error";

export interface JsonValueIsolationError {
  category: JsonValueIsolationErrorCategory;
  path: string;
  message: string;
  firstPath?: string;
}

export type JsonValueIsolationResult =
  | { ok: true; value: AnyReadonlyJsonValue }
  | { ok: false; error: JsonValueIsolationError };

export type TypedJsonValueIsolationResult<TValue> =
  | { ok: true; value: DeepReadonly<TValue> }
  | { ok: false; error: JsonValueIsolationError };
