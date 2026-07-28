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

export interface DocumentCommandMergeDescriptor {
  readonly group: string;
  readonly targetKey: string;
}

declare const documentCommandBrand: unique symbol;

/** Public metadata for an issued command. Runtime execution capability stays package-private. */
export interface DocumentCommand<TOutput extends JsonValue = JsonValue> {
  readonly type: string;
  readonly merge?: DocumentCommandMergeDescriptor;
  readonly [documentCommandBrand]: { readonly output: TOutput };
}

export interface DocumentCommandSelectionHint {
  readonly kind: "replace";
  readonly nodeIds: ReadonlyNodeIdList;
}

export const DocumentCommandFailureReason = {
  INVALID_COMMAND: "invalid-command",
  EXECUTION_ERROR: "execution-error",
  INVALID_DOCUMENT: "invalid-document",
  REENTRANT: "reentrant",
  TASK_ACTIVE: "task-active",
  INVALID_TASK: "invalid-task",
  ROLLBACK_ERROR: "rollback-error",
} as const;

export type DocumentCommandFailureReason =
  (typeof DocumentCommandFailureReason)[keyof typeof DocumentCommandFailureReason];

type ReadonlyDocumentCommandOutput<TOutput extends JsonValue> = JsonValue extends TOutput
  ? AnyReadonlyJsonValue
  : ReadonlyJsonValue<TOutput>;

export type DocumentCommandExecutionResult<TOutput extends JsonValue = JsonValue> =
  | {
      readonly status: "changed";
      readonly output?: ReadonlyDocumentCommandOutput<TOutput>;
      readonly selectionHint?: DocumentCommandSelectionHint;
    }
  | {
      readonly status: "no-op";
    }
  | {
      readonly status: "failed";
      readonly reason: DocumentCommandFailureReason;
      readonly message: string;
    };

interface DocumentChangeEventBase {
  readonly revision: number;
  readonly document: ReadonlyEditorDocument;
}

export type DocumentCommandOperation = "execute" | "undo" | "redo";

export interface DocumentCommandChangeEvent extends DocumentChangeEventBase {
  readonly kind: "command";
  readonly operation: DocumentCommandOperation;
  readonly commandType: string;
}

export type DocumentTaskRollbackReason = "cancelled" | "command-failed" | "execution-error";

export interface DocumentTaskChangeEvent extends DocumentChangeEventBase {
  readonly kind: "task";
  readonly operation: "rollback";
  readonly taskId: string;
  readonly reason: DocumentTaskRollbackReason;
}

export type DocumentLifecycleType = "replace" | "reset";

export interface DocumentLifecycleChangeEvent extends DocumentChangeEventBase {
  readonly kind: "lifecycle";
  readonly lifecycleType: DocumentLifecycleType;
  readonly reason: string;
}

export type DocumentChangeEvent =
  | DocumentCommandChangeEvent
  | DocumentTaskChangeEvent
  | DocumentLifecycleChangeEvent;
