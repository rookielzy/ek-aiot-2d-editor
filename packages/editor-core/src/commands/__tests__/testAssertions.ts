import { expect } from "vitest";

export function expectAllReachableContainersFrozen(
  value: unknown,
  visited = new Set<object>(),
): void {
  if (typeof value !== "object" || value === null || visited.has(value)) return;
  visited.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value)) {
    expectAllReachableContainersFrozen(child, visited);
  }
}
