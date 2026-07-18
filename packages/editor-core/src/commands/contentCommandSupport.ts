export type CommandIdentityFactory = () => string;

export function commandInputTypeError(label: string, message: string): TypeError {
  return new TypeError(`Invalid ${label}: ${message}`);
}

export function requireNonBlankIdentity(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw commandInputTypeError(label, "expected a non-blank identity");
  }
  return value;
}

export function allocateCommandIdentity(
  label: string,
  createIdentity: CommandIdentityFactory = () => crypto.randomUUID(),
): string {
  return requireNonBlankIdentity(createIdentity(), label);
}

export function projectOptionalString(value: string | undefined): string | undefined {
  return value === undefined ? undefined : value;
}

export function projectClampedInteger(value: number, min: number, max: number): number | null {
  if (!Number.isFinite(value)) return null;
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

export function projectClampedNumber(value: number, min: number, max: number): number | null {
  if (!Number.isFinite(value)) return null;
  return Math.max(min, Math.min(max, value));
}
