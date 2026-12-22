import { expect, vi } from "vitest";
import type { MaterialItem } from "../types/schema";
export async function verifySvgImport(
  container: HTMLElement,
  materials: () => readonly MaterialItem[],
  run: (action: () => void) => Promise<void>,
) {
  const input = container.querySelector<HTMLInputElement>("[name=svgFile]")!;
  const file = new File(['<svg><g id="wheel"><path d="M0 0H4V6Z"/></g></svg>'], "fan.svg");
  async function choose() {
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(container.querySelector("[name=svgCandidate]")).toBeTruthy());
    expect(container.querySelector("img")?.src).toContain("data:image/svg+xml");
  }
  const before = materials().length;
  await choose();
  container.querySelector<HTMLButtonElement>("[name=svgCancel]")!.click();
  expect(materials()).toHaveLength(before);
  expect(container.querySelector("[name=svgCandidate]")).toBeNull();
  await choose();
  const candidate = container.querySelector<HTMLSelectElement>("[name=svgCandidate]")!;
  expect(candidate.value).toBe("");
  candidate.selectedIndex = 1;
  candidate.dispatchEvent(new Event("change"));
  const part = container.querySelector<HTMLInputElement>("[name=svgPart]")!;
  part.value = "Rotor";
  part.dispatchEvent(new Event("input"));
  expect(input.disabled).toBe(true);
  input.dispatchEvent(new Event("change"));
  expect(container.querySelector<HTMLInputElement>("[name=svgPart]")?.value).toBe("Rotor");
  await run(() => container.querySelector<HTMLButtonElement>("[name=svgConfirm]")!.click());
  expect(input.disabled).toBe(false);
  expect(materials()).toHaveLength(before + 1);
  expect(materials()[0]?.impeller?.svg?.name).toBe("Rotor");
  await run(() => container.querySelector<HTMLButtonElement>("[name=svgPlace]")!.click());
}
