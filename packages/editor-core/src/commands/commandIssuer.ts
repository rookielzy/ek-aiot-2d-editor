import type { EditorDocument } from "../types/schema";
import { cloneAndFreezeJsonValue } from "./documentValue";
import type {
  AnyReadonlyJsonValue,
  DocumentCommand,
  DocumentCommandDomainError,
  DocumentCommandSelectionHint,
  JsonValue,
  ReadonlyJsonValue,
} from "./types";

export type DocumentCommandMetadata = Pick<DocumentCommand, "type" | "merge">;

export interface InternalDocumentCommandOutcome<TOutput extends JsonValue = JsonValue> {
  readonly output?: TOutput;
  readonly selectionHint?: DocumentCommandSelectionHint;
  readonly redoSelectionHint?: DocumentCommandSelectionHint;
  readonly domainError?: DocumentCommandDomainError;
}

type InternalReadonlyCommandIntent<TIntent extends JsonValue> = JsonValue extends TIntent
  ? AnyReadonlyJsonValue
  : ReadonlyJsonValue<TIntent>;

export type InternalDocumentCommandExecutor<
  TIntent extends JsonValue = JsonValue,
  TOutput extends JsonValue = JsonValue,
> = (
  draft: EditorDocument,
  intent: InternalReadonlyCommandIntent<TIntent>,
) => InternalDocumentCommandOutcome<TOutput>;

export interface ResolvedDocumentCommand<
  TIntent extends JsonValue = JsonValue,
  TOutput extends JsonValue = JsonValue,
> {
  readonly intent: InternalReadonlyCommandIntent<TIntent>;
  readonly executor: InternalDocumentCommandExecutor<TIntent, TOutput>;
}

declare const issuedCommandTypes: unique symbol;

export type IssuedDocumentCommand<
  TIntent extends JsonValue,
  TOutput extends JsonValue,
> = DocumentCommand<TOutput> & {
  readonly [issuedCommandTypes]: {
    readonly intent: TIntent;
    readonly output: TOutput;
  };
};

const issuedCommands = new WeakMap<object, unknown>();

function requireNonBlankString(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${label} must be a non-blank string`);
  }
}

function createDescriptor<TIntent extends JsonValue, TOutput extends JsonValue>(
  metadata: DocumentCommandMetadata,
): IssuedDocumentCommand<TIntent, TOutput> {
  const type: unknown = metadata.type;
  requireNonBlankString(type, "Command type");

  const rawMerge: unknown = metadata.merge;
  if (rawMerge === undefined) {
    return Object.freeze({ type }) as unknown as IssuedDocumentCommand<TIntent, TOutput>;
  }
  if (typeof rawMerge !== "object" || rawMerge === null) {
    throw new TypeError("Command merge metadata must be an object");
  }

  const mergeCandidate = rawMerge as { group?: unknown; targetKey?: unknown };
  const group = mergeCandidate.group;
  const targetKey = mergeCandidate.targetKey;
  requireNonBlankString(group, "Command merge group");
  requireNonBlankString(targetKey, "Command merge targetKey");
  const merge = Object.freeze({
    group,
    targetKey,
  });
  return Object.freeze({ type, merge }) as unknown as IssuedDocumentCommand<TIntent, TOutput>;
}

export function issueDocumentCommand<
  TIntent extends JsonValue,
  TOutput extends JsonValue = JsonValue,
>(
  metadata: DocumentCommandMetadata,
  intent: TIntent,
  executor: InternalDocumentCommandExecutor<TIntent, TOutput>,
): IssuedDocumentCommand<TIntent, TOutput> {
  if (typeof metadata !== "object" || metadata === null) {
    throw new TypeError("Command metadata must be an object");
  }
  if (typeof executor !== "function") {
    throw new TypeError("Command executor must be a synchronous function");
  }

  const descriptor = createDescriptor<TIntent, TOutput>(metadata);
  const untrustedIntent: unknown = intent;
  const isolatedIntent = cloneAndFreezeJsonValue(untrustedIntent);
  if (!isolatedIntent.ok) {
    throw new TypeError(
      `Invalid command intent: ${isolatedIntent.error.category} at ${isolatedIntent.error.path}: ${isolatedIntent.error.message}`,
    );
  }

  const frozenIntent: unknown = isolatedIntent.value;
  const resolved = Object.freeze({
    intent: frozenIntent,
    executor,
  }) as unknown as ResolvedDocumentCommand<TIntent, TOutput>;
  issuedCommands.set(descriptor, resolved);
  return descriptor;
}

export function isIssuedDocumentCommand(value: unknown): value is DocumentCommand {
  return typeof value === "object" && value !== null && issuedCommands.has(value);
}

export function resolveIssuedDocumentCommand<TIntent extends JsonValue, TOutput extends JsonValue>(
  command: IssuedDocumentCommand<TIntent, TOutput>,
): ResolvedDocumentCommand<TIntent, TOutput> | undefined;
export function resolveIssuedDocumentCommand<TOutput extends JsonValue>(
  command: DocumentCommand<TOutput>,
): ResolvedDocumentCommand<JsonValue, TOutput> | undefined;
export function resolveIssuedDocumentCommand(
  command: DocumentCommand,
): ResolvedDocumentCommand | undefined {
  return issuedCommands.get(command) as ResolvedDocumentCommand | undefined;
}
